const PDFDocument=require('pdfkit'),crypto=require('crypto');
const SVGtoPDF=require('svg-to-pdfkit');
const {projectSigns}=require('./projectSigns');
const {getSignArtwork}=require('../src/data/signArtwork');
const fail=message=>{throw Object.assign(new Error(message),{status:400});};
const PDF_TEXT=/^[\x20-\x7E\xA0-\xFF€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]+$/u;
function png(data,maxBytes=10*1024*1024){
 const match=/^data:image\/png;base64,([A-Za-z0-9+/]+={0,2})$/.exec(String(data));
 if(!match||match[1].length>Math.ceil(maxBytes/3)*4)fail('Korrektursidan kunde inte läsas. Försök skapa PDF-filen igen.');
 const bytes=Buffer.from(match[1],'base64');
 if(bytes.length<33||bytes.subarray(0,8).toString('hex')!=='89504e470d0a1a0a')fail('Ogiltig korrekturbild.');
 const width=bytes.readUInt32BE(16),height=bytes.readUInt32BE(20);
 if(width<1||height<1||width>5000||height>5000||width*height>16000000)fail('Korrekturbilden är för stor.');
 return {bytes,width,height};
}
function validPlacement({x,y,w,h}={}){
 return [x,y,w,h].every(Number.isFinite)&&x>=0&&y>=0&&w>0&&h>0&&x+w<=1&&y+h<=1;
}

function vectorProofArtwork(entries,pages,document){
 if(!Array.isArray(entries)||entries.length>1000)fail('Ogiltiga vektormotiv i korrekturet.');
 const positions=new Map();
 if(!entries.length)return positions;
 const signs=new Map(projectSigns(document.project).map(sign=>[sign.key,getSignArtwork(sign.configuration)]));
 const assets=new Map((document.assets||[]).map(asset=>[asset.signKey,asset]));
 const seen=new Set();
 for(const entry of entries){
  const {page,signKey,id,x,y,w,h,outline}=entry||{};
  const sign=signs.get(signKey),asset=assets.get(signKey);
  const source=asset?.proof?.id===id?asset.proof:asset?.production;
  if(!Number.isInteger(page)||page<0||page>=pages||!validPlacement(entry)||
   seen.has(signKey)||sign?.mime!=='image/svg+xml'||sign.id!==id||source?.id!==id||source.mime!=='image/svg+xml'||!source.data)fail('Vektormotivet kunde inte kopplas till den sparade skylten.');
  if(outline!==undefined&&(!outline||!validPlacement(outline)||!Number.isFinite(outline.radius)||outline.radius<0||outline.radius>.5))fail('Skyltens kontur har en ogiltig placering.');
  seen.add(signKey);
  if(!positions.has(page))positions.set(page,[]);
  positions.get(page).push({x,y,w,h,outline,svg:Buffer.from(source.data,'base64').toString()});
 }
 return positions;
}

function validateDescriptionText(descriptions,pageCount){
 if(descriptions===undefined)return;
 if(!Array.isArray(descriptions)||descriptions.length!==pageCount)fail('Ogiltiga beskrivningstexter i korrekturet.');
 for(const lines of descriptions){
  if(!Array.isArray(lines)||lines.length>1000)fail('Ogiltiga beskrivningstexter i korrekturet.');
  for(const {text,x,y,w,size,bold} of lines.map(line=>line||{})){
   if(typeof text!=='string'||text.length>2000||!PDF_TEXT.test(text)||typeof bold!=='boolean'||
    ![x,y,w,size].every(Number.isFinite)||x<0||y<=0||y>=1||w<=0||x+w>1||size<=0||size>.05)fail('En beskrivningstext har en ogiltig placering.');
  }
 }
}

