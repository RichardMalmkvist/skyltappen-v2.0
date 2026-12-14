import {useId} from 'react';
import OptionSwitch from '../forms/OptionSwitch';
import HangingSymbolFields from './HangingSymbolFields';
import {DIRECTIONS,SIDES,mirrorHangingSplit,splitHasTwoLines} from '../../data/hangingSplit';
import {customizeHangingBack} from '../../data/hangingSignBackText';

function initialSplit(form,text=form.customTextLine1||form.customText||''){
 const ids=form.hangingSignSymbols?.length?form.hangingSignSymbols:[form.hangingSignSymbol].filter(id=>id&&id!=='none');
 return {
  left:{text:form.hangingSignWithoutText?'':text,line2:form.hangingSignWithoutText?'':form.customTextLine2||'',
   arrow:form.leftArrowDirection!=='none'&&form.leftArrowDirection||(form.arrowPlacement==='left'?form.arrowDirection:'left')},
  right:{arrow:form.rightArrowDirection!=='none'&&form.rightArrowDirection||(form.arrowPlacement==='right'?form.arrowDirection:'right'),hangingSignSymbols:ids,
   hangingTargetRows:form.hangingTargetRows,hangingTargetRowAssignments:form.hangingTargetRowAssignments,hangingSymbolRowAssignments:form.hangingSymbolRowAssignments},
 };
}

export default function HangingSplitFields({Field,selectedBadge:product,productForm:form,setProductForm,inputStyle,doubleSided}){
 const id=useId(), split=form.hangingSplit;
 const frontSplit=Boolean(split&&split.front!==false);
 const patchHalf=(side,back,key,value)=>setProductForm(previous=>{
  const layout=previous.hangingSplit;
  const face=back?layout.back:layout;
  const changed={...face,[side]:{...face[side],[key]:value}};
  return {...previous,hangingSplit:back?{...layout,back:changed}:changed};
 });
 const toggle=checked=>setProductForm(previous=>{
  const back=doubleSided?previous.hangingSplit?.back:undefined;
  return {...previous,hangingSplit:checked?{...initialSplit(previous),back}:back?{front:false,back}:null};
 });
 const defaultBackSplit=previous=>product.hangingSignBackDefaultText
  ?{left:{text:product.hangingSignBackDefaultText},right:{}}
  :mirrorHangingSplit(previous.hangingSplit?.front===false||!previous.hangingSplit?initialSplit(previous):previous.hangingSplit);
 const toggleBackSplit=checked=>setProductForm(previous=>{
  const layout=previous.hangingSplit||{front:false};
  if(checked)return {...previous,hangingSplit:{...layout,back:defaultBackSplit(previous)}};
  if(layout.front===false)return {...previous,hangingSplit:null};
  const defaultText=product.hangingSignBackDefaultText||layout.left?.text||layout.right?.text||'';
  return {...customizeHangingBack(previous,true,defaultText),hangingSplit:{...layout,back:false}};
 });
 const renderFace=(face,back)=>(
  <div role="group" aria-label={back?'Baksida':'Framsida'} style={{display:'grid',gap:12}}>
   {SIDES.map(side=>{
    const name=side==='left'?'Vänster halva':'Höger halva', half=face[side]||{};
    const prefix=`${id}-${back?'back':'front'}-${side}`;
    const set=(key,value)=>patchHalf(side,back,key,value);
    return <section key={side} role="group" aria-label={name} style={{display:'grid',gap:10,borderTop:'1px solid #e7e4df',paddingTop:12}}>
     <strong>{name}</strong>
     {!half.hangingSignWithoutText&&<Field label={splitHasTwoLines(product)?'Textrad 1':'Text'} htmlFor={prefix+'-text'}>
      <input id={prefix+'-text'} style={inputStyle} maxLength={80} value={half.text||''} onChange={event=>set('text',event.target.value)}/>
     </Field>}
     {!half.hangingSignWithoutText&&splitHasTwoLines(product)&&<Field label="Textrad 2" htmlFor={prefix+'-line2'}>
      <input id={prefix+'-line2'} style={inputStyle} maxLength={80} value={half.line2||''} onChange={event=>set('line2',event.target.value)}/>
     </Field>}
     <Field label="Pilriktning" htmlFor={prefix+'-arrow'}>
      <select id={prefix+'-arrow'} style={inputStyle} value={half.arrow||'none'} onChange={event=>set('arrow',event.target.value)}>
       {Object.entries(DIRECTIONS).map(([value,label])=><option key={value} value={value}>{label}</option>)}
      </select>
     </Field>
     <HangingSymbolFields splitSide={side} selectedBadge={back&&product.hangingSignBackDefaultText?{...product,categoryId:'grön'}:product}
      productForm={half} updateFormValue={set} fieldId={prefix+'-symbols'}/>
    </section>;
   })}
  </div>
 );
 return <div style={{display:'grid',gap:12}}>
  <OptionSwitch label="Mittstreck" checked={frontSplit} onChange={toggle}/>
  {frontSplit&&doubleSided&&<OptionSwitch label="Anpassa baksidan" checked={split.back!==undefined} onChange={checked=>setProductForm(previous=>{
   const {back,...front}=previous.hangingSplit;
   return {...previous,hangingSplit:checked?{...front,back:defaultBackSplit(previous)}:front};
  })}/>}
  {doubleSided&&(!frontSplit||split.back!==undefined)&&<OptionSwitch label="Mittstreck på baksidan" checked={Boolean(split?.back)} onChange={toggleBackSplit}/>}
  {frontSplit&&renderFace(split,false)}
  {split?.back&&doubleSided&&renderFace(split.back,true)}
 </div>;
}
