const fs = require('node:fs/promises');
const {constants} = require('node:fs');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {execFileSync} = require('node:child_process');
const {planImport, planManifest, readPlannedFile} = require('./import-local-data');
const {auditResources} = require('./migration-resources');

const ZIP_PROGRAM = `from pathlib import Path
from zipfile import ZipFile, ZIP_DEFLATED
import sys
source, archive, check = map(Path, sys.argv[1:])
with ZipFile(archive, 'x', ZIP_DEFLATED, compresslevel=6) as zip:
    for f in sorted(source.rglob('*')):
        if f.is_file(): zip.write(f, f.relative_to(source).as_posix())
with ZipFile(archive) as zip:
    assert zip.testzip() is None
    assert all(not n.split('/')[-1].startswith('.env') for n in zip.namelist())
    zip.extractall(check)
`;

const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const json = value => JSON.stringify(value,null,2)+'\n';
const run = (command,args,cwd) => execFileSync(command,args,{cwd,windowsHide:true,timeout:120000});
const npm = (args,cwd) => process.platform==='win32'
  ? run(process.env.ComSpec,['/d','/c','npm.cmd '+args.join(' ')],cwd)
  : run('npm',args,cwd);

async function packageData(target,{devData=false}={}) {
  if (!target || !path.isAbsolute(target) || !target.endsWith('.zip')) throw new Error('Ange en absolut ZIP-sökväg utanför Git-projektet.');
  const root = await fs.realpath(path.join(__dirname,'..'));
  await fs.mkdir(path.dirname(target),{recursive:true});
  const outside = await fs.realpath(path.dirname(target));
  const relative = path.relative(root,outside);
  if (!relative || (!relative.startsWith('..'+path.sep) && !path.isAbsolute(relative))) throw new Error('Paketet måste ligga utanför Git-projektet.');
  const archive = path.join(outside,path.basename(target));
  const sidecar = archive+'.sha256';
  const stage = await fs.mkdtemp(path.join(outside,'stage-jsf-'));
  const verify = await fs.mkdtemp(path.join(outside,'kontroll-jsf-'));
  const zip = path.join(verify,'paket.zip');
  const unpacked = path.join(verify,'innehall');
  const save = async (name,contents) => {
    const file=path.join(stage,name);
    await fs.mkdir(path.dirname(file),{recursive:true});
    await fs.writeFile(file,contents,{flag:'wx'});
  };
  const git = ['-c','safe.directory='+root.split(path.sep).join('/')];

  try {
    const revision=run('git',[...git,'rev-parse','HEAD'],root).toString().trim();
    const directory=path.join(root,devData?'.jsf-dev-data':'server');
    const plan=await planImport(directory,{devData});
    const audit=await auditResources(plan,path.join(root,'public'));
    if (plan.missing.length || audit.blockers.length) throw new Error('Källdatan har olösta filreferenser.');
    const manifest=planManifest(plan,directory,{devData});
    for (const [index,file] of plan.files.entries()) await save('server/'+manifest.files[index].path,await readPlannedFile(file));
    const verifiedPlan=await planImport(directory,{devData});
    if(JSON.stringify(planManifest(verifiedPlan,directory,{devData}))!==JSON.stringify(manifest))throw new Error('Datan ändrades under paketeringen. Kör om efter sista sparningen.');
    for (const file of audit.publicFiles) {
      const bytes=await fs.readFile(path.join(root,'public',file.path));
      if (digest(bytes)!==file.sha256) throw new Error('En statisk bild ändrades under paketeringen.');
      await save('public/'+file.path,bytes);
    }
    for (const file of ['scripts/import-local-data.js','scripts/migration-resources.js','server/dibondBuiltinSymbols.js',
      'server/svgSymbol.js','src/assets/logos/region-print.svg','src/assets/logos/ftv-print.svg']) {
      await save(file,await fs.readFile(path.join(root,file)));
    }
    const guide=await fs.readFile(path.join(root,'scripts/MIGRERING-AZURE.md'),'utf8');
    await save('LAS-MIG.md',guide.replace('<!-- KODVERSION -->',`Kodversion för detta paket: \`${revision}\`.`));
    await save('manifest.json',json(manifest));
    await save('resurskontroll.json',json(audit));
    await save('package.json',json({name:'jsf-flow-azure-migrering',version:'1.0.0',private:true,
      scripts:{'import:local-data':'node scripts/import-local-data.js'},
      dependencies:{'@azure/storage-blob':'12.34.0',sax:'1.2.4'},engines:{node:'>=22.9.0'}}));
    npm(['install','--package-lock-only','--ignore-scripts','--offline','--no-audit','--no-fund'],stage);
    run(process.platform==='win32'?'python.exe':'python3',['-c',ZIP_PROGRAM,stage,zip,unpacked],root);
    npm(['ci','--ignore-scripts','--no-audit','--no-fund'],unpacked);
    const validation=run(process.execPath,['scripts/import-local-data.js'],unpacked).toString();
    const sha256=digest(await fs.readFile(zip));
    await fs.copyFile(zip,archive,constants.COPYFILE_EXCL);
    await fs.writeFile(sidecar,sha256+'  '+path.basename(archive)+'\n',{flag:'wx'});
    console.log(validation);
    console.log(JSON.stringify({archive,sidecar,bytes:(await fs.stat(archive)).size,sha256}));
  } finally {
    for (const directory of [stage,verify]) {
      const resolved=await fs.realpath(directory);
      if (path.dirname(resolved)===outside && /^(stage|kontroll)-jsf-/.test(path.basename(resolved))) {
        await fs.rm(resolved,{recursive:true,force:true,maxRetries:2});
      }
    }
  }
}

const packageArgs=process.argv.slice(2);
const devData=packageArgs[0]==='--dev-data';
if(devData)packageArgs.shift();
packageData(packageArgs[0],{devData}).catch(error=>{console.error(error.message);process.exitCode=1;});
