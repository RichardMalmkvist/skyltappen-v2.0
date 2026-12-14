// Capture the existing proof pages, including their fitted product previews.
// All images are embedded before rendering, so archived PDFs have no live URLs.
const HANGING_STRIPE='[data-hanging-edge],[data-hanging-center-stripe]';
// PDFKit's built-in Helvetica uses Windows-1252. Keep the image for a card
// containing other characters so the export never loses those characters.
const PDF_TEXT=/^[\x20-\x7E\xA0-\xFF€‚ƒ„…†‡ˆ‰Š‹ŒŽ‘’“”•–—˜™š›œžŸ]+$/u;

function readProductText(info,bounds,context){
 const walker=document.createTreeWalker(info,NodeFilter.SHOW_TEXT);
 const range=document.createRange(),lines=[];
 for(let node=walker.nextNode();node;node=walker.nextNode()){
  const style=getComputedStyle(node.parentElement);
  const fontSize=parseFloat(style.fontSize),bold=Number(style.fontWeight)>=600;
  context.font=`${style.fontWeight} ${style.fontSize} ${style.fontFamily}`;
  const metrics=context.measureText('Mg');
  let line=null,offset=0;
  for(const character of node.data){
   range.setStart(node,offset);
   offset+=character.length;
   range.setEnd(node,offset);
   const box=range.getBoundingClientRect();
   if(!box.width)continue;
   if(!line||Math.abs(line.top-box.top)>.1){
    const baseline=box.top+(box.height+metrics.fontBoundingBoxAscent-metrics.fontBoundingBoxDescent)/2;
    line={text:'',top:box.top,x:(box.left-bounds.left)/bounds.width,y:(baseline-bounds.top)/bounds.height,size:fontSize/bounds.height,bold};
    lines.push(line);
   }
   line.text+=/^[\t\r\n\f]$/.test(character)?' ':character;
   line.w=(box.right-bounds.left)/bounds.width-line.x;
  }
 }
 const visible=lines.filter(line=>line.text.trim());
 if(visible.some(({text,x,y,w,size})=>!PDF_TEXT.test(text)||
  ![x,y,w,size].every(Number.isFinite)||x<0||y<=0||y>=1||w<=0||x+w>1))return null;
 return visible.map(({top,...line})=>line);
}

// The proof's fitted HTML can put the two edges at different fractions of
// a pixel. Paint the stripes at one shared pixel width before taking crops.
function drawHangingStripes(page,bounds,canvas,context){
 const scaleX=canvas.width/bounds.width,scaleY=canvas.height/bounds.height;
 for(const face of page.querySelectorAll('[data-hanging-face]')){
  const stripes=[...face.children].filter(node=>node.matches(HANGING_STRIPE));
  if(!stripes.length)continue;
  const box=face.getBoundingClientRect();
  const left=Math.round((box.left-bounds.left)*scaleX),right=Math.round((box.right-bounds.left)*scaleX);
  const top=Math.round((box.top-bounds.top)*scaleY),bottom=Math.round((box.bottom-bounds.top)*scaleY);
  if(face.hasAttribute('data-hanging-outline')&&face.offsetHeight){
   const outline=parseFloat(getComputedStyle(face).getPropertyValue('--jsf-hanging-outline'))||1;
   const thickness=Math.max(1,Math.round(outline*box.height/face.offsetHeight*scaleY));
   context.fillStyle='#111';
   context.fillRect(left,top,right-left,thickness);
   context.fillRect(left,bottom-thickness,right-left,thickness);
  }
  const edge=stripes.find(node=>node.hasAttribute('data-hanging-edge'));
  const width=Math.max(1,Math.round((edge||stripes[0]).getBoundingClientRect().width*scaleX));
  for(const stripe of stripes){
   const center=stripe.hasAttribute('data-hanging-center-stripe');
   const stripeBox=stripe.getBoundingClientRect();
   const x=center?Math.round(((stripeBox.left+stripeBox.width/2)-bounds.left)*scaleX-width/2):stripe.dataset.hangingEdge==='right'?right-width:left;
   context.fillStyle=getComputedStyle(stripe).backgroundColor;
   context.fillRect(x,top,width,bottom-top);
  }
 }
}

