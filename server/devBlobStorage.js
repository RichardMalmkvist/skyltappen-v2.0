const {Readable} = require("node:stream");
const {createHash,randomUUID} = require("node:crypto");
const fs = require("node:fs/promises");
const path = require("node:path");
const DEV_DATA_DIRECTORY = path.join(__dirname,"../.jsf-dev-data");

async function readDevUsers(source = path.join(__dirname, "users.json")) {
  try {
    const users=JSON.parse(await fs.readFile(source,"utf8"));
    if(!Array.isArray(users))throw new Error("Det lokala användarregistret måste innehålla en lista.");
    return users;
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

async function seedDevData(storage, directory = __dirname) {
  const initialized=storage.getBlockBlobClient(".initialized");
  if(await initialized.exists())return null;
  const {planImport, readPlannedFile} = require("../scripts/import-local-data");
  const {files, missing, summary} = await planImport(directory, {allowMissingMetadata:true, includeUsers:false});
  for (const file of files) {
    const blob=storage.getBlockBlobClient(file.blob);
    if(await blob.exists())continue;
    await blob.uploadData(await readPlannedFile(file),{conditions:{ifNoneMatch:"*"}})
      .catch(error=>{if(error.statusCode!==412)throw error;});
  }
  await initialized.uploadData("1",{conditions:{ifNoneMatch:"*"}})
    .catch(error=>{if(error.statusCode!==412)throw error;});
  if (missing.length) console.warn(`Lokalt testläge: ${missing.length} refererade filer saknas i arbetskopian.`);
  return summary;
}

function createDevBlobStorage(directory=DEV_DATA_DIRECTORY) {
  const root=path.resolve(directory);
  const pending=new Map();
  const etag=bytes=>'"'+createHash("sha256").update(bytes).digest("hex")+'"';

  function mutate(file,operation){
    const previous=pending.get(file)||Promise.resolve();
    const next=previous.catch(()=>{}).then(operation);
    pending.set(file,next);
    return next.finally(()=>{if(pending.get(file)===next)pending.delete(file);});
  }

  return {
    async createIfNotExists() {await fs.mkdir(root,{recursive:true,mode:0o700});},
    getBlockBlobClient(name) {
      const parts=name.split("/");
      if(parts.some(part=>!part||/[. ]$|[\\:\x00]/.test(part)))throw new Error("Ogiltigt filnamn i lokal utvecklingslagring.");
      const file=path.join(root,...parts);
      async function read() {
        try{return await fs.readFile(file);}
        catch(error){
          if(error.code==="ENOENT")throw Object.assign(new Error("Blob not found"),{code:"BlobNotFound",statusCode:404});
          throw error;
        }
      }

      async function exists(){
        try{return (await fs.stat(file)).isFile();}
        catch(error){if(error.code==="ENOENT")return false;throw error;}
      }

      function uploadData(data,{conditions}={}){
        const bytes=Buffer.from(data);
        return mutate(file,async()=>{
          if(conditions?.ifNoneMatch==="*"&&await exists())throw Object.assign(new Error("Blob write condition failed"),{statusCode:412});
          if(conditions?.ifMatch){
            const current=await read().catch(error=>{if(error.code!=="BlobNotFound")throw error;});
            if(!current||etag(current)!==conditions.ifMatch)throw Object.assign(new Error("Blob write condition failed"),{statusCode:412});
          }
          await fs.mkdir(path.dirname(file),{recursive:true,mode:0o700});
          const temporary=file+"."+randomUUID()+".tmp";
          try{
            await fs.writeFile(temporary,bytes,{flag:"wx",mode:0o600,flush:true});
            await fs.rename(temporary,file);
          }finally{await fs.rm(temporary,{force:true});}
          return {etag:etag(bytes)};
        });
      }

      return {
        uploadData,
        upload: (data, _length, options) => uploadData(data, options),
        exists,
        deleteIfExists: () => mutate(file,async()=>{
          try {await fs.unlink(file);return {succeeded:true};}
          catch(error){if(error.code==="ENOENT")return {succeeded:false};throw error;}
        }),
        downloadToBuffer: read,
        async download() {
          const bytes=await read();
          return {readableStreamBody:Readable.from([bytes]),etag:etag(bytes)};
        },
      };
    },
  };
}

module.exports = {createDevBlobStorage, seedDevData, readDevUsers};