async function makeProjectProofPdf(pages,proof,entries=[],document,descriptions){
 if(!Array.isArray(pages)||pages.length<1||pages.length>100)fail('Korrekturet måste innehålla 1–100 sidor.');
 validateDescriptionText(descriptions,pages.length);
 let total=0;const images=pages.map(page=>{const image=png(page);total+=image.bytes.length;if(total>24*1024*1024)fail('Korrekturet är för stort. Dela upp det i flera korrektur.');if(Math.abs(image.width/image.height-297/210)>.02)fail('Korrektursidorna ska vara A4 liggande.');return image;});
 const vectorArt=vectorProofArtwork(entries,pages.length,document);
 const doc=new PDFDocument({autoFirstPage:false,info:{Title:`${proof.proofNumber} · Version ${proof.version} · ${proof.projectName}`,Creator:'JSF Flow',Subject:'Sparad korrekturversion'}}),chunks=[];
 const done=new Promise((resolve,reject)=>{doc.on('data',chunk=>chunks.push(chunk));doc.on('end',()=>resolve(Buffer.concat(chunks)));doc.on('error',reject);});done.catch(()=>{});
 try{
  for(const [index,image] of images.entries()){
   doc.addPage({size:'A4',layout:'landscape',margin:0});
   const {width:pageWidth,height:pageHeight}=doc.page;
   doc.image(image.bytes,0,0,{width:pageWidth,height:pageHeight});
   for(const art of vectorArt.get(index)||[]){
    const width=art.w*pageWidth,height=art.h*pageHeight,x=art.x*pageWidth,y=art.y*pageHeight;
    const svg=art.svg.replace(/<svg\b[^>]*>/,tag=>tag.replace(/\bwidth="[^"]*"/,`width="${width}"`).replace(/\bheight="[^"]*"/,`height="${height}"`));
    doc.save().rect(x,y,width,height).clip();
    SVGtoPDF(doc,svg,x,y,{width,height,assumePt:true,preserveAspectRatio:'none'});
    doc.restore();
    if(art.outline){
     const box=art.outline,ow=box.w*pageWidth,oh=box.h*pageHeight,ox=box.x*pageWidth,oy=box.y*pageHeight;
     doc.save().lineWidth(.18).strokeColor('#777777');
     if(box.radius)doc.roundedRect(ox,oy,ow,oh,Math.min(box.radius*ow,oh/2));
     else doc.rect(ox,oy,ow,oh);
     doc.stroke().restore();
    }
   }
   for(const {text,x,y,w,size,bold} of descriptions?.[index]||[]){
    doc.font(bold?'Helvetica-Bold':'Helvetica').fontSize(size*pageHeight).fillColor('#111111');
    const textWidth=doc.widthOfString(text);
    const horizontalScaling=textWidth?Math.min(150,Math.max(70,100*w*pageWidth/textWidth)):100;
    doc.text(text,x*pageWidth,y*pageHeight,{lineBreak:false,baseline:'alphabetic',horizontalScaling});
   }
  }
  doc.end();return await done;
 }catch(error){doc.destroy(error);throw Object.assign(new Error('Kunde inte skapa korrektur-PDF. Försök igen.'),{status:400});}
}
function validateProofArtwork(items,keys){
 if(!Array.isArray(items)||items.length>1000)fail('Ogiltiga skyltbilder i korrekturet.');
 const seen=new Set(),covered=new Set();let total=0;
 for(const item of items){if(!keys.includes(item.signKey)||seen.has(item.signKey))fail('Skyltbilden saknar en vald skylt.');seen.add(item.signKey);if(!Array.isArray(item.signKeys)||!item.signKeys.length||item.signKeys[0]!==item.signKey)fail('Ogiltig skyltgrupp.');for(const key of item.signKeys){if(!keys.includes(key)||covered.has(key))fail('Ogiltigt skyltval i PDF-filen.');covered.add(key);}total+=png(item.image).bytes.length;if(total>24*1024*1024)fail('Skyltbilderna är för stora. Dela upp korrekturet.');}
 if(covered.size!==keys.length)fail('Alla valda skyltar måste finnas med i PDF-filen.');
 return items;
}
module.exports={makeProjectProofPdf,validateProofArtwork,pdfHash:bytes=>crypto.createHash('sha256').update(bytes).digest('hex')};
