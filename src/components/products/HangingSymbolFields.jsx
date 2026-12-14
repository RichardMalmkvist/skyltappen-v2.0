import OptionSwitch from '../forms/OptionSwitch';
import './HangingSymbolFields.css';
import {useState} from 'react';
import {getHangingSignSymbols,getHangingSignSymbolKind} from '../../data/hangingSignSymbols';
import {isGreenHanging} from '../../data/hangingTargetRules';
import {isDoubleLineHangingSign} from '../../data/hangingSignBackText';
const control={font:'inherit',fontSize:12,padding:'10px 12px',border:'1px solid #dcd8d2',borderRadius:3,background:'#fff',color:'#494540'};
export default function HangingSymbolFields({selectedBadge,productForm,updateFormValue,fieldId="hangingSignSymbols",splitSide}) {
 const splitHalf=Boolean(splitSide);
 const [activeRows,setActiveRows]=useState({symbol:1,target:1});
 const legacy=productForm.hangingSignSymbol&&productForm.hangingSignSymbol!=='none'?[productForm.hangingSignSymbol]:[];
 const value=Array.isArray(productForm.hangingSignSymbols)?productForm.hangingSignSymbols:legacy;
 const library=getHangingSignSymbols({includeInactive:true}),kindOf=id=>getHangingSignSymbolKind(library.find(s=>s.id===id)||{id});
 const rows=Number(productForm.hangingTargetRows)===2?2:1;
 const doubleLine=isDoubleLineHangingSign(selectedBadge,productForm);
 const chooseTargetRow=doubleLine&&(splitHalf||rows===2);
 const setSelection=next=>{updateFormValue('hangingSignSymbols',next);updateFormValue('hangingSignSymbol',next.find(Boolean)||'none');};
 const groups=[{kind:'symbol',label:'Symboler',stateKey:'hangingUseSymbols',placementKey:'hangingSymbolPosition',placementLabel:'Symbolernas placering'},{kind:'target',label:'Målpunkter',stateKey:'hangingUseTargets',placementKey:'hangingTargetPosition',placementLabel:'Målpunkternas placering'}]
  .filter(group=>!isGreenHanging(selectedBadge)||group.kind==='target')
  .map(group=>({...group,expanded:productForm[group.stateKey]??value.some(id=>kindOf(id)===group.kind)}));
 return <div className="jsf-hanging-symbol-fields" id={fieldId} tabIndex={-1} style={{display:'grid',gap:14}}>
 {!selectedBadge.hangingSignTextOnly&&(productForm.hangingSignWithoutText||groups.some(group=>group.expanded))&&
  <OptionSwitch label={splitHalf?'Utan text på halvan':'Utan text på skylten'} checked={productForm.hangingSignWithoutText} onChange={checked=>updateFormValue('hangingSignWithoutText',checked)}/>}
 {groups.map(({kind,label,stateKey,placementKey,placementLabel,expanded})=>{
  const symbols=library.filter(s=>getHangingSignSymbolKind(s)===kind&&(s.active!==false||value.includes(s.id)));
  const assignmentKey=kind==='target'?'hangingTargetRowAssignments':'hangingSymbolRowAssignments';
  const assignments=productForm[assignmentKey]||{};
  const chooseRow=kind==='target'?chooseTargetRow:doubleLine;
  const activeRow=activeRows[kind];
  const setActiveRow=row=>setActiveRows(previous=>({...previous,[kind]:row}));
  return <div key={kind} style={{display:'grid',gap:10}}>
   <OptionSwitch label={label} checked={expanded} onChange={checked=>{updateFormValue(stateKey,checked);if(!checked)setSelection(value.filter(id=>kindOf(id)!==kind));}}/>
   {expanded&&<>
    <label style={{display:'grid',gap:6,fontSize:12}}>{placementLabel}
     <select style={control} value={productForm[placementKey]||splitSide||'right'} onChange={e=>updateFormValue(placementKey,e.target.value)}>
      <option value="left">{productForm.hangingSignWithoutText?'Vänster sida':'Före texten'}</option>
      <option value="right">{productForm.hangingSignWithoutText?'Höger sida':'Efter texten'}</option>
     </select>
    </label>
    {kind==='target'&&!selectedBadge.hangingSignTextOnly&&!splitHalf&&<div style={{display:'grid',gap:12}}>
     {doubleLine&&<label style={{display:'grid',gap:6,fontSize:12}}>Antal rader för målpunkter<select aria-label="Antal rader för målpunkter" style={control} value={rows} onChange={e=>{const next=Number(e.target.value),targets=value.filter(id=>kindOf(id)==='target');updateFormValue('hangingTargetRows',next);updateFormValue('hangingTargetRowAssignments',Object.fromEntries(targets.map((id,i)=>[id,next===2&&i>=Math.ceil(targets.length/2)?2:1])));setActiveRow(1);}}><option value="1">En rad (rad 1)</option><option value="2">Välj rad per målpunkt</option></select></label>}
    </div>}
    {chooseRow&&<div role="group" aria-label={kind==='target'?'Välj målpunktens rad':'Välj symbolens rad'} style={{display:'flex',gap:8}}>{[1,2].map(row=><button key={row} type="button" aria-pressed={activeRow===row} onClick={()=>setActiveRow(row)} style={{...control,background:activeRow===row?'#eee':'#fff'}}>Rad {row}</button>)}</div>}
    <div role="group" aria-label={label} style={{display:'flex',flexWrap:'wrap',gap:10}}>{symbols.map(symbol=>{const active=value.includes(symbol.id),row=Number(assignments[symbol.id])===2?2:1;return <button key={symbol.id} type="button" aria-label={symbol.name} aria-pressed={active} onClick={()=>{
     if(kind==='target'&&chooseTargetRow&&splitHalf)updateFormValue('hangingTargetRows',2);
     if(chooseRow&&active&&row!==activeRow){updateFormValue(assignmentKey,{...assignments,[symbol.id]:activeRow});return;}
     setSelection(active?value.filter(id=>id!==symbol.id):[...value,symbol.id]);if(chooseRow)updateFormValue(assignmentKey,{...assignments,[symbol.id]:activeRow});
    }} style={{...control,position:'relative',width:94,minHeight:104,padding:10,display:'grid',gridTemplateRows:'58px auto',justifyItems:'center',gap:8,background:active?'#f0f0f0':'#fff'}}>
     {active&&<span style={{position:'absolute',top:3,right:4,fontSize:10}}>{chooseRow?`Rad ${row}`:'✓'}</span>}<img src={symbol.image} alt="" style={{width:54,height:54,objectFit:'contain'}}/><span>{symbol.name}</span>
    </button>;})}</div>
    {!symbols.length&&<div style={{fontSize:12,color:'#77716a'}}>Inga {kind==='target'?'målpunkter':'symboler'} tillgängliga.</div>}
   </>}
  </div>;
 })}</div>;
}
