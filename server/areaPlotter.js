const {getAreaGeometry,isStripedDecor,getStripeSettings,stripeSettingsError}=require('../src/data/areaPricing');
const circleHalfWidth=(radius,y)=>Math.sqrt(Math.max(0,y*(2*radius-y)));

function circleBand(radius, top, bottom){
 const upper=circleHalfWidth(radius,top), lower=circleHalfWidth(radius,bottom);
 return `<path d="M ${radius-upper} ${top} H ${radius+upper} A ${radius} ${radius} 0 0 1 ${radius+lower} ${bottom} H ${radius-lower} A ${radius} ${radius} 0 0 1 ${radius-upper} ${top} Z"/>`;
}

function areaCutLayout(form){
 const geometry=getAreaGeometry(form);
 if(!geometry)throw new Error('Etsfolieringen saknar giltiga mått för plotterfilen.');
 const stripeError=stripeSettingsError(form,form);
 if(stripeError)throw new Error(stripeError);
 const {areaWidthMm:width,areaHeightMm:height,areaShape}=geometry;
 if(width>5000||height>5000)throw new Error('En plotterfil i skala 1:1 kan vara högst 5 000 mm bred och hög per stycke.');

 const circle=areaShape==='circle', radius=width/2;
 const {stripeHeightMm,stripeGapMm}=getStripeSettings(form,form);
 const outline=circle?`<circle cx="${radius}" cy="${radius}" r="${radius}"/>`:`<rect width="${width}" height="${height}"/>`;
 if(!isStripedDecor(form))return {width,height,body:outline};
 if(stripeGapMm===0){
  const cuts=[];
  for(let index=1;index*stripeHeightMm<height-1e-7;index++){
   const y=index*stripeHeightMm,left=circle?radius-circleHalfWidth(radius,y):0;
   cuts.push(`<path d="M ${left} ${y} H ${width-left}"/>`);
  }
  return {width,height,body:outline+cuts.join('')};
 }
 const pitch=stripeHeightMm+stripeGapMm, bands=[];
 for(let index=0;index<Math.ceil(height/pitch);index++){
  const top=index*pitch,bottom=Math.min(top+stripeHeightMm,height);
  if(bottom-top<1e-7)break;
  bands.push(circle?circleBand(radius,top,bottom):`<rect y="${top}" width="${width}" height="${bottom-top}"/>`);
 }
 return {width,height,body:bands.join('')};
}

module.exports={areaCutLayout};
