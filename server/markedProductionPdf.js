const PDFKit=require('pdfkit');
const {PDFDocument,PDFPage,PDFName,PDFString,PDFArray,PDFDict,PDFOperator,PDFOperatorNames,degrees,endMarkedContent}=require('pdf-lib');
const {HEADER_MM,drawProductionLabel}=require('./productionLabel');

const points=mm=>mm*72/25.4;
const name=key=>PDFName.of(key);

function printLayer(pdf){
 const {catalog,context}=pdf;
 const dict=(parent,key)=>{
  const found=parent.lookupMaybe(name(key),PDFDict)||context.obj({});
  if(!parent.has(name(key)))parent.set(name(key),found);
  return found;
 };
 const array=(parent,key,initial=[])=>{
  const found=parent.lookupMaybe(name(key),PDFArray)||context.obj(initial);
  if(!parent.has(name(key)))parent.set(name(key),found);
  return found;
 };
 const properties=dict(catalog,'OCProperties'),groups=array(properties,'OCGs');
 const existing=groups.asArray().find(ref=>context.lookup(ref,PDFDict).get(name('Name'))?.decodeText()==='Print Data');
 if(existing)return existing;
 const choices=dict(properties,'D'),order=array(choices,'Order',groups.asArray());
 const layer=context.register(context.obj({Type:'OCG',Name:PDFString.of('Print Data')}));
 groups.push(layer);order.push(layer);array(choices,'ON').push(layer);
 return layer;
}

function labelPage(text,width,height,copy,quantity){
 const doc=new PDFKit({size:[width,height],margin:0}),chunks=[];
 const result=new Promise((resolve,reject)=>{
  doc.on('data',chunk=>chunks.push(chunk));
  doc.on('end',()=>resolve(Buffer.concat(chunks)));
  doc.on('error',reject);
 });
 drawProductionLabel(doc,text,width*25.4/72,{copy,quantity});
 doc.end();
 return result;
}

async function markProductionPdf(bytes,quantity,label){
 const pdf=await PDFDocument.load(bytes,{updateMetadata:false}),source=pdf.getPage(0),{context}=pdf;
 if(pdf.getPageCount()!==1)throw new Error('Produktionsoriginalet måste innehålla en sida per skylt.');
 const crop=source.getCropBox(),media=source.getMediaBox(),trim=source.getTrimBox();
 const {x,y,width,height}=crop,right=x+width,top=y+height;
 const rotation=((source.getRotation().angle%360)+360)%360;
 const userUnit=source.node.get(name('UserUnit'))?.asNumber?.()||1;
 const header=points(HEADER_MM)/userUnit,vertical=rotation===90||rotation===270;
 const extension={
  0:{box:[x,y,width,height+header],label:{x,y:top}},
  90:{box:[x-header,y,width+header,height],label:{x,y}},
  180:{box:[x,y-header,width,height+header],label:{x:right,y}},
  270:{box:[x,y,width+header,height],label:{x:right,y:top}},
 }[rotation];
 if(!extension)throw new Error('Produktionsoriginalet har en ogiltig sidrotation.');
 const [cx,cy,cw,ch]=extension.box;
 const left=Math.min(media.x,cx),bottom=Math.min(media.y,cy);
 const original=source.node.Contents();
 const streams=original instanceof PDFArray?original.asArray():[source.node.get(name('Contents'))].filter(Boolean);
 // Keep the original content streams and resource references in the same document.
 // The crop clip keeps artwork outside the original visible area out of the label band.
 const clip=context.register(context.flateStream(`q\n${x} ${y} ${width} ${height} re W n\n`));
 const restore=context.getPopGraphicsStateContentStream();
 const pages=[source];
 for(let index=1;index<quantity;index++){
  const node=source.node.clone(context);
  pages.push(pdf.addPage(PDFPage.of(node,context.register(node),pdf)));
 }
 const layer=printLayer(pdf);
 const labelWidth=vertical?height:width;
 for(const [index,page] of pages.entries()){
  page.node.set(name('Contents'),context.obj([clip,...streams,restore]));
  page.setMediaBox(left,bottom,Math.max(media.x+media.width,cx+cw)-left,Math.max(media.y+media.height,cy+ch)-bottom);
  page.setCropBox(cx,cy,cw,ch);
  page.setTrimBox(trim.x,trim.y,trim.width,trim.height);
  const [embedded]=await pdf.embedPdf(await labelPage(label,labelWidth*userUnit,header*userUnit,index+1,quantity));
  const resources=page.node.normalizedEntries().Resources;
  const properties=resources.lookupMaybe(name('Properties'),PDFDict)||context.obj({});
  resources.set(name('Properties'),properties);
  const key=properties.uniqueKey('JSFOrderLabel');
  properties.set(key,layer);
  page.pushOperators(PDFOperator.of(PDFOperatorNames.BeginMarkedContentSequence,[name('OC'),key]));
  page.drawPage(embedded,{...extension.label,width:labelWidth,height:header,rotate:degrees(rotation)});
  page.pushOperators(endMarkedContent());
 }
 return Buffer.from(await pdf.save({useObjectStreams:false}));
}

module.exports={markProductionPdf};
