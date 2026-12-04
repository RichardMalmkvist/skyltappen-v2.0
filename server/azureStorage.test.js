const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const {createHash,scryptSync} = require("node:crypto");
const {Readable} = require('node:stream');
const {inspect} = require('node:util');
const {spawnSync} = require("node:child_process");
const express = require("express");
const {BlobServiceClient} = require("@azure/storage-blob");
const {EmailClient} = require("@azure/communication-email");

test("startup requires an Azure storage connection", () => {
  const env = {...process.env};
  delete env.AZURE_STORAGE_CONNECTION_STRING;
  const result = spawnSync(process.execPath, [path.join(__dirname, "server.js")], {env, encoding:"utf8"});
  assert.equal(result.status, 1);
  assert.match(result.stderr, /AZURE_STORAGE_CONNECTION_STRING saknas/);
  const production = spawnSync(process.execPath, [path.join(__dirname, "server.js"), "--development"], {
    env:{...env, NODE_ENV:"production"}, encoding:"utf8",
  });
  assert.equal(production.status, 1);
  assert.match(production.stderr, /AZURE_STORAGE_CONNECTION_STRING saknas/);
});

test("local development storage preserves files across instances and supports conditional updates", async t => {
  const {createDevBlobStorage} = require("./devBlobStorage");
  const dir=await fsp.mkdtemp(path.join(os.tmpdir(),"jsf-dev-test-"));
  t.after(()=>fsp.rm(dir,{recursive:true,force:true}));
  const storage = createDevBlobStorage(dir);
  const blob = storage.getBlockBlobClient("test.json");
  const {etag} = await blob.uploadData("first", {conditions:{ifNoneMatch:"*"}});
  await assert.rejects(blob.uploadData("overwrite", {conditions:{ifNoneMatch:"*"}}), {statusCode:412});
  await blob.uploadData("second", {conditions:{ifMatch:etag}});
  await assert.rejects(blob.uploadData("stale", {conditions:{ifMatch:etag}}), {statusCode:412});
  assert.equal((await blob.downloadToBuffer()).toString(), "second");
  const restarted=createDevBlobStorage(dir).getBlockBlobClient("test.json");
  assert.equal(await restarted.exists(),true);
  assert.equal((await restarted.downloadToBuffer()).toString(),"second");
  assert.equal((await restarted.download()).etag,(await blob.download()).etag);
  await restarted.deleteIfExists();
  assert.equal(await blob.exists(),false);
});

