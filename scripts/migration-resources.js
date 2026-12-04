const fs = require('node:fs/promises');
const path = require('node:path');
const {createHash} = require('node:crypto');
const {readBuiltinDibondAsset} = require('../server/dibondBuiltinSymbols');

const localAddress = /(?:\bhttps?:)?\/\/(?:localhost(?=[:/\s]|$)|127\.\d+\.\d+\.\d+(?=[:/\s]|$)|0\.0\.0\.0(?=[:/\s]|$)|\[::1\])|\b(?:file|blob):\/|(?:^|[\s"'(=])[a-z]:[\\/]|(?:^|[\s"'(=])\\\\[^\\\s]+\\/i;
const imageFile = /^\/(?!\/)[^?#]+\.(?:svg|png|jpe?g|webp|gif|pdf|glb)(?:[?#].*)?$/i;

async function auditResources(plan, publicDirectory) {
  const blobs = new Set(plan.files.map(file => file.blob));
  const staticFiles = new Set(), apiFiles = new Set(), blockers = new Set(), notes = new Set();

  function inspect(value, location, label = false) {
    if (value && typeof value === 'object') {
      for (const [key, child] of Object.entries(value)) inspect(child, location + '.' + key, /^(name|title|label|description|notes|message|heading|text)$/i.test(key));
      return;
    }
    if (typeof value !== 'string') return;
    if (value.startsWith('data:')) {
      if (/^data:image\/svg\+xml/i.test(value)) {
        try {
          const comma = value.indexOf(',');
          if (comma < 0) throw new Error('SVG data URL');
          const svg = /;base64/i.test(value.slice(0,comma)) ? Buffer.from(value.slice(comma+1),'base64').toString() : decodeURIComponent(value.slice(comma+1));
          if (localAddress.test(svg)) blockers.add(location + ': lokal adress i SVG');
        } catch {blockers.add(location + ': ogiltig SVG-data');}
      }
      return;
    }
    if (localAddress.test(value)) {
      if (label && !/^(?:https?:|file:|blob:|[a-z]:[\\/]|\\\\)/i.test(value.trim())) notes.add(location + ': lokal adress i en visningstext');
      else blockers.add(location + ': lokal resursadress');
      return;
    }
    const route = value.split(/[?#]/)[0];
    const artwork = /^\/api\/sign-artworks\/([a-f0-9-]{36})\/preview$/i.exec(route);
    const symbol = /^\/api\/dibond-symbols\/images\/([a-f0-9-]{36})$/i.exec(route);
    if (artwork || symbol) {
      apiFiles.add(route);
      if (artwork && !blobs.has('sign-artworks/'+artwork[1]+'.json')) blockers.add(location + ': motiv saknas');
      if (symbol && !blobs.has('dibond-symbol-assets/'+symbol[1]+'.svg') && !blobs.has('dibond-symbol-assets/'+symbol[1]+'.png') && !readBuiltinDibondAsset(symbol[1])) {
        blockers.add(location + ': symbol saknas');
      }
    } else if (imageFile.test(value) && !label) {
      try {staticFiles.add(decodeURIComponent(route.slice(1)));}
      catch {blockers.add(location + ': ogiltig filadress');}
    } else if (/^\/api\//.test(value) && !label) {
      blockers.add(location + ': okänd resursväg i API:t');
    }
  }

  for (const {file,blob} of plan.files) {
    if (blob === 'users.json') continue;
    if (file.endsWith('.json')) inspect(JSON.parse(await fs.readFile(file,'utf8')), blob);
    if (file.endsWith('.svg')) inspect(await fs.readFile(file,'utf8'), blob);
  }
  const publicFiles = [];
  for (const name of [...staticFiles].sort()) {
    const parts=name.split('/');
    let directory=publicDirectory;
    try {
      for (const part of parts) {
        if (!part || part === '.' || part === '..' || !((await fs.readdir(directory)).includes(part))) throw new Error('invalid path');
        directory=path.join(directory,part);
      }
      const bytes=await fs.readFile(directory);
      publicFiles.push({path:name, bytes:bytes.length, sha256:createHash('sha256').update(bytes).digest('hex')});
    } catch {blockers.add('public/'+name+': filen saknas eller har fel skiftläge.');}
  }
  return {publicFiles, apiReferences:[...apiFiles].sort(), blockers:[...blockers].sort(), notes:[...notes].sort()};
}

module.exports = {auditResources};
