const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const fsp = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const {spawnSync} = require("node:child_process");
const express = require("express");
const {BlobServiceClient} = require("@azure/storage-blob");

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
  let initialAdminWrite;
  let unavailable = false;
  t.mock.method(BlobServiceClient, "fromConnectionString", () => ({getContainerClient:() => ({
    createIfNotExists:async () => {},
    getBlockBlobClient(key) {
      return {
        async downloadToBuffer() {
          if (unavailable) throw Object.assign(new Error("Storage unavailable"),{code:"Unavailable"});
          if (!blobs.has(key)) throw Object.assign(new Error("Blob not found"),{
            statusCode:404, details:{errorCode:"BlobNotFound"},
          });
          return blobs.get(key);
        },
        async uploadData(bytes, options) {
          if (unavailable) throw Object.assign(new Error("Storage unavailable"),{code:"Unavailable"});
          if (key === "users.json" && !blobs.has(key)) initialAdminWrite = options;
          blobs.set(key,Buffer.from(bytes));
        }
      };
    }
  })}));

  let server;
  const listen = express.application.listen;
  const ready = new Promise((resolve, reject) => {
    t.mock.method(express.application, "listen", function() {
      server = listen.call(this, 0, "127.0.0.1", resolve);
      server.once("error", reject);
      return server;
    });
  });
  const settings = {AZURE_STORAGE_CONNECTION_STRING:"mocked-storage",INITIAL_ADMIN_EMAIL:email,INITIAL_ADMIN_PASSWORD:password};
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
  const base = "http://127.0.0.1:" + server.address().port;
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
  const registration = await request("/api/account/register","POST",{
    email:"buyer@example.test",password,firstName:"Test",lastName:"Buyer",organization:"Test"
  });
  assert.equal(registration.status,201);
  assert.ok(JSON.parse(blobs.get("users.json")).some(user => user.email === "buyer@example.test"));
  const symbols = [{id:"test",name:"Testsymbol",image:"/symbol-vantrum.svg",active:true}];
  assert.equal((await request("/api/admin/sign-symbols/hanging","PUT",{symbols},token)).status,200);
  const catalog = await request("/api/catalog","GET",undefined,token);
  assert.equal(catalog.status,200);
  assert.deepEqual((await catalog.json()).signSymbols.hanging,symbols);
  assert.ok(blobs.has("catalog-v2.json"));
  const importedCatalog = Buffer.from(JSON.stringify({version:2,categories:[],articles:[],productUpdates:[]}));
  blobs.set("catalog-v2.json", importedCatalog);
  const persistedCatalog = await request("/api/catalog","GET",undefined,token);
  assert.equal(persistedCatalog.status,200);
  assert.deepEqual((await persistedCatalog.json()).articles,[]);
  assert.deepEqual(blobs.get("catalog-v2.json"),importedCatalog);

  unavailable = true;
  assert.equal((await request("/api/orders","GET",undefined,token)).status,503);
  assert.equal((await request("/api/admin/sign-symbols/hanging","PUT",{symbols:[]},token)).status,500);
  assert.deepEqual(JSON.parse(blobs.get("hanging-sign-symbols-v1.json")),symbols);
  assert.deepEqual(localState(),before);
});
