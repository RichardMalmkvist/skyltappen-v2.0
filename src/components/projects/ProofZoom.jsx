import {useEffect,useState} from 'react';

const limit = value => Math.max(50, Math.min(250, value));

export function useProofZoom(viewport, active = true) {
 const [zoom,setZoom]=useState(100);
 useEffect(()=>{
  const view=viewport.current;
  if(!active||!view)return;
  const handleWheel=event=>{
   if(!event.ctrlKey||!event.deltaY)return;
   event.preventDefault();
   setZoom(value=>limit(value+(event.deltaY<0?10:-10)));
  };
  view.addEventListener('wheel',handleWheel,{passive:false});
  return()=>view.removeEventListener('wheel',handleWheel);
 },[active,viewport]);
 return [zoom,setZoom];
}

export default function ProofZoom({zoom,setZoom}) {
 return <div className="proof-zoom" role="group" aria-label="Korrekturets zoom">
  <button type="button" aria-label="Zooma ut korrekturet" disabled={zoom<=50} onClick={()=>setZoom(value=>limit(value-10))}>−</button>
  <button type="button" aria-label={`Återställ zoom. Nu ${zoom} procent`} onClick={()=>setZoom(100)}>{zoom} %</button>
  <button type="button" aria-label="Zooma in korrekturet" disabled={zoom>=250} onClick={()=>setZoom(value=>limit(value+10))}>+</button>
 </div>;
}
