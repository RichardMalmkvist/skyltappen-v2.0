const {hangingSymbolKind,isGreenHanging,greenTargetsEnabled}=require('./hangingTargetRules');
const {hangingRowsMm}=require('./hangingRows');
const KEYS=['hangingSymbolPosition','hangingSymbolRowAssignments','hangingTargetPosition','hangingTargetRows','hangingTargetRowAssignments','hangingSignWithoutText'];
const isDoubleLineHangingSign=(product={},form={})=>
 (product.hangingSignTextMode||form.hangingSignTextMode)==='double'||String(product.articleNumber||'').trim()==='0305';
const hangingTextLine=value=>String(value??'').trimEnd();

function hangingDoubleTextLines(form,occupiedRows){
 const first=hangingTextLine(form.customTextLine1??form.customText);
 return [first||(occupiedRows.includes(1)?'':hangingTextLine(form.customText)),hangingTextLine(form.customTextLine2)];
}
function hangingTargetFields(form={}) {
 const assignments=value=>Object.fromEntries(Object.entries(value||{}).map(([id,row])=>[id,Number(row)===2?2:1]));
 return {hangingSymbolPosition:form.hangingSymbolPosition==='left'?'left':'right',hangingSymbolRowAssignments:assignments(form.hangingSymbolRowAssignments),hangingTargetPosition:form.hangingTargetPosition==='left'?'left':'right',hangingTargetRows:Number(form.hangingTargetRows)===2?2:1,hangingTargetRowAssignments:assignments(form.hangingTargetRowAssignments),hangingSignWithoutText:Boolean(form.hangingSignWithoutText)};
}
function hangingGraphicPlacements(assets,options,{double,targetLeft,symbolLeft,secondLineText}){
 const placements=assets.map(asset=>{
  const target=hangingSymbolKind(asset)==='target';
  const row=double?(target?(options.hangingTargetRows===2&&options.hangingTargetRowAssignments[asset.id]===2?2:1):options.hangingSymbolRowAssignments[asset.id]||1):1;
  return {asset,target,row,left:target?targetLeft:symbolLeft};
 });
 if(!placements.some(item=>item.row===2)){
  if(double&&options.hangingTargetRows===2)placements.sort((a,b)=>Number(a.target)-Number(b.target));
  return placements;
 }
 // On a graphic-only lower row, symbols can follow left-aligned targets directly.
 if(targetLeft&&!secondLineText&&placements.some(item=>item.target&&item.row===2)){
  for(const item of placements)if(item.row===2&&!item.target)item.left=true;
 }
 const order=item=>item.row===1?(options.hangingTargetRows===2&&item.target?1:0):item.target?3:item.left?4:2;
 return placements.sort((a,b)=>order(a)-order(b));
}
function hangingSymbolRatio(asset={}) {
 try{
  let image=String(asset.image||'');
  if(image.startsWith('data:image/svg+xml')){const comma=image.indexOf(',');image=/;base64/i.test(image.slice(0,comma))?(typeof atob==='function'?atob(image.slice(comma+1)):Buffer.from(image.slice(comma+1),'base64').toString('utf8')):decodeURIComponent(image.slice(comma+1));}
  const viewBox=image.match(/viewBox\s*=\s*["']([^"']+)["']/i)?.[1]?.trim().split(/[\s,]+/).map(Number);
  if(viewBox?.length===4&&viewBox[2]>0&&viewBox[3]>0)return viewBox[2]/viewBox[3];
 }catch{}
 return 1;
}
function hangingTargetLayout(product,form,symbols=[],{strict=true}={}) {
 const errors=[],problem=message=>{if(strict)throw new Error(message);errors.push(message);};
 const options=hangingTargetFields(form),rules=product.hangingSignRules||{},width=Number(product.hangingSignSizeMm||rules.widthMm||1500),height=Number(product.hangingSignHeightMm||rules.heightMm||(width>=1500?200:150));
 const large=width>=1500,gap=Number(rules.symbolGapMm)||5,edge=Number(rules.symbolRightMm)||(large?190:125),start=Number(rules.textStartMm)||(large?190:130);
 const double=isDoubleLineHangingSign(product,form);
 const {centers,symbolSize:size}=hangingRowsMm(width,height,double);
 const placements=hangingGraphicPlacements(symbols,options,{double,targetLeft:options.hangingTargetPosition==='left',symbolLeft:options.hangingSymbolPosition==='left',
  secondLineText:!options.hangingSignWithoutText&&String(form.customTextLine2||'').trim()});
 if(placements.some(item=>item.row===2)&&centers[1]-centers[0]<size)problem('Symbolerna och målpunkterna får inte plats i två rader på denna skylt.');
 // Preview, validation and production share the same per-row target limit.
 if(symbols.length>48)problem('Använd högst 48 symboler eller målpunkter per skylt.');
 const maxTargets=large?9:10,targetCounts=[0,0];
 for(const {target,row} of placements){if(target&&++targetCounts[row-1]>maxTargets){problem('Använd högst '+maxTargets+' målpunkter i bredd per rad på denna skylt.');break;}}
 const items=[],cursors=[width-edge,width-edge],leftCursors=[start,start];
 for(const {asset:symbol,row,left} of placements){
  const index=row-1,w=size*(Number(symbol.ratio)||1);
  const x=left?leftCursors[index]:cursors[index]-w;
  if(left)leftCursors[index]=x+w+gap;else cursors[index]=x-gap;
  const y=centers[index]-size/2;
  if(x<4||x+w>width-4)problem('Målpunkterna får inte plats på skyltens bredd.');
  items.push({...symbol,x,y,width:w,height:size,row,left});
 }
 for(const a of items)for(const b of items)if(a!==b&&a.x<b.x+b.width&&a.x+a.width>b.x&&a.y<b.y+b.height&&a.y+a.height>b.y)problem('Symbolerna och målpunkterna överlappar. Välj färre eller ändra rad.');
 const occupiedRows=[...new Set(items.map(item=>item.row))];
 const textLines=double?hangingDoubleTextLines(form,occupiedRows):[];
 const textItems=double?items.filter(item=>!item.left||textLines[item.row-1]||!occupiedRows.includes(item.row)):items;
 const leftEnd=Math.max(start,...textItems.filter(i=>i.left).map(i=>i.x+i.width+gap));
 const rightStart=Math.min(width,...items.filter(i=>!i.left).map(i=>i.x-gap));
 return {items,occupiedRows,textItems,textStart:leftEnd,textRight:rightStart,width,height,error:errors[0]};
}
function hangingWithoutTextError(form={}) {
 if(!form.hangingSignWithoutText)return null;
 const ids=Array.isArray(form.hangingSignSymbols)?form.hangingSignSymbols:[];
 return ids.some(id=>typeof id==='string'&&id.trim()&&id!=='none')?null:'Välj minst en symbol eller målpunkt när skylten saknar text.';
}
function selectedSymbols(product,form,assets){
 const ids=Array.isArray(form.hangingSignSymbols)?form.hangingSignSymbols:form.hangingSignSymbol&&form.hangingSignSymbol!=='none'?[form.hangingSignSymbol]:[];
 return ids.map(id=>({...assets.find(a=>a.id===id),id})).filter(asset=>!isGreenHanging(product)||(greenTargetsEnabled(product)&&hangingSymbolKind(asset)==='target'));
}
function hangingTargetError(product,form,assets=[]) {
 const symbols=selectedSymbols(product,form,assets);
 const missing=hangingWithoutTextError({...form,hangingSignSymbols:symbols.map(s=>s.id)});if(missing)return missing;
 try{hangingTargetLayout(product,form,symbols.map(a=>({...a,ratio:hangingSymbolRatio(a)})));return null;}catch(error){return error.message;}
}
function missingHangingTextRow(product,form,assets=[]){
 const {occupiedRows}=hangingTargetLayout(product,form,selectedSymbols(product,form,assets),{strict:false});
 return hangingDoubleTextLines(form,occupiedRows).findIndex((line,index)=>!line&&!occupiedRows.includes(index+1))+1;
}