export async function captureProjectProof(root,headers={},onProgress=()=>{}) {
 if(document.fonts?.ready)await document.fonts.ready;
 const pages=[...root.querySelectorAll('.proof-page')],result=[],artwork=[],vectorArt=[],descriptionText=[],cache=new Map();let total=0;
 if(!pages.length)throw new Error('Korrekturet saknar sidor.');
 const inline=async url=>{
  if(String(url).startsWith('data:'))return url;
  const parsed=new URL(url,window.location.href);if(parsed.origin!==window.location.origin&&parsed.protocol!=='blob:')throw new Error('En korrekturbild ligger utanför webbplatsen. Ladda upp den igen.');
  if(!cache.has(url))cache.set(url,(async()=>{const response=await fetch(url,{headers});if(!response.ok)throw new Error('En bild kunde inte sparas i korrekturet.');const blob=await response.blob();return new Promise((resolve,reject)=>{const reader=new FileReader();reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(new Error('Kunde inte läsa korrekturbilden.'));reader.readAsDataURL(blob);});})());
  return cache.get(url);
 };
 const localReferences=value=>value.replace(/url\(["']?([^"')]+)["']?\)/g,(match,url)=>{try{const parsed=new URL(url,window.location.href);return parsed.origin===window.location.origin&&parsed.pathname===window.location.pathname&&parsed.hash?`url(${parsed.hash})`:match;}catch{return match;}});
 async function copy(node){
  if(node.nodeType===Node.TEXT_NODE)return node.cloneNode();
  if(node.nodeType!==Node.ELEMENT_NODE)return document.createTextNode('');
  if(node.matches('script,button,[data-proof-no-export]'))return document.createTextNode('');
  if(node.matches(HANGING_STRIPE)&&node.parentElement?.hasAttribute('data-hanging-face'))return document.createTextNode('');
  if(node.tagName==='CANVAS'){const image=document.createElement('img');image.src=node.toDataURL('image/png');image.style.cssText=node.style.cssText;return image;}
  const clone=node.cloneNode(false),style=getComputedStyle(node);
  for(const property of style)clone.style.setProperty(property,localReferences(style.getPropertyValue(property)));
  if(node.hasAttribute('data-hanging-outline'))clone.style.boxShadow='none';
  if(node.tagName==='IMG')clone.setAttribute('src',await inline(node.currentSrc||node.src));
  if(node.localName==='image'){
   const source=node.getAttribute('href')||node.getAttribute('xlink:href');
   if(source){const value=await inline(source);clone.setAttribute('href',value);clone.setAttributeNS('http://www.w3.org/1999/xlink','xlink:href',value);}
  }
  if(style.backgroundImage&&style.backgroundImage!=='none'){
   let background=style.backgroundImage;
   for(const match of [...background.matchAll(/url\(["']?([^"')]+)["']?\)/g)])background=background.replace(match[0],`url("${await inline(match[1])}")`);
   clone.style.backgroundImage=background;
  }
  for(const child of node.childNodes)clone.appendChild(await copy(child));
  for(const pseudo of ['::before','::after']){
   const computed=getComputedStyle(node,pseudo);
   if(computed.content&& !['none','normal'].includes(computed.content)){
    const element=document.createElement('span');for(const property of computed)element.style.setProperty(property,computed.getPropertyValue(property));element.textContent=computed.content.replace(/^["']|["']$/g,'');clone.appendChild(element);
   }
  }
  return clone;
 }
 for(const [index,page] of pages.entries()){
  onProgress(`Sparar korrektursida ${index+1} av ${pages.length}…`);
  await Promise.all([...page.querySelectorAll('img')].map(image=>image.decode?image.decode():Promise.resolve()));
  const bounds=page.getBoundingClientRect();
  for(const card of page.querySelectorAll('.proof-product'))if(card.querySelector('.proof-product-info').getBoundingClientRect().height>card.getBoundingClientRect().height+1)throw new Error('Beskrivningstexten får inte plats. Korta anteckningarna och skapa en ny version.');
  const clone=await copy(page);Object.assign(clone.style,{margin:'0',boxShadow:'none',width:bounds.width+'px',height:bounds.height+'px'});
  const scale=3,canvas=document.createElement('canvas');canvas.width=Math.round(bounds.width*scale);canvas.height=Math.round(bounds.height*scale);
  const context=canvas.getContext('2d');
  const copiedDescriptions=clone.querySelectorAll('.proof-product-info');
  const lines=[];
  for(const [i,info] of [...page.querySelectorAll('.proof-product-info')].entries()){
   const text=readProductText(info,bounds,context);
   if(!text?.length)continue;
   copiedDescriptions[i].style.opacity='0';
   lines.push(...text);
  }
  descriptionText.push(lines);
  async function renderPage(){
   const html=new XMLSerializer().serializeToString(clone);
   // Rasterize the SVG at the export resolution instead of enlarging a screen-size image.
   const source=`<svg xmlns="http://www.w3.org/2000/svg" width="${canvas.width}" height="${canvas.height}" viewBox="0 0 ${bounds.width} ${bounds.height}" preserveAspectRatio="none"><foreignObject width="${bounds.width}" height="${bounds.height}">${html}</foreignObject></svg>`;
   const image=new Image();image.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(source);await image.decode();
   context.fillStyle='#fff';context.fillRect(0,0,canvas.width,canvas.height);context.drawImage(image,0,0,canvas.width,canvas.height);
   drawHangingStripes(page,bounds,canvas,context);
  }
  await renderPage();
  const cloneCards=clone.querySelectorAll('[data-proof-artwork]');
  const placement=node=>{
   const box=node.getBoundingClientRect();
   const x=(box.left-bounds.left)/bounds.width,y=(box.top-bounds.top)/bounds.height,w=box.width/bounds.width,h=box.height/bounds.height;
   return x>=0&&y>=0&&w>0&&h>0&&x+w<=1&&y+h<=1?{x,y,w,h}:null;
  };
  let hasVector=false;
  for(const [cardIndex,element] of [...page.querySelectorAll('[data-proof-artwork]')].entries()){
   const rect=element.getBoundingClientRect(),crop=document.createElement('canvas');crop.width=Math.max(1,Math.round(rect.width*scale));crop.height=Math.max(1,Math.round(rect.height*scale));
   crop.getContext('2d').drawImage(canvas,Math.round((rect.left-bounds.left)*scale),Math.round((rect.top-bounds.top)*scale),crop.width,crop.height,0,0,crop.width,crop.height);
   const data=crop.toDataURL('image/png'),signKeys=JSON.parse(element.dataset.proofArtwork);total+=data.length;artwork.push({signKey:signKeys[0],signKeys,image:data});
   const images=element.querySelectorAll('[data-sign-artwork="image/svg+xml"]');
   const image=images.length===1?images[0]:null;
   const id=/^\/api\/sign-artworks\/([a-f0-9-]{36})\/preview$/.exec(image?.getAttribute('href'))?.[1];
   if(!id||element.dataset.proofVectorId!==id||image.hasAttribute('clip-path'))continue;
   const position=placement(image);
   if(!position)continue;
   const cloneImage=cloneCards[cardIndex].querySelector('[data-sign-artwork="image/svg+xml"]');
   cloneImage.style.visibility='hidden';
   const surfaceSelector=':scope > rect[data-dibond-surface],:scope > rect[data-ot-surface]';
   const surface=image.parentNode.querySelector(surfaceSelector);
   const outline=surface&&placement(surface);
   if(outline){
    const viewWidth=surface.width.baseVal.value;
    outline.radius=viewWidth?Math.max(0,Math.min(.5,surface.rx.baseVal.value/viewWidth)):0;
    cloneImage.parentNode.querySelector(surfaceSelector).style.stroke='none';
   }
   vectorArt.push({signKey:signKeys[0],id,page:index,...position,...(outline?{outline}:{})});hasVector=true;
  }
  // The frozen thumbnails retain all artwork. The PDF background has space for the native SVG curves.
  if(hasVector)await renderPage();
  const png=canvas.toDataURL('image/png');total+=png.length;result.push(png);
  if(total>29*1024*1024)throw new Error('Korrekturet är för stort. Välj färre skyltar per korrektur.');
 }
 return {pages:result,artwork,vectorArt,descriptionText};
}