test("development startup seeds only once and preserves later projects, drawings, orders and articles", async t=>{
  const {createDevBlobStorage,seedDevData}=require("./devBlobStorage");
  const temp=await fsp.mkdtemp(path.join(os.tmpdir(),"jsf-dev-seed-"));
  t.after(()=>fsp.rm(temp,{recursive:true,force:true}));
  const legacy=path.join(temp,"legacy"),directory=path.join(temp,"saved");
  await fsp.mkdir(legacy);
  await fsp.writeFile(path.join(legacy,"projects.json"),"[]");
  await fsp.writeFile(path.join(legacy,"orders.json"),"[]");
  await fsp.writeFile(path.join(legacy,"catalog-v2.local.json"),'{"articles":[],"categories":[]}');
  await fsp.writeFile(path.join(legacy,"hanging-sign-symbols-v1.json"),"[]");
  const storage=createDevBlobStorage(directory);
  assert.equal((await seedDevData(storage,legacy)).artiklar,0);
  const updated={
    "projects-v1.json":'[{"id":"project","drawings":[{"fileName":"plan.pdf"}]}]',
    "project-pdfs/project/plan.pdf":"%PDF-test",
    "drawing-library-v1.json":'{"items":[{"id":"plan"}],"folders":[]}',
    "orders.json":'[{"id":"order"}]',
    "catalog-v2.json":'{"articles":[{"id":"article"}],"categories":[]}',
    "users.json":'[{"id":"user"}]'
  };
  for(const [name,data] of Object.entries(updated))await storage.getBlockBlobClient(name).uploadData(data);
  await storage.getBlockBlobClient("hanging-sign-symbols-v1.json").deleteIfExists();
  const restarted=createDevBlobStorage(directory);
  assert.equal(await seedDevData(restarted,legacy),null);
  for(const [name,data] of Object.entries(updated))assert.equal((await restarted.getBlockBlobClient(name).downloadToBuffer()).toString(),data);
  assert.equal(await restarted.getBlockBlobClient("hanging-sign-symbols-v1.json").exists(),false);
  const {planImport,planManifest,readPlannedFile}=require("../scripts/import-local-data");
  const plan=await planImport(directory,{devData:true});
  assert.deepEqual(plan.missing,[]);
  assert.equal(plan.summary.artiklar,1);
  assert.equal(plan.summary.ordrar,1);
  assert.equal(plan.summary.projekt,1);
  assert.equal(plan.summary.ritningsobjekt,1);
  assert.equal(plan.summary.användare,1);
  const manifest=planManifest(plan,directory,{devData:true});
  assert.equal(manifest.files.find(file=>file.blob==="catalog-v2.json").path,"catalog-v2.local.json");
  const packaged=path.join(temp,"packaged");
  for(const [index,source] of plan.files.entries()){
    const file=path.join(packaged,manifest.files[index].path);
    await fsp.mkdir(path.dirname(file),{recursive:true});
    await fsp.writeFile(file,await readPlannedFile(source));
  }
  const packagedPlan=await planImport(packaged,{allowMissingMetadata:true});
  assert.deepEqual(planManifest(packagedPlan,packaged,{devData:true}),manifest);
});

