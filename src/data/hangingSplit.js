const {hangingFaceAppearance}=require('./additionalHangingArticles');
const {hangingSymbolKind}=require('./hangingTargetRules');
const {hangingSymbolRatio,hangingTargetFields,hangingGraphicPlacements,hangingTextLine,isDoubleLineHangingSign}=require('./hangingTargetLayout');
const {hangingRowsMm}=require('./hangingRows');
const {hangingTextHeightMm}=require('./hangingTextSize');

const SIDES=['left','right'];
const DIRECTIONS={none:'Ingen pil',left:'Vänster',right:'Höger',up:'Upp',down:'Ned'};
const direction=value=>Object.hasOwn(DIRECTIONS,value)?value:'none';
const mirror=value=>({left:'right',right:'left'}[value]||value);
const supportsHangingSplit=product=>['1000','1500'].includes(String(product?.hangingSignSizeMm||product?.hangingSignRules?.widthMm))
  && !product.hangingSignTextOnly && !product.vinylText
  && (product.productType==='pendlad_skylt'||product.previewType==='hanging_sign');
const splitHasTwoLines=isDoubleLineHangingSign;
function hangingStripeWidthMm(product){
 const width=Number(product?.hangingSignRules?.sideStripeMm);
 return Number.isFinite(width)&&width>0?width:4;
}

function mirrorHangingSplit(face){
 return Object.fromEntries(SIDES.map((side,index)=>{
  const half=face[SIDES[1-index]]||{};
  return [side,{...half,arrow:mirror(half.arrow)}];
 }));
}

function getHangingSplitFace(product,form,back=false){
 if(!supportsHangingSplit(product)||!form?.hangingSplit)return null;
 if(!back)return form.hangingSplit.front===false?null:form.hangingSplit;
 if(form.hangingSplit.back===false)return null;
 if(form.hangingSplit.back)return form.hangingSplit.back;
 return product.hangingSignBackDefaultText||form.hangingSplit.front===false?null:mirrorHangingSplit(form.hangingSplit);
}

function hangingSplitSymbolIds(face){
 return SIDES.flatMap(side=>{
  const ids=face?.[side]?.hangingSignSymbols;
  return Array.isArray(ids)?ids.filter(id=>typeof id==='string'&&id&&id!=='none'):[];
 });
}

function hangingSplitText(face){
 return SIDES.flatMap(side=>face?.[side]?.hangingSignWithoutText?[]:[face?.[side]?.text,face?.[side]?.line2]).filter(text=>String(text||'').trim()).join(' / ');
}

let textContext;
function browserTextWidth(line,cap,bold){
 if(typeof CanvasRenderingContext2D==='undefined')return 0;
 textContext??=document.createElement('canvas').getContext('2d');
 if(!textContext)return 0;
 textContext.font=`${bold?700:400} ${cap/.715}px Arial`;
 return textContext.measureText(line).width;
}

