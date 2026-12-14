const {isDeepStrictEqual}=require('node:util');

const labels={
  name:'Benämning',description:'Beskrivning',material:'Material',notes:'Anteckningar',quantity:'Antal',
  text:'Skylttext',customText:'Skylttext',customTextLine1:'Textrad 1',customTextLine2:'Textrad 2',
  line2:'Textrad 2',backTextLine1:'Baksida, textrad 1',backTextLine2:'Baksida, textrad 2',
  doorHeading:'Rubrik',doorName:'Namn',doorTitle:'Titel',doorSideText:'Sidotext',doorNumber:'Nummer',title:'Titel',
  widthMm:'Bredd',heightMm:'Höjd',areaWidthMm:'Bredd',areaHeightMm:'Höjd',areaDiameterMm:'Diameter',
  areaShape:'Form',stripeHeightMm:'Randhöjd',stripeGapMm:'Mellanrum mellan ränder',
  arrow:'Pilriktning',arrowDirection:'Pilriktning',arrowPlacement:'Pilplacering',
  backArrowDirection:'Baksida, pilriktning',backArrowPlacement:'Baksida, pilplacering',
  hangingTextHeightMm:'Texthöjd',sizeMm:'Texthöjd',lineGapMm:'Radavstånd',align:'Textjustering',bold:'Fetstil',
  frameEnabled:'Ram',cornerRadiusMm:'Hörnradie',separatorEnabled:'Streck',gapMm:'Mellanrum mellan skyltar',
  target:'Målpunkt',floor:'Plan',showFloor:'Visa plan',lineStyle:'Linje till målpunkt',
  xMm:'Placering i sidled',yMm:'Placering i höjdled',
  hangingSignWithoutText:'Utan text',hangingSignDifferentBackText:'Anpassad baksida',hangingTargetRows:'Antal målpunktsrader'
};
const contexts={left:'Vänster halva',right:'Höger halva',back:'Baksida',lines:'Textblock',rows:'Rad',floors:'Våning',items:'Skylt i paketet'};
const choices={left:'Vänster',right:'Höger',center:'Centrerad',none:'Ingen',up:'Upp',down:'Ned',rectangle:'Rektangel',circle:'Cirkel'};
const derived=new Set(['articleId','updatedAt','buyerEditedAt','unitPrice','price','format','areaM2','lineTotal','pricingMode','decorStyle','areaRate','otBoardEdited','elevatorBoardEdited']);
const comparable=value=>value==null||value===''||value===false||Array.isArray(value)&&value.length===0?null:value;
const record=value=>Boolean(value&&typeof value==='object'&&!Array.isArray(value));
const positionFields=['page','x','y','unplaced'];
const percentage=new Intl.NumberFormat('sv-SE',{style:'percent',maximumFractionDigits:2});
function drawingPosition(sign) {
  if(sign.unplaced||!sign.page||![sign.x,sign.y].every(Number.isFinite))return 'Utan placering';
  return `Sida ${sign.page} · ${percentage.format(sign.x)} från vänster · ${percentage.format(sign.y)} uppifrån`;
}

function display(value,key) {
  if(value==null||value==='')return '–';
  if(typeof value==='boolean')return value?'Ja':'Nej';
  if(key.endsWith('Mm')&&Number.isFinite(Number(value)))return Number(value).toLocaleString('sv-SE')+' mm';
  return String(Object.hasOwn(choices,value)&&/arrow|align|shape/i.test(key)?choices[value]:value).slice(0,2000);
}

function buyerSignChanges(before,after) {
  const changes=[];
  const categories=new Set();
  function compare(oldValue,newValue,path=[]) {
    if(isDeepStrictEqual(comparable(oldValue),comparable(newValue)))return;
    const key=path.at(-1)||'';
    if(derived.has(key)||path.length===1&&positionFields.includes(key))return;
    if(/symbol|hanging(?:target|use)/i.test(key)){
      categories.add(/target/i.test(key)?'Målpunkter':'Symboler');
      return;
    }
    if(key==='artworkPlacement'){categories.add('Motivets placering');return;}
    if(Array.isArray(oldValue)||Array.isArray(newValue)){
      const old=Array.isArray(oldValue)?oldValue:[],next=Array.isArray(newValue)?newValue:[];
      for(let index=0;index<Math.max(old.length,next.length);index++)compare(old[index],next[index],[...path,String(index)]);
      return;
    }
    if(record(oldValue)||record(newValue)){
      const old=record(oldValue)?oldValue:{},next=record(newValue)?newValue:{};
      for(const field of new Set([...Object.keys(old),...Object.keys(next)]))compare(old[field],next[field],[...path,field]);
      return;
    }
    if(!Object.hasOwn(labels,key)){categories.add('Övriga produktinställningar');return;}
    const prefix=path.slice(0,-1).flatMap(part=>Object.hasOwn(contexts,part)?[contexts[part]]:/^\d+$/.test(part)?[String(Number(part)+1)]:[]).join(' ');
    const label=prefix?`${prefix} · ${labels[key]}`:labels[key];
    const change={label,before:display(oldValue,key),after:display(newValue,key)};
    if(change.before!==change.after&&!changes.some(item=>isDeepStrictEqual(item,change)))changes.push(change);
  }
  compare(before,after);
  if(positionFields.some(key=>before[key]!==after[key])){
    const oldPosition=drawingPosition(before),newPosition=drawingPosition(after);
    if(oldPosition!==newPosition)changes.push({label:'Placering på ritningen',before:oldPosition,after:newPosition});
  }
  return [...changes,...Array.from(categories,label=>({label}))];
}

function withoutBuyerSignHistory(project) {
  const {buyerSignHistory,...visible}=project;
  return visible;
}

module.exports={buyerSignChanges,withoutBuyerSignHistory};