test("account, catalog and symbols use blob storage without falling back to local files", async t => {
  const localNames = ["users.json","catalog-v2.local.json","projects.json","orders.json","drawing-library.json"];
  const localState = () => localNames.map(name => fs.statSync(path.join(__dirname,name), {throwIfNoEntry:false})?.mtimeMs);
  const before = localState();
  const password = "integration-only-123", email = "admin@example.test";
  const blobs = new Map();
  const etagOf = data => data && createHash('sha256').update(data).digest('hex');
  const sentEmails = [];
  const loggedMessages = [];
  for (const method of ['log','warn','error']) {
    t.mock.method(console,method,(...args) => loggedMessages.push(args));
  }
  let initialAdminWrite;
  let unavailable = false;
  let orderMailError;
  let orderReadBarrier;
  let orderConflicts = 0;
  function synchronizeTwoOrderReads() {
    let remaining = 2;
    let release;
    const bothRead = new Promise(resolve => { release = resolve; });
    orderReadBarrier = () => {
      if (--remaining === 0) {
        orderReadBarrier = null;
        release();
      }
      return bothRead;
    };
  }
  t.mock.method(BlobServiceClient, "fromConnectionString", () => ({getContainerClient:() => ({
    createIfNotExists:async () => {},
    getBlockBlobClient(key) {
      return {
        async download() {
          const bytes = await this.downloadToBuffer();
          if (key === 'orders.json' && orderReadBarrier) await orderReadBarrier();
          return {etag:etagOf(bytes),readableStreamBody:Readable.from([bytes])};
        },
        async downloadToBuffer() {
          if (unavailable) throw Object.assign(new Error('Storage unavailable for kontakt@example.test'),{code:'Unavailable',statusCode:503});
          if (!blobs.has(key)) throw Object.assign(new Error("Blob not found"),{
            statusCode:404, details:{errorCode:"BlobNotFound"},
          });
          return blobs.get(key);
        },
        async uploadData(bytes, options) {
          if (unavailable) throw Object.assign(new Error("Storage unavailable"),{code:"Unavailable"});
          const conditions = options?.conditions;
          if (key === 'orders.json') assert.ok(conditions?.ifMatch || conditions?.ifNoneMatch === '*');
          if ((conditions?.ifNoneMatch === '*' && blobs.has(key)) || (conditions?.ifMatch && conditions.ifMatch !== etagOf(blobs.get(key)))) {
            if (key === 'orders.json') orderConflicts++;
            throw Object.assign(new Error('Condition not met'),{statusCode:412});
          }
          if (key === "users.json" && !blobs.has(key)) initialAdminWrite = options;
          blobs.set(key,Buffer.from(bytes));
        }
      };
    }
  })}));
  t.mock.method(EmailClient.prototype,"beginSend",async message => {
    sentEmails.push(message);
    if (orderMailError) {
      const error = orderMailError;
      orderMailError = null;
      throw error;
    }
    return {pollUntilDone:async () => ({status:"Succeeded"})};
  });

  let server;
  const listen = express.application.listen;
  const ready = new Promise((resolve, reject) => {
    t.mock.method(express.application, "listen", function() {
      server = listen.call(this, 0, "127.0.0.1", resolve);
      server.once("error", reject);
      return server;
    });
  });
  const settings = {AZURE_STORAGE_CONNECTION_STRING:"mocked-storage",ACS_CONNECTION_STRING:"endpoint=https://example.test/;accesskey=dGVzdA==",JSF_PUBLIC_ORIGIN:"https://portal.example.test",INITIAL_ADMIN_EMAIL:email,INITIAL_ADMIN_PASSWORD:password};
  const originalSettings = Object.keys(settings).map(key => [key,process.env[key]]);
  Object.assign(process.env, settings);
  t.after(async () => {
    for (const [key,value] of originalSettings) {
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    if (server?.listening) await new Promise(resolve => server.close(resolve));
  });
  require("./server");
  await ready;
  assert.equal(initialAdminWrite.conditions.ifNoneMatch,"*");
  assert.ok(!blobs.get("users.json").toString().includes(password));
  const [admin] = JSON.parse(blobs.get("users.json"));
  const legacySalt = "0123456789abcdef0123456789abcdef";
  admin.passwordHash = `${legacySalt}:${scryptSync(password,legacySalt,64).toString("hex")}`;
  blobs.set("users.json",Buffer.from(JSON.stringify([admin])));
  const base = "http://127.0.0.1:" + server.address().port;
  const allowedOrigin = 'https://portal.example.test';
  const preflight = await fetch(`${base}/api/account/login`,{method:'OPTIONS',headers:{Origin:allowedOrigin,'Access-Control-Request-Method':'POST','Access-Control-Request-Headers':'content-type'}});
  assert.equal(preflight.status,204);
  assert.equal(preflight.headers.get('access-control-allow-origin'),allowedOrigin);
  assert.equal(preflight.headers.get('access-control-allow-headers'),'content-type');
  for (const origin of ['https://portal.example.test.other.test','http://localhost:3000','null']) {
    const health = await fetch(`${base}/api/health`,{headers:{Origin:origin}});
    assert.equal(health.status,200);
    assert.equal(health.headers.get('access-control-allow-origin'),null);
  }
  const health = await fetch(`${base}/api/health`);
  assert.equal(health.headers.get('x-powered-by'),null);
  assert.equal(health.headers.get('x-content-type-options'),'nosniff');
  assert.equal(health.headers.get('x-frame-options'),'DENY');
  assert.match(health.headers.get('strict-transport-security'),/max-age=/);
  assert.match(health.headers.get('content-security-policy'),/script-src 'self' 'wasm-unsafe-eval'/);
  assert.match(health.headers.get('content-security-policy'),/worker-src 'self' blob:/);
  const pdfVersion = require("pdfjs-dist/package.json").version;
  const font = await fetch(base + `/api/pdf-assets/${pdfVersion}/standard_fonts/FoxitFixed.pfb`);
  assert.equal(font.status, 200);
  assert.ok((await font.arrayBuffer()).byteLength > 0);
  const request = (route, method, body, token) => fetch(base+route, {
    method, headers:{"Content-Type":"application/json",...(token ? {Authorization:"Bearer "+token} : {})},
    body:body === undefined ? undefined : JSON.stringify(body)
  });
  const login = await request("/api/account/login","POST",{email,password});
  assert.equal(login.status,200);
  const {token} = await login.json();
  const application = {email:"buyer@example.test",password:'ignored-registration-password',firstName:"Test",lastName:"Buyer",organization:"Test"};
  const registration = await request("/api/account/register","POST",application);
  assert.equal(registration.status,202);
  const registrationReply = await registration.json();
  const registeredUsers = Buffer.from(blobs.get('users.json'));
  for (const [route,body] of [
    ['/api/account/register',application],
    ['/api/account/register',{...application,email}],
    ['/api/account/resend-verification',{email:application.email}],
    ['/api/account/resend-verification',{email}],
    ['/api/account/resend-verification',{email:'unknown@example.test'}],
  ]) {
    const response = await request(route,'POST',body);
    assert.equal(response.status,registration.status);
    assert.equal(response.headers.get('cache-control'),registration.headers.get('cache-control'));
    assert.deepEqual(await response.json(),registrationReply);
  }
  assert.deepEqual(blobs.get('users.json'),registeredUsers);
  assert.equal(sentEmails.length,1);
  const tokenFromMail = message => {
    assert.equal(message.recipients.to[0].address,application.email);
    const link = new URL(message.content.plainText.match(/https:\/\/[^\s]+/)[0]);
    assert.equal(link.origin,'https://portal.example.test');
    return new URLSearchParams(link.hash.slice(1)).get('bekrafta-epost');
  };
  const oldVerificationToken = tokenFromMail(sentEmails[0]);
  const getBuyer = () => JSON.parse(blobs.get('users.json')).find(user => user.email === application.email);
  const buyer = getBuyer();
  assert.equal(buyer.passwordHash,undefined);
  assert.ok(!blobs.get('users.json').toString().includes(oldVerificationToken));
  assert.equal((await request(`/api/admin/users/${buyer.id}`,'PATCH',{status:'approved'},token)).status,409);
  const publicUsers = await (await request('/api/admin/users','GET',undefined,token)).json();
  assert.equal(publicUsers.users.find(user => user.id === buyer.id).emailVerification,undefined);
  assert.equal((await request('/api/account/resend-verification','POST',{email:application.email})).status,202);
  assert.equal(sentEmails.length,1);
  const savedUsers = JSON.parse(blobs.get('users.json'));
  savedUsers.find(user => user.id === buyer.id).emailVerification.issuedAt -= 61000;
  blobs.set('users.json',Buffer.from(JSON.stringify(savedUsers)));
  assert.equal((await request('/api/account/resend-verification','POST',{email:application.email})).status,202);
  assert.equal(sentEmails.length,2);
  assert.equal((await request('/api/account/verify-email','POST',{token:oldVerificationToken,password})).status,400);
  const verificationToken = tokenFromMail(sentEmails[1]);
  const verification = {token:verificationToken,password};
  const confirmations = await Promise.all([request('/api/account/verify-email','POST',verification),request('/api/account/verify-email','POST',verification)]);
  assert.deepEqual(confirmations.map(response => response.status).sort(),[200,400]);
  assert.ok(getBuyer().emailVerifiedAt);
  assert.equal(getBuyer().emailVerification,undefined);
  assert.equal((await request(`/api/admin/users/${buyer.id}`,'PATCH',{status:'approved'},token)).status,200);
  const symbols = [{id:"test",name:"Testsymbol",image:"/symbol-vantrum.svg",active:true}];
  assert.equal((await request("/api/admin/sign-symbols/hanging","PUT",{symbols},token)).status,200);
  const catalog = await request("/api/catalog","GET",undefined,token);
  assert.equal(catalog.status,200);
  assert.deepEqual(catalog.headers.get('vary').toLowerCase().split(/,\s*/).sort(),['authorization','origin','x-admin-password']);
  assert.deepEqual((await catalog.json()).signSymbols.hanging,symbols);
  assert.ok(blobs.has("catalog-v2.json"));
  const importedCatalog = Buffer.from(JSON.stringify({version:2,categories:[],articles:[],productUpdates:[]}));
  blobs.set("catalog-v2.json", importedCatalog);
  const persistedCatalog = await request("/api/catalog","GET",undefined,token);
  assert.equal(persistedCatalog.status,200);
  assert.deepEqual((await persistedCatalog.json()).articles,[]);
  assert.deepEqual(blobs.get("catalog-v2.json"),importedCatalog);

  const checkoutCatalog = {version:2,categories:[],articles:[{id:"catalog-test",articleNumber:"9999",name:"Testskylt",productType:"dorrskylt",unitPrice:340}]};
  blobs.set("catalog-v2.json",Buffer.from(JSON.stringify(checkoutCatalog)));
  orderMailError = Object.assign(new Error('Delivery refused for bestallare@rjl.se'),{
    code:'MailRejected',statusCode:422,details:{address:'another@example.test'},
  });
  const checkout = await request("/api/orders","POST",{
    orderer:{purchaserEmail:"bestallare@rjl.se"},
    cart:[{badgeId:"catalog-test",articleNumber:"9999",productType:"dorrskylt",quantity:2,unitPrice:1,lineTotal:2}],
  },token);
  assert.equal(checkout.status,200);
  const {order} = await checkout.json();
  assert.deepEqual([order.cart[0].unitPrice,order.cart[0].lineTotal,order.orderTotal],[340,680,680]);
  assert.equal(JSON.parse(blobs.get("orders.json"))[0].orderTotal,680);
  assert.ok(loggedMessages.some(([context,details]) => context.includes(order.submissionNumber) && details === 'MailRejected (422)'));

  synchronizeTwoOrderReads();
  const simultaneousOrders = await Promise.all(['one','two'].map(label => request('/api/orders','POST',{
    orderer:{purchaserEmail:'bestallare@rjl.se'},
    orderDetails:{customerReference:label},
    cart:[{badgeId:'catalog-test',articleNumber:'9999',quantity:1}],
  },token)));
  assert.deepEqual(simultaneousOrders.map(response => response.status),[200,200]);
  assert.equal(orderConflicts,1);
  let savedOrders = JSON.parse(blobs.get('orders.json'));
  assert.equal(savedOrders.length,3);
  assert.equal(new Set(savedOrders.map(order => order.submissionNumber)).size,3);

  synchronizeTwoOrderReads();
  const simultaneousEdits = await Promise.all([
    request(`/api/orders/${order.id}`,'PUT',{orderDetails:{customerReference:'edited'}},token),
    request(`/api/orders/${order.id}/approval`,'PATCH',{action:'needs_info'},token),
  ]);
  assert.deepEqual(simultaneousEdits.map(response => response.status).sort(),[200,409]);
  assert.match((await simultaneousEdits.find(response => response.status === 409).json()).message,/samtidigt/);
  assert.equal(orderConflicts,2);
  savedOrders = JSON.parse(blobs.get('orders.json'));
  assert.equal(savedOrders.length,3);
  const edited = savedOrders.find(saved => saved.id === order.id);
  if (simultaneousEdits[0].ok) {
    assert.equal(edited.customerReference,'edited');
    assert.equal(edited.status,order.status);
  } else {
    assert.equal(edited.status,'behöver_kompletteras');
    assert.equal(edited.customerReference,order.customerReference);
  }

  unavailable = true;
  assert.equal((await request("/api/orders","GET",undefined,token)).status,503);
  assert.equal((await request("/api/admin/sign-symbols/hanging","PUT",{symbols:[]},token)).status,500);
  assert.deepEqual(JSON.parse(blobs.get("hanging-sign-symbols-v1.json")),symbols);
  assert.deepEqual(localState(),before);

  unavailable = false;
  const secondLogin = await request('/api/account/login','POST',{email,password});
  assert.equal(secondLogin.status,200);
  const otherSession = (await secondLogin.json()).token;
  const buyerLogin = await request('/api/account/login','POST',{email:'buyer@example.test',password});
  assert.equal(buyerLogin.status,200);
  const buyerSession = (await buyerLogin.json()).token;
  assert.equal((await request('/api/account/me','GET',undefined,otherSession)).status,200);
  const newPassword = "updated-integration-123";
  const failedPasswordChange = await request('/api/account/change-password','POST',{currentPassword:'wrong-password',newPassword},token);
  assert.equal(failedPasswordChange.status,403);
  assert.equal((await request('/api/account/me','GET',undefined,otherSession)).status,200);
  const changedPassword = await request("/api/account/change-password","POST",{currentPassword:password,newPassword},token);
  assert.equal(changedPassword.status,200);
  const currentSession = await request('/api/account/me','GET',undefined,token);
  assert.equal(currentSession.status,200);
  assert.equal((await currentSession.json()).user.sessionVersion,undefined);
  assert.ok(JSON.parse(blobs.get('users.json')).find(user => user.id === admin.id).sessionVersion);
  assert.equal((await request('/api/account/me','GET',undefined,otherSession)).status,401);
  assert.equal((await fetch(`${base}/api/orders`,{headers:{'x-admin-password':`account:${otherSession}`}})).status,401);
  assert.equal((await request('/api/account/me','GET',undefined,buyerSession)).status,200);
  assert.equal((await request("/api/account/login","POST",{email,password})).status,401);
  const loginAfterChange = await request("/api/account/login","POST",{email,password:newPassword});
  assert.equal(loginAfterChange.status,200);
  const newSession = (await loginAfterChange.json()).token;
  assert.equal((await request('/api/account/me','GET',undefined,newSession)).status,200);

  for (let attempt = 0; attempt < 6; attempt++) {
    const response = await request("/api/account/login","POST",{email,password:"wrong-password"});
    assert.equal(response.status,401);
  }
  const limitedAccount = await request("/api/account/login","POST",{email:` ${email.toUpperCase()} `,password:newPassword});
  assert.equal(limitedAccount.status,429);
  assert.ok(Number(limitedAccount.headers.get("Retry-After")) > 0);

  const oversized = await request("/api/account/login","POST",{email,password:"a".repeat(17000)});
  assert.equal(oversized.status,413);
  for (let attempt = 0; attempt < 47; attempt++) {
    assert.equal((await request("/api/account/login","POST",{email:`test-${attempt}@example.test`})).status,401);
  }
  const limitedIp = await request("/api/account/login","POST",{email:"another@example.test"});
  assert.equal(limitedIp.status,429);
  assert.ok(Number(limitedIp.headers.get("Retry-After")) > 0);

  // Simulate another instance rotating the account version while this instance still holds the sessions.
  const externallyUpdatedUsers = JSON.parse(blobs.get('users.json'));
  externallyUpdatedUsers.find(user => user.id === admin.id).sessionVersion = 'different-version';
  blobs.set('users.json',Buffer.from(JSON.stringify(externallyUpdatedUsers)));
  assert.equal((await request('/api/account/me','GET',undefined,token)).status,401);
  assert.equal((await request('/api/account/me','GET',undefined,newSession)).status,401);
  assert.equal((await request('/api/account/me','GET',undefined,buyerSession)).status,200);
  const log = inspect(loggedMessages,{depth:null});
  for (const address of [email,application.email,'bestallare@rjl.se','another@example.test','kontakt@example.test']) {
    assert.ok(!log.includes(address));
  }
  assert.match(log,/Unavailable \(503\)/);
});