function hangingTextClearance({rows,items,start,minStart,maxRight,gap,back}){
 const rightItems=items.filter(item=>!item.left);
 let textToSymbol=Infinity;
 for(const row of rows){
  for(const item of rightItems){
   if(row.top<item.y+item.height&&row.bottom>item.y){
    textToSymbol=Math.min(textToSymbol,item.x-start-row.right);
   }
  }
 }
 const needed=Math.max(0,Math.max(15,gap)-textToSymbol);
 const minimumMove=Math.max(0,gap-textToSymbol);
 if(back){
  const available=rightItems.length?maxRight-Math.max(...rightItems.map(item=>item.x+item.width)):0;
  const move=Math.min(needed,Math.max(0,available));
  return {textShift:0,symbolShift:move,overlap:move+1e-6<minimumMove};
 }
 const leftLimit=Math.max(minStart,...items.filter(item=>item.left).map(item=>item.x+item.width+gap));
 const move=Math.min(needed,Math.max(0,start-leftLimit));
 return {textShift:-move,symbolShift:0,overlap:move+1e-6<minimumMove};
}

module.exports={HANGING_TARGET_KEYS:KEYS,hangingTargetFields,hangingSymbolRatio,hangingGraphicPlacements,hangingTargetLayout,hangingWithoutTextError,hangingTargetError,hangingTextClearance,isDoubleLineHangingSign,hangingTextLine,hangingDoubleTextLines,missingHangingTextRow};
