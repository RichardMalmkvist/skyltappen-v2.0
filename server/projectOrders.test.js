const test=require('node:test'),assert=require('node:assert/strict'),express=require('express'),fs=require('fs/promises'),os=require('os'),path=require('path');
const PDFDocument=require('pdfkit');
const {PDFDocument:ParsedPdf,PDFName,PDFDict,PDFArray}=require('pdf-lib');
const {installProjectOrders,approvedOrderProof,projectOrderProof}=require('./projectOrders');
const {installProjectProofApprovals}=require('./projectProofApprovals');
const {buildProjectOrderCart}=require('./projectOrderItems');
const {attachOTBoards}=require('./otBoards');
const {installProjectOrderFiles,validateProjectOrderAssets,withProjectProductionArtwork}=require('./projectOrderFiles');
const {createSignArtworkStore}=require('./signArtwork');
const {createArticleProductionStore,snapshotProductionFiles}=require('./articleProduction');
const {createProjectSignFileStore}=require('./projectSignFiles');
const {exportOrder}=require('./hangingSignPlotter');
const clone=value=>JSON.parse(JSON.stringify(value));
const svg='<svg xmlns="http://www.w3.org/2000/svg" width="100mm" height="60mm" viewBox="0 0 100 60"><path d="M10 10H90V50H10Z" fill="#111111"/><rect x="1" y="1" width="98" height="58" fill="none" stroke="#ff00ff"/></svg>';
async function pdfBytes(){const doc=new PDFDocument({size:[300,200],margin:0});const chunks=[];const result=new Promise(resolve=>{doc.on('data',data=>chunks.push(data));doc.on('end',()=>resolve(Buffer.concat(chunks)));});doc.addSpotColor('CutContour',0,100,0,0);doc.rect(10,10,280,180).strokeColor('CutContour').stroke();doc.end();return result;}
async function fixture(run){
 const directory=await fs.mkdtemp(path.join(os.tmpdir(),'jsf-project-orders-'));
 const vectors=createArticleProductionStore({directory}),files=createProjectSignFileStore({directory});
 const original=await vectors.save({name:'skylt.svg',dataUrl:'data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64'),cutColor:'#ff00ff'});
 const proof=await files.save({name:'korrektur.svg',dataUrl:'data:image/svg+xml;base64,'+Buffer.from(svg).toString('base64')});
 const bytes=await pdfBytes(),pdf=await files.save({name:'corel.pdf',dataUrl:'data:application/pdf;base64,'+bytes.toString('base64')},true);
 const catalog={articles:[{id:'a',articleNumber:'0704',name:'Katalogskylt',unitPrice:100,productType:'standard',productionFile:original}]};
 const proofs=[];
 let projects=[{id:'p',number:'PRJ-1',reservedOrderNumber:'0026200-00',customer:'Testkund',status:'Pågående',signs:[
 {id:'own',kind:'catalog',articleId:'a',position:'S002',quantity:2,configuration:{customText:'Egen text',widthMm:300},unplaced:true},
 {id:'svg',kind:'svg',position:'S003',name:'Egen SVG',description:'Vinyl',widthMm:100,heightMm:60,quantity:2,price:125,material:'Vinyl',productionFile:original,proofFile:proof,notes:'Dörr 3',unplaced:true},
 {id:'pdf',kind:'svg',position:'S004',name:'Corel PDF',widthMm:100,heightMm:60,quantity:2,price:225,productionFile:pdf,proofFile:proof,unplaced:true}],drawings:[{id:'d',name:'Plan 1',markers:[{id:'placed',articleId:'a',position:'S001',quantity:1,text:'Entré',configuration:{customText:'Entré'},x:.2,y:.3,page:1}]}]}],orders=[],notifications=0;
 const app=express();app.use(express.json());
 const readOrders=async()=>clone(orders),staffAccess=async req=>['admin','personal'].includes(req.headers.role);
 const artworkStore=createSignArtworkStore({directory});
 const readAsset=installProjectOrderFiles(app,{readOrders:async()=>orders.map(order=>withProjectProductionArtwork(order,projects[0])),staffAccess,directory});
 installProjectProofApprovals(app,{
  store:{readState:async()=>({proofs}),readDocument:async()=>({archivedPdf:{data:bytes.toString('base64')}})},
  accountSession:async req=>({id:req.headers.role}),
  readUsers:async()=>['admin','personal','bestallare'].map(role=>({id:role,role,status:'approved'})),
 });
 installProjectOrders(app,{readProjects:async()=>clone(projects),writeProjects:async value=>{projects=clone(value);},readOrdersForUpdate:async()=>({orders:await readOrders()}),writeOrders:async snapshot=>{orders=clone(snapshot.orders);},readCatalog:async()=>catalog,staffAccess,adminAccess:async req=>req.headers.role==='admin',accountSession:async()=>({id:'admin'}),readUsers:async()=>[],purchaserAccountId:()=>null,prepareOrderParts:async order=>[order],addOrderStatusNotification:()=>{notifications++;},reserveProjectOrderNumber:async project=>project.reservedOrderNumber,getNextSubmissionNumber:()=>42,getProjectDocumentDetails:()=>({customerReference:'REF'}),getProjectOrderer:project=>({customer:project.customer}),clearMissingProjectOrderLinks:()=>{},readAsset,readProofs:async()=>proofs});
 const server=app.listen(0,'127.0.0.1');await new Promise(resolve=>server.once('listening',resolve));const base='http://127.0.0.1:'+server.address().port;
 const api=async(method,route,role='admin',body)=>{const response=await fetch(base+route,{method,headers:{role,...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});return {status:response.status,type:response.headers.get('Content-Type'),data:response.headers.get('Content-Type')?.includes('application/json')?await response.json():Buffer.from(await response.arrayBuffer())};};
 try{await run({api,catalog,readAsset,artworkStore,vectors,files,bytes,proofs,get projects(){return projects;},get orders(){return orders;},setProjects:value=>{projects=value;},notifications:()=>notifications});}
 finally{await new Promise(resolve=>server.close(resolve));assert.ok(path.resolve(directory).startsWith(path.join(os.tmpdir(),'jsf-project-orders-')));await fs.rm(directory,{recursive:true,force:true});}
}
test('an older project order can open a later uploaded production PDF for its original skylt',()=>fixture(async f=>{
 const {data:{order}}=await f.api('POST','/api/projects/p/create-order');
 const index=order.cart.findIndex(item=>item.projectMarkerId==='own');
 const route=`/api/orders/${order.id}/project-original/${index}/production`;
 assert.equal((await f.api('GET',route,'personal')).status,404);
 const production=await f.artworkStore.save({name:'Cut.pdf',dataUrl:'data:application/pdf;base64,'+f.bytes.toString('base64'),productionOnly:true});
 f.projects[0].signs.find(sign=>sign.id==='own').configuration.projectProductionArtwork=production;
 const result=await f.api('GET',route,'personal');
 assert.equal(result.type,'application/pdf');
 assert.deepEqual(result.data,f.bytes);
 assert.equal((await f.api('GET',route,'bestallare')).status,403);
 assert.equal(f.orders[0].cart[index].configuration.projectProductionArtwork,undefined);
 const combined={...order.cart[index],projectMarkerIds:['own','placed']};
 const grouped={...order,cart:[combined]};
 assert.equal(withProjectProductionArtwork(grouped,f.projects[0]),grouped);
}));
test('order freezes the latest approved archived PDF and staff can open the exact saved bytes',()=>fixture(async f=>{
 const proof={projectId:'p',status:'approved',approvedAt:'2025-01-01T00:00:00Z',pdf:{},recipientAccountId:'customer'};
 f.proofs.push(
  {...proof,id:'old',version:'1.0'},
  {...proof,id:'approved',version:'1.1',approvedAt:'2025-02-01T00:00:00Z',current:false},
  {...proof,id:'pending',version:'1.2',status:'pending',current:true},
  {...proof,id:'other',version:'2.0',projectId:'other'},
 );
 const {data:{order}}=await f.api('POST','/api/projects/p/create-order');
 assert.deepEqual(order.approvedProof,{id:'approved',version:'1.1'});
 assert.deepEqual(f.orders[0].approvedProof,order.approvedProof);
 f.proofs.push({...proof,id:'later',version:'2.0',approvedAt:'9999-01-01T00:00:00Z'});
 const {approvedProof,...legacyOrder}=order;
 assert.deepEqual(approvedOrderProof(legacyOrder,f.proofs),approvedProof);
 assert.deepEqual(approvedOrderProof(order,[{...proof,id:'newest',version:'2.0',approvedAt:order.createdAt}]),approvedProof);
 const route='/api/project-proofs/'+approvedProof.id+'/pdf';
 const result=await f.api('GET',route,'personal');
 assert.equal(result.type,'application/pdf');
 assert.deepEqual(result.data,f.bytes);
 assert.equal((await f.api('GET',route,'bestallare')).status,404);
}));
test('new and existing project orders link the latest matching archived PDF without manual approval',()=>fixture(async f=>{
 const draft={projectId:'p',status:'draft',selectedSignKeys:['own','svg','pdf','drawing:d:placed']};
 f.proofs.push(
  {...draft,id:'older',version:'1.1',pdf:{savedAt:'2025-01-01T00:00:00Z'}},
  {...draft,id:'archived',version:'1.2',pdf:{savedAt:'2025-02-01T00:00:00Z'}},
  {...draft,id:'unsaved',version:'1.3'},
  {...draft,id:'partial',version:'1.4',pdf:{savedAt:'2025-03-01T00:00:00Z'},selectedSignKeys:['own']},
  {...draft,id:'later',version:'1.5',pdf:{savedAt:'9999-01-01T00:00:00Z'}},
 );
 const {data:{order}}=await f.api('POST','/api/projects/p/create-order');
 const expected={id:'archived',version:'1.2',approval:'internal'};
 assert.deepEqual(f.orders[0].approvedProof,expected);
 assert.deepEqual(projectOrderProof({...order,approvedProof:null},f.proofs),expected);
 assert.deepEqual(projectOrderProof({...order,approvedProof:null,cart:[{projectMarkerIds:['own::lower']}]},f.proofs.slice(0,2)),expected);
 const pdf=await f.api('GET','/api/project-proofs/'+expected.id+'/pdf','personal');
 assert.equal(pdf.type,'application/pdf');
 assert.deepEqual(pdf.data,f.bytes);
}));
for(const existing of [false,true])test(`admin can attach a reviewed draft to ${existing?'an existing':'a new'} order without changing customer approval`,()=>fixture(async f=>{
 const route='/api/projects/p/create-order';
 const draft={id:'draft',projectId:'p',status:'draft',version:'1.1'};
 f.proofs.push(draft);
 const initial=existing?(await f.api('POST',route)).data.order:null;
 const body={proofId:draft.id};
 assert.equal((await f.api('POST',route,'admin',body)).status,400);
 draft.pdf={};
 assert.equal((await f.api('POST',route,'personal',body)).status,401);
 const result=await f.api('POST',route,'admin',body);
 assert.equal(result.status,existing?200:201);
 assert.equal(result.data.order.id,initial?.id||f.orders[0].id);
 assert.deepEqual(result.data.order.approvedProof,{id:'draft',version:'1.1',approval:'internal'});
 assert.equal(f.orders.length,1);
 assert.equal(f.notifications(),1);
 assert.equal(draft.status,'draft');
 assert.equal((await f.api('POST',route,'admin',body)).status,200);
 assert.equal((await f.api('GET','/api/project-proofs/draft/pdf','bestallare')).status,404);
 assert.deepEqual((await f.api('GET','/api/project-proofs/draft/pdf','personal')).data,f.bytes);
}));
test('one quote and order include drawing signs, standalone catalog, imported SVG and imported Corel PDF with correct totals',()=>fixture(async f=>{
 const quote=await f.api('GET','/api/projects/p/quote');assert.equal(quote.status,200);assert.equal(quote.data.quote.cart.length,4);assert.equal(quote.data.quote.orderTotal,1000);
 assert.equal(f.projects[0].status,'Pågående');
 const result=await f.api('POST','/api/projects/p/create-order');assert.equal(result.status,201);const order=result.data.order;assert.equal(order.orderNumber,'0026200-00');assert.equal(order.cart.length,4);assert.equal(order.orderTotal,1000);assert.equal(order.orderDetails.customerReference,'REF');assert.equal(f.projects[0].orderId,order.id);
 assert.equal(f.projects[0].status,'Avslutat');
 assert.deepEqual(order.cart.map(item=>item.position),['S001','S002','S003','S004']);assert.equal(order.cart[0].drawingName,'Plan 1');assert.equal(order.cart[1].configuration.customText,'Egen text');assert.equal(order.cart[1].quantity,2);assert.equal(order.cart[3].format,'100 × 60 mm');assert.equal(order.cart[3].productionFile.storage,'project');assert.equal(order.cart[2].productionFile.storage,'article');assert.ok(order.cart[3].proofFile.id);
 f.projects[0].signs[2].name='Changed later';assert.equal(f.orders[0].cart[3].badgeName,'Corel PDF');assert.equal(f.notifications(),1);
}));
test('a project quote recovers the selected OT board name, location and price from its saved ID',()=>fixture(async f=>{
 const board={widthMm:420,heightMm:603,rows:[{text:'Mottagning',target:'A'}]};
 f.catalog.articles.push({id:'ot',articleNumber:'0810',name:'Pappersutskrift till OT-tavla',unitPrice:0});
 attachOTBoards(f.catalog,{folders:[{id:'ryhov',name:'Ryhov'}],items:[
  {id:'entry10',type:'ot',articleNumber:'0810',folderId:'ryhov',name:'Entré 10',board,unitPrice:475},
  {id:'entry12',type:'ot',articleNumber:'0810',folderId:'ryhov',name:'Entré 12',board,unitPrice:600}
 ]});
 f.setProjects([{...f.projects[0],drawings:[],signs:[
  {id:'legacy',articleId:'ot',position:'S038',quantity:2,configuration:{otBoard:board,otBoardId:'entry10'}},
  {id:'override',articleId:'ot',position:'S039',quantity:1,price:550,configuration:{otBoard:board,otBoardId:'entry12',otBoardName:'Entré 12'}}
 ]}]);
 const {status,data}=await f.api('GET','/api/projects/p/quote');
 assert.equal(status,200);
 assert.deepEqual(data.quote.cart.map(({otBoardName,otBoardLocation,unitPrice,lineTotal})=>[otBoardName,otBoardLocation,unitPrice,lineTotal]),[
  ['Entré 10','Ryhov',475,950],['Entré 12','Ryhov',550,550]
 ]);
 assert.equal(data.quote.orderTotal,1500);
}));
test('standalone-only projects and imported-only projects can create orders; concurrent requests never duplicate',()=>fixture(async f=>{
 f.setProjects([{...f.projects[0],drawings:[],signs:[f.projects[0].signs[2]]}]);
 const results=await Promise.all([f.api('POST','/api/projects/p/create-order'),f.api('POST','/api/projects/p/create-order')]);assert.deepEqual(results.map(x=>x.status).sort(),[201,409]);assert.equal(f.orders.length,1);assert.equal(f.orders[0].cart.length,1);assert.equal(f.orders[0].orderTotal,450);
}));
test('unknown catalog article, empty project or missing original stops order creation with clear validation',()=>fixture(async f=>{
 const base=clone(f.projects[0]);f.setProjects([{...base,drawings:[],signs:[{id:'x',kind:'catalog',articleId:'missing',position:'S001'}]}]);assert.equal((await f.api('POST','/api/projects/p/create-order')).status,400);
 f.setProjects([{...base,drawings:[],signs:[]}]);assert.equal((await f.api('POST','/api/projects/p/create-order')).status,400);
 f.setProjects([{...base,drawings:[],signs:[{...base.signs[2],productionFile:{id:'11111111-1111-1111-1111-111111111111',mime:'application/pdf'}}]}]);const missing=await f.api('POST','/api/projects/p/create-order');assert.equal(missing.status,400);assert.match(missing.data.message,/fil/);assert.equal(f.orders.length,0);assert.equal(f.projects[0].orderId,undefined);
 assert.equal(f.projects[0].status,'Pågående');
}));
test('only admin creates orders and original access requires staff and a saved order item',()=>fixture(async f=>{
 for(const role of ['personal','bestallare','none'])assert.equal((await f.api('POST','/api/projects/p/create-order',role)).status,401);
 assert.equal((await f.api('GET','/api/projects/p/quote','personal')).status,200);assert.equal((await f.api('GET','/api/projects/p/quote','none')).status,401);
 const order=(await f.api('POST','/api/projects/p/create-order')).data.order;const route='/api/orders/'+order.id+'/project-original/3';
 assert.equal((await f.api('GET',route+'/proof','none')).status,403);assert.equal((await f.api('GET',route+'/proof','personal')).status,200);
 const original=await f.api('GET',route+'/production');assert.deepEqual(original.data,f.bytes);assert.equal((await f.api('GET',route.replace('/3','/0')+'/production')).status,404);assert.equal((await f.api('GET',route.replace(order.id,'missing')+'/production')).status,404);
 // The order keeps its files after the source project has gone.
 f.setProjects([]);assert.deepEqual((await f.api('GET',route+'/production')).data,f.bytes);
}));
test('Corel PDF production export adds one marked page per copy and retains the original cut colour',()=>fixture(async f=>{
 const cart=buildProjectOrderCart(f.projects[0],f.catalog);const item=cart[3];
 const two=await exportOrder({orderNumber:'0026200-00',cart:[item]},{readProjectFile:f.files.read},{});assert.equal(two.type,'application/pdf');
 const pdf=await ParsedPdf.load(two.data),original=await ParsedPdf.load(f.bytes);
 assert.equal(pdf.getPageCount(),2);
 const labels=[];
 for(const page of pdf.getPages()){
  assert.deepEqual(page.getTrimBox(),original.getPage(0).getTrimBox());
  assert.ok(page.getCropBox().height>page.getTrimBox().height);
  const colors=page.node.Resources().lookup(PDFName.of('ColorSpace'),PDFDict);
  assert.ok(colors.keys().some(key=>/CutContour/.test(colors.lookup(key).toString())));
  const streams=page.node.Contents();assert.ok(streams instanceof PDFArray);
  labels.push(streams.asArray().at(-1).toString());
 }
 assert.notEqual(...labels);
 const layers=pdf.catalog.lookup(PDFName.of('OCProperties'),PDFDict).lookup(PDFName.of('OCGs'),PDFArray);
 assert.equal(layers.size(),1);
 assert.match(two.data.toString('latin1'),/\(Print Data\)/);
 const svgExport=await exportOrder({orderNumber:'0026200-00',cart:[cart[2]]},{readProductionFile:f.vectors.read},{});assert.equal(svgExport.type,'application/pdf');assert.match(svgExport.data.toString('latin1'),/CutContour/);
}));
test('editing an order retains trusted immutable original/proof refs while forged checkout refs are discarded',()=>fixture(async f=>{
 const cart=buildProjectOrderCart(f.projects[0],f.catalog),old=cart[3];const changed=snapshotProductionFiles([{...old,quantity:5,productionFile:{id:'forged'},proofFile:{id:'fake'},previewType:'image'}],f.catalog,cart)[0];assert.deepEqual(changed.productionFile,old.productionFile);assert.deepEqual(changed.proofFile,old.proofFile);assert.equal(changed.previewType,'project_original');assert.equal(changed.quantity,5);
 const forged=snapshotProductionFiles([{id:'new',articleNumber:'Special',projectOriginal:true,proofFile:old.proofFile,productionFile:old.productionFile}],f.catalog)[0];assert.equal(forged.productionFile,null);assert.equal(forged.proofFile,null);assert.equal(forged.projectOriginal,false);
}));
