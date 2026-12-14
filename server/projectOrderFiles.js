const {createArticleProductionStore}=require('./articleProduction');
const {createProjectSignFileStore}=require('./projectSignFiles');
const {createSignArtworkStore}=require('./signArtwork');
const {projectSigns}=require('./projectSigns');
const {getProjectProductionArtwork,getSignArtwork}=require('../src/data/signArtwork');

function withProjectProductionArtwork(order,project){
 if(order.source!=='project'||!project||String(order.projectId)!==String(project.id))return order;
 const signs=projectSigns(project);
 let changed=false;
 const cart=(order.cart||[]).map(item=>{
  if(item.projectOriginal||getProjectProductionArtwork(item)||!item.articleId)return item;
  const ids=item.projectMarkerIds?.length?item.projectMarkerIds:[item.projectMarkerId];
  const visualId=getSignArtwork(item)?.id;
  const artwork=ids.map(id=>{
   if(!id)return null;
   const matches=signs.filter(sign=>sign.id===id);
   if(matches.length!==1)return null;
   const sign=matches[0];
   if(String(sign.articleId)!==String(item.articleId)||getSignArtwork(sign)?.id!==visualId)return null;
   return getProjectProductionArtwork(sign);
  });
  const original=artwork[0];
  if(!original?.id||artwork.some(file=>file?.id!==original.id))return item;
  changed=true;
  return {...item,configuration:{...item.configuration,projectProductionArtwork:original}};
 });
 return changed?{...order,cart}:order;
}

function createProjectOrderAssetReader(options={}){
 const vectors=createArticleProductionStore(options),files=createProjectSignFileStore(options),artworks=createSignArtworkStore(options);
 return async function read(item,purpose='proof'){
  const separate=getProjectProductionArtwork(item);
  if(purpose==='production'&&separate){
   await artworks.validate({projectProductionArtwork:separate});
   const asset=await artworks.original(separate.id);
   return {...asset,bytes:asset.bytes||Buffer.from(asset.svg)};
  }
  const proof=purpose==='proof';const meta=proof?(item.proofFile||(item.productionFile?.mime!=='application/pdf'?item.productionFile:null)):item.productionFile;
  if(!meta?.id)throw Object.assign(new Error(proof?'Skylten saknar separat korrekturbild.':'Produktionsfilen saknas.'),{status:404});
  if(meta.storage==='project')return files.read(meta.id);
  const asset=await vectors.read(meta.id);return {...asset,bytes:Buffer.from(asset.svg)};
 };
}
async function validateProjectOrderAssets(cart,read){
 for(const item of cart.filter(item=>item.projectOriginal)){
  try{await read(item,'production');if(item.proofFile)await read(item,'proof');}
  catch{throw Object.assign(new Error('Originalfilen eller korrekturbilden för '+(item.position||item.badgeName)+' kunde inte läsas. Kontrollera filerna i projektet.'),{status:400});}
 }
}
function installProjectOrderFiles(app,{readOrders,staffAccess,buyerOwnOrder,...storage}){
 const read=createProjectOrderAssetReader(storage);
 app.get('/api/orders/:id/project-original/:index/:purpose',async(req,res)=>{
  try{
   const staff=await staffAccess(req);
   if(!staff&&req.params.purpose!=='proof')return res.status(403).json({message:'Åtkomst nekad.'});
   const order=staff?(await readOrders()).find(order=>String(order.id)===String(req.params.id)):await buyerOwnOrder?.(req);
   if(!staff&&!order)return res.status(403).json({message:'Åtkomst nekad.'});
   if(!order)return res.status(404).json({message:'Ordern hittades inte.'});
   const index=Number(req.params.index),purpose=req.params.purpose;if(!Number.isInteger(index)||index<0||!['proof','production'].includes(purpose))return res.status(400).json({message:'Ogiltig artikelrad eller filtyp.'});
   const item=order.cart?.[index];if(!item?.projectOriginal&&(purpose!=='production'||!getProjectProductionArtwork(item)))return res.status(404).json({message:'Artikelraden saknar eget original.'});
   if(!staff&&!item.proofFile)return res.status(404).json({message:'Skylten saknar separat korrekturbild.'});
   const asset=await read(item,purpose);
   res.set({'Content-Type':asset.mime,'Content-Disposition':`attachment; filename="skyltoriginal"; filename*=UTF-8''${encodeURIComponent(asset.name)}`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; sandbox"}).send(asset.bytes);
  }catch(error){res.status(error.status||404).json({message:error.status?error.message:'Originalfilen kunde inte hämtas.'});}
 });
 return read;
}
module.exports={createProjectOrderAssetReader,validateProjectOrderAssets,installProjectOrderFiles,withProjectProductionArtwork};