function hangingSplitLayout(product,face,findAsset,{back=false,form={},measureWidth=browserTextWidth}={}){
 const rules=product.hangingSignRules||{};
 const width=Number(product.hangingSignSizeMm||rules.widthMm);
 const height=Number(product.hangingSignHeightMm||rules.heightMm||(width===1500?140:93));
 const large=width===1500, double=splitHasTwoLines(product);
 const arrowWidth=large?110:60, arrowHeight=large?80:50, edge=Number(rules.arrowEdgeMm)||30;
 const {centers,symbolSize:size}=hangingRowsMm(width,height,double);
 const gap=Number(rules.symbolGapMm)||5;
 const cap=hangingTextHeightMm(width,form);
 const green=hangingFaceAppearance(product,back).isGreen;
 const middle=width/2,innerGap=14;
 const epsilon=.00001;
 const halvesAt=dividerMm=>SIDES.map(side=>{
  const half=face[side]||{},left=side==='left',start=left?0:dividerMm,end=left?dividerMm:width;
  const arrow=direction(half.arrow), arrowInset=arrow==='none'?0:edge+arrowWidth+20;
  const outer=left?start+Math.max(edge,arrowInset):end-Math.max(edge,arrowInset);
  const [first,second]=half.hangingSignWithoutText?['','']:[half.text,double?half.line2:''].map(hangingTextLine);
  const assets=hangingSplitSymbolIds({[side]:half}).map(id=>({...findAsset(id),id}))
   .filter(asset=>!green||hangingSymbolKind(asset)==='target');
  const lines=double?[first,second]:first?[first]:[];
  const leftEdge=left?outer:start+innerGap,rightEdge=left?end-innerGap:outer;
  const leftCursors=[leftEdge,leftEdge],rightCursors=[rightEdge,rightEdge];
  const before=half.hangingTargetPosition?half.hangingTargetPosition==='left':left;
  const symbolsBefore=half.hangingSymbolPosition?half.hangingSymbolPosition==='left':left;
  const placements=hangingGraphicPlacements(assets,hangingTargetFields(half),{double,targetLeft:before,symbolLeft:symbolsBefore,secondLineText:second});
  const symbols=placements.map(({asset,row,left:placeLeft})=>{
    const rowIndex=row-1;
    const cursors=placeLeft?leftCursors:rightCursors,cursor=cursors[rowIndex];
    const w=size*(asset.ratio||hangingSymbolRatio(asset));
    const x=placeLeft?cursor:cursor-w;
    cursors[rowIndex]+=placeLeft?w+gap:-(w+gap);
    const y=centers[rowIndex]-size/2;
    return {...asset,x,y,width:w,height:size,row,placeLeft};
   });
  const textBounds=leftCursors.map((cursor,index)=>({
   left:cursor+(cursor!==leftEdge?10:0),
   right:rightCursors[index]-(rightCursors[index]!==rightEdge?10:0),
   align:left||cursor!==leftEdge?'left':'right',
  }));
  // Content growing out from the divider must stop before the arrow's
  // reserved area, just like content starting at the outer edge.
  const leftLimit=left&&arrow==='none'?start+innerGap:leftEdge;
  const rightLimit=!left&&arrow==='none'?end-innerGap:rightEdge;
  const symbolSpare=Math.min(
   left?end-innerGap-outer:outer-start-innerGap,
   ...symbols.map(symbol=>symbol.placeLeft?rightLimit-symbol.x-symbol.width:symbol.x-leftLimit),
   ...leftCursors.map((cursor,index)=>cursor!==leftEdge&&rightCursors[index]!==rightEdge?rightCursors[index]+2*gap-cursor:Infinity)
  );
  const textSpare=Math.min(...lines.flatMap((line,index)=>line?
   [textBounds[index].right-textBounds[index].left-measureWidth(line,cap,!large)]:[]));
  const spare=Math.min(symbolSpare,textSpare);
  const error=symbolSpare< -epsilon||symbols.some(symbol=>symbol.y<0||symbol.y+symbol.height>height||
   (symbol.row===2&&centers[1]-centers[0]<size))
   ? 'Symbolerna och målpunkterna får inte plats på halvan.'
   : textSpare< -epsilon?'Texten får inte plats på halvan. Korta texten eller flytta innehåll till den andra halvan.':null;
  return {side,arrow,lines,symbols,textBounds,spare,error,arrowBox:{x:left?edge:width-edge-arrowWidth,
   y:centers[0]-arrowHeight/2,width:arrowWidth,height:arrowHeight}};
 });
 const halves=halvesAt(middle);
 const needsSpace=halves.findIndex(half=>half.spare< -epsilon);
 if(needsSpace===-1)return {width,height,dividerMm:middle,halves};
 const own=halves[needsSpace],other=halves[1-needsSpace];
 const required=-own.spare,available=Math.max(0,other.spare);
 const dividerMm=middle+(needsSpace===0?1:-1)*Math.min(required,available);
 return {width,height,dividerMm,halves:dividerMm===middle?halves:halvesAt(dividerMm)};
}

function hangingSplitError(product,form,assets=[],back=false){
 const face=getHangingSplitFace(product,form,back);
 if(!face)return null;
 const {halves}=hangingSplitLayout(product,face,id=>assets.find(asset=>asset.id===id),{back,form});
 for(const half of halves){
  if(half.error)return (half.side==='left'?'Vänster halva: ':'Höger halva: ')+half.error;
 }
 if(!halves.some(half=>half.lines.some(Boolean)||half.symbols.length||half.arrow!=='none'))return 'Lägg till innehåll på den delade skylten.';
 return null;
}

module.exports={SIDES,DIRECTIONS,supportsHangingSplit,splitHasTwoLines,mirrorHangingSplit,getHangingSplitFace,hangingSplitSymbolIds,hangingSplitText,hangingSplitLayout,hangingSplitError,hangingStripeWidthMm};
