// Calibrated against the supplied front views. All offsets are millimetres
// from the upper-left corner of the paper insert, rather than the whole photo.
const ARTICLES=['0601','0602','0603','0604','0607','0608'];
const DOOR_BASELINES={first:28.3,second:51.8,third:76.5};
const REFERENCE={line1LeftMm:14.5,line2LeftMm:14.5,line1BaselineMm:DOOR_BASELINES.first,line2BaselineMm:DOOR_BASELINES.second,
 line1TextHeightMm:15.5,line2TextHeightMm:15.5,nameLeftMm:14.5,nameBaselineMm:59.8,nameTextHeightMm:10.1,
 titleLeftMm:14.5,titleBaselineMm:72.5,titleTextHeightMm:6.56,titleItalic:true};

function normalizeDoorTextReference(product={}) {
 const article=String(product.articleNumber||'').padStart(4,'0');
 if(product.doorSignTextEnabled===false||product.doorSignTextConfig?.numberPanel)return product;
 const config=product.doorSignTextConfig||{};
 if(config.verticalReferenceVersion===2)return product;
 const known=ARTICLES.includes(article);
 if(!known&&product.previewType!=='door_sign'&&product.productType!=='dorrskylt'&&product.doorSignTextEnabled!==true)return product;
 const tactile=['0601','0603'].includes(article);
 const original=known&&product.doorTextReferenceVersion!==1&&config.referenceVersion!==1
  ? {...config,...REFERENCE,...(tactile?{brailleLeftMm:14.5,brailleBaselineMm:74.5,brailleFontSizeMm:6.5}:{})}
  : config;
 const baseline=(value,legacy,replacement)=>value==null||legacy.includes(Number(value))?replacement:value;
 return {...product,doorTextReferenceVersion:1,doorSignTextConfig:{...original,referenceVersion:1,verticalReferenceVersion:2,
  line1BaselineMm:baseline(original.line1BaselineMm??original.tactileLine1BaselineMm,[27.5,28],DOOR_BASELINES.first),
  line2BaselineMm:baseline(original.line2BaselineMm??original.tactileLine2BaselineMm,[47.5,54],DOOR_BASELINES.second),
 }};
}

function doorTextLines(first = '', extra = '') {
 const lines=[first,extra].join('\n').split(/\r?\n/).slice(0,3);
 while(lines.length>1&&!lines.at(-1))lines.pop();
 return lines;
}

function getDoorSideTextPlacement(config, form, {obstacles=[], braille=false}={}) {
 const value=String(form?.doorSideText||'').trim().replace(/\s+/g,' ');
 if(!value||config.numberPanel)return null;
 const capHeight=15.5, insetX=6, insetY=3.525, margin=14.5;
 const number=obstacles.find(box=>box.kind==='number');
 const limit=braille?insetY+(Number(config.brailleBaselineMm)||74.5)-10:insetY+82.7;
 const y=Math.min(number?number.y+number.height:insetY+70,limit);
 const onLeft=form.doorSideTextSide==='left';
 let left=insetX+margin, right=insetX+180-margin;
 for(const box of obstacles){
  if(y<box.y||y-capHeight>box.y+box.height)continue;
  if(box.side==='left')left=Math.max(left,box.x+box.width+5);
  else right=Math.min(right,box.x-5);
 }
 return {text:config.uppercase===false?value:value.toUpperCase(),x:onLeft?left:right,y,
  fontSize:capHeight/.715,textAnchor:onLeft?'start':'end',maxWidth:Math.max(1,right-left),keepBaseline:true};
}

function getDoorTextPlacement(config,preview,{obstacles=[],braille=false,sideText=null}={}) {
 const cap=.715,whiteX=6,whiteY=3.525;
 const n=(key,fallback)=>config[key]!=null&&config[key]!==''&&Number.isFinite(Number(config[key]))?Number(config[key]):fallback;
 const headingText=doorTextLines(preview.heading,preview.extra);
 const headCap=n('line1TextHeightMm',15.5),first=n('line1BaselineMm',DOOR_BASELINES.first),second=n('line2BaselineMm',DOOR_BASELINES.second);
 const third=first===DOOR_BASELINES.first&&second===DOOR_BASELINES.second?DOOR_BASELINES.third:second+(second-first);
 const heading=headingText.map((text,index)=>({text,x:whiteX+n(index?'line2LeftMm':'line1LeftMm',14.5),y:whiteY+[first,second,third][index],fontSize:(index?n('line2TextHeightMm',headCap):headCap)/cap,keepBaseline:true}));
 const lastHead=heading[heading.length-1]?.y||whiteY;
 const nameText=String(preview.name||'').split(/\r?\n/).filter(Boolean).slice(0,2),nameCap=n('nameTextHeightMm',10.1),nameGap=n('nameLineGapMm',nameCap*1.25);
 const defaultName=n('nameBaselineMm',59.8);
 const nameBaseline=defaultName===59.8&&heading.length===2&&nameText.length===1&&!braille?DOOR_BASELINES.third:defaultName;
 const firstName=Math.max(whiteY+nameBaseline-(nameText.length-1)*nameGap,lastHead+5+nameCap);
 const names=nameText.map((text,index)=>({text,x:whiteX+n('nameLeftMm',14.5),y:firstName+index*nameGap,fontSize:nameCap/cap}));
 const titleCap=n('titleTextHeightMm',6.56);
 const titleY=Math.max(whiteY+n('titleBaselineMm',72.5),(names.length?names[names.length-1].y:lastHead)+4+titleCap);
 const titles=preview.title?[{text:preview.title,x:whiteX+n('titleLeftMm',14.5),y:titleY,fontSize:titleCap/cap,italic:config.titleItalic!==false}]:[];
 const all=[...heading,...names,...titles],top=heading[0].y-headCap;
 // Keep every combination above the divider/braille; preserve the first cap top.
 const bottom=Math.min(whiteY+(braille?n('brailleBaselineMm',74.5)-6-4:82.7),
  sideText?sideText.y-sideText.fontSize*cap-4:Infinity);
 const used=Math.max(...all.map(line=>line.y));
 if(used>bottom){const scale=Math.max(.1,(bottom-top)/(used-top));all.forEach(line=>{line.y=top+(line.y-top)*scale;line.fontSize*=scale;});}
 all.forEach(line=>{
  let right=178;
  for(const box of obstacles){
   if(line.y<box.y||line.y-line.fontSize*cap>box.y+box.height)continue;
   if(box.x<96)line.x=Math.max(line.x,box.x+box.width+5);else right=Math.min(right,box.x-5);
  }
  line.maxWidth=Math.max(1,right-line.x);
 });
 return {heading,names,titles};
}
module.exports={normalizeDoorTextReference,getDoorTextPlacement,getDoorSideTextPlacement,DOOR_BASELINES};
