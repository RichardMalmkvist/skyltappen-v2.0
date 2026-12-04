const crypto=require('crypto');
const {buildProjectOrderCart}=require('./projectOrderItems');
const {validateProjectOrderAssets}=require('./projectOrderFiles');
const {compareVersion}=require('./projectProofSnapshot');
const {logServerError}=require('./serverLog');

function approvedOrderProof(order,proofs){
 if(order.source!=='project'||!order.projectId)return null;
 if(order.approvedProof)return order.approvedProof;
 const createdAt=Date.parse(order.createdAt);
 const latest=proofs.filter(proof=>String(proof.projectId)===String(order.projectId)&&proof.status==='approved'&&Date.parse(proof.approvedAt)<=createdAt)
  .sort((a,b)=>Date.parse(b.approvedAt)-Date.parse(a.approvedAt)||compareVersion(b.version,a.version))[0];
 return latest?.pdf?{id:latest.id,version:latest.version}:null;
}

function projectOrderProof(order,proofs){
 if(order.source!=='project'||!order.projectId)return null;
 const approved=approvedOrderProof(order,proofs);
 if(approved)return approved;
 const placedAt=Date.parse(order.createdAt);
 const markerIds=(order.cart||[]).flatMap(item=>item.projectMarkerIds?.length?item.projectMarkerIds:[item.projectMarkerId])
  .filter(Boolean).map(id=>String(id).split('::')[0]);
 const archivedAt=proof=>Date.parse(proof.pdf.savedAt||proof.createdAt);
 const latest=proofs.filter(proof=>{
  if(String(proof.projectId)!==String(order.projectId)||!proof.pdf||!['draft','pending'].includes(proof.status)||!(archivedAt(proof)<=placedAt))return false;
  if(!markerIds.length||!Array.isArray(proof.selectedSignKeys))return true;
  const proofMarkers=new Set(proof.selectedSignKeys.map(key=>key.split(':').at(-1)));
  return markerIds.every(id=>proofMarkers.has(id));
 }).sort((a,b)=>archivedAt(b)-archivedAt(a)||compareVersion(b.version,a.version))[0];
 return latest?{id:latest.id,version:latest.version,approval:'internal'}:null;
}

function installProjectOrders(app,services){
 const {readProjects,writeProjects,readOrdersForUpdate,writeOrders,readCatalog,staffAccess,adminAccess,accountSession,readUsers,purchaserAccountId,prepareOrderParts,addOrderStatusNotification,reserveProjectOrderNumber,getNextSubmissionNumber,getProjectDocumentDetails,getProjectOrderer,clearMissingProjectOrderLinks,readAsset,readProofs}=services;
 let queue=Promise.resolve();const locked=action=>{const next=queue.then(action,action);queue=next.catch(()=>{});return next;};
 const fail=(status,message)=>{throw Object.assign(new Error(message),{status});};
 const handle=fn=>async(req,res)=>{try{await fn(req,res);}catch(error){if(!error.status)logServerError('Projektorder:',error);res.status(error.status||500).json({success:false,message:error.status?error.message:'Kunde inte skapa order eller offert från projektet.'});}};
 app.get('/api/projects/:id/quote',handle(async(req,res)=>{
  if(!await staffAccess(req))return res.status(401).json({success:false,message:'Obehörig'});
  const project=(await readProjects()).find(p=>String(p.id)===String(req.params.id));if(!project)fail(404,'Projektet hittades inte.');
  const cart=buildProjectOrderCart(project,await readCatalog(),{requireProduction:false}),details=getProjectDocumentDetails(project);
  const quote={orderNumber:'OFF-'+(project.number||project.id),createdAt:new Date().toISOString(),source:'project-quote',projectId:project.id,cart,orderTotal:Math.round(cart.reduce((sum,item)=>sum+item.lineTotal,0)*100)/100,currency:'SEK',orderer:getProjectOrderer(project),delivery:{company:project.customer||''},orderDetails:details,...details};
  res.json({success:true,quote});
 }));
 app.post('/api/projects/:id/create-order',handle(async(req,res)=>{
  if(!await adminAccess(req))return res.status(401).json({success:false,message:'Obehörig'});
  await locked(async()=>{
   const projects=await readProjects(),project=projects.find(p=>String(p.id)===String(req.params.id));if(!project)fail(404,'Projektet hittades inte.');
   const snapshot=await readOrdersForUpdate(),{orders}=snapshot;
   const existing=orders.find(order=>(project.orderId&&String(order.id)===String(project.orderId))||(order.source==='project'&&String(order.projectId)===String(project.id)));
   const proofs=req.body?.proofId?await readProofs():null;
   let selectedProof;
   if(proofs){
    const proof=proofs.find(proof=>proof.id===req.body.proofId&&proof.projectId===project.id);
    if(!proof?.pdf||!['draft','pending','approved'].includes(proof.status))fail(400,'Välj en korrekturversion med sparad PDF.');
    if(!existing&&proof.status!=='approved'&&(proof.sourceUpdatedAt||null)!==(project.updatedAt||null))fail(409,'Projektet har ändrats. Skapa en ny korrekturversion innan du skapar ordern.');
    selectedProof={id:proof.id,version:proof.version,...(proof.status==='approved'?{}:{approval:'internal'})};
   }
   if(existing){
    if(selectedProof){
     const previous=approvedOrderProof(existing,proofs);
     if(previous&&previous.id!==selectedProof.id)fail(409,'Ordern har redan ett annat korrektur kopplat.');
     if(!previous){
      orders.filter(order=>order.id===existing.id||existing.relatedOrderIds?.includes(order.id))
       .forEach(order=>{order.approvedProof=selectedProof;});
      await writeOrders(snapshot);
     }
    }
    if(project.orderId!==existing.id){
     Object.assign(project,{orderId:existing.id,orderNumber:existing.orderNumber,status:'Avslutat',updatedAt:new Date().toISOString()});
     await writeProjects(projects);
    }
    if(selectedProof)return res.json({success:true,order:existing});
    fail(409,'Projektet har redan en order. Öppna den under Ordrar.');
   }
   clearMissingProjectOrderLinks([project],orders);
   const cart=buildProjectOrderCart(project,await readCatalog());await validateProjectOrderAssets(cart,readAsset);
   const now=new Date().toISOString(),details=getProjectDocumentDetails(project),session=await accountSession(req);
   const order={id:crypto.randomUUID(),orderNumber:await reserveProjectOrderNumber(project),submissionNumber:getNextSubmissionNumber(orders),accountUserId:session?.id||null,source:'project',projectId:project.id,createdAt:now,approvedAt:now,status:'godkänd',cart,orderTotal:Math.round(cart.reduce((sum,item)=>sum+item.lineTotal,0)*100)/100,currency:'SEK',orderer:getProjectOrderer(project),delivery:{company:project.customer||''},orderDetails:details,...details};
   order.approvedProof=selectedProof||projectOrderProof(order,await readProofs());
   order.createdByAccountId=session?.id||null;order.accountUserId=purchaserAccountId(order,await readUsers());
   const parts=await prepareOrderParts(order,orders);parts.forEach(part=>addOrderStatusNotification({status:null},part));orders.unshift(...parts);await writeOrders(snapshot);
   Object.assign(project,{orderId:parts[0].id,orderNumber:parts[0].orderNumber,status:'Avslutat',updatedAt:now});
   await writeProjects(projects);
   res.status(201).json({success:true,order:parts[0],orders:parts});
  });
 }));
}
module.exports={installProjectOrders,approvedOrderProof,projectOrderProof};
