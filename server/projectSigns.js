const crypto = require('crypto');
const {createArticleProductionStore} = require('./articleProduction');
const {createProjectSignFileStore,parseProjectFile} = require('./projectSignFiles');
const {calculateAreaPricing, isAreaPriced} = require('../src/data/areaPricing');
const {buyerSignChanges,withoutBuyerSignHistory}=require('./projectSignChanges');

const problem = (status, message) => { throw Object.assign(new Error(message), {status}); };
const text = (value, max = 500) => String(value ?? '').trim().slice(0, max);

// Existing drawing markers remain the source of truth. No copies or destructive migration.
function projectSigns(project) {
  return [
    ...(project.signs || []).map(sign => ({...sign, key: sign.id, drawingId: null})),
    ...(project.drawings || []).flatMap(drawing => (drawing.markers || []).map(sign => ({
      ...sign, kind: sign.kind === 'svg' ? 'svg' : 'catalog', key: `drawing:${drawing.id}:${sign.id}`, drawingId: drawing.id, drawingName: drawing.name
    })))
  ].sort((a, b) => Number(String(a.position).replace(/\D/g, '')) - Number(String(b.position).replace(/\D/g, '')));
}

function findSign(project, key) {
  const own = (project.signs || []).find(sign => sign.id === key);
  if (own) return {sign: own, collection: project.signs};
  for (const drawing of project.drawings || []) {
    const sign = (drawing.markers || []).find(sign => `drawing:${drawing.id}:${sign.id}` === key);
    if (sign) return {sign, collection: drawing.markers, drawing};
  }
  problem(404, 'Skylten hittades inte.');
}

function signDetails(body, old = {}, {custom = false} = {}) {
  const result = {...old};
  for (const key of ['name', 'description', 'material', 'notes']) {
    if (Object.hasOwn(body, key)) result[key] = text(body[key], key === 'name' ? 200 : 1500);
  }
  for (const key of ['widthMm', 'heightMm', 'quantity', 'price']) {
    if (!Object.hasOwn(body, key)) continue;
    const value = !['number','string'].includes(typeof body[key]) || String(body[key]).trim() === '' ? NaN : Number(body[key]);
    const valid = key === 'quantity' ? Number.isSafeInteger(value) && value >= 1 && value <= 10000
      : key === 'price' ? Number.isFinite(value) && value >= 0 && value <= 10000000
        : Number.isFinite(value) && value >= 1 && value <= 5000;
    if (!valid) problem(400, key === 'quantity' ? 'Ange ett antal mellan 1 och 10000.' : key === 'price' ? 'Ange ett giltigt pris.' : 'Ange mått mellan 1 och 5000 mm.');
    result[key] = value;
  }
  if (custom && !result.name) problem(400, 'Ange skyltens benämning.');
  return result;
}

function pickFields(input, keys) {
  return Object.fromEntries(keys.split(' ').filter(key => Object.hasOwn(input || {}, key)).map(key => [key, input[key]]));
}

const hangingGraphics = 'hangingSignSymbols hangingUseSymbols hangingUseTargets hangingSignWithoutText hangingSymbolPosition hangingSymbolRowAssignments hangingTargetPosition hangingTargetRows hangingTargetRowAssignments';

function buyerConfiguration(input, existing = {}, editableStack = true) {
  const editable = [
    'customText customTextLine1 customTextLine2 name title titleLine2 orgLine1 orgLine2',
    'doorHeading doorSideText doorSideTextSide doorName doorTitle doorExtra doorMiddleName doorMiddleTitle doorUseLine2 doorUseName doorUseTitle doorUseSymbol doorSymbol doorSymbolName doorSymbolSide doorUseNumber doorNumber doorNumberSide',
    'arrowPlacement arrowDirection leftArrowDirection rightArrowDirection hangingSignDifferentBackText hangingSignTextMode hangingSignSymbol hangingTextHeightMm',
    'backTextLine1 backTextLine2 backArrowPlacement backArrowDirection backLeftArrowDirection backRightArrowDirection backHangingSignSymbol',
    'widthMm heightMm areaShape areaWidthMm areaHeightMm areaDiameterMm stripeHeightMm stripeGapMm',
    'parkingSymbols parkingWithoutText poleHeightMm poleCount poleLeftInsetMm poleRightInsetMm roadAssemblyTopMm',
    hangingGraphics, hangingGraphics.replaceAll(/\bhanging/g, 'backHanging')
  ].join(' ');
  const next = {...existing, ...pickFields(input, editable)};
  if (input?.dibondSign) {
    const design = pickFields(input.dibondSign, 'widthMm heightMm cornerRadiusAuto cornerRadiusMm cornerRadiusBaseWidthMm cornerRadiusBaseHeightMm frameEnabled textOffsetYMm separatorEnabled separatorOffsetYMm artworkPlacement roadSupplementVariant roadSupplementCustomSize');
    if (Array.isArray(input.dibondSign.additionalSeparators)) {
      design.additionalSeparators = input.dibondSign.additionalSeparators.map(line => pickFields(line, 'offsetYMm'));
    }
    if (Array.isArray(input.dibondSign.lines)) {
      design.lines = input.dibondSign.lines.map(line => {
        const block = pickFields(line, 'text sizeMm bold offsetYMm lineSpacingMode lineGapMm firstLineBottomMm align xMm yMm offsetXMm color');
        if (Object.hasOwn(block, 'text') && typeof block.text !== 'string') problem(400, 'Ogiltig skylttext.');
        return block;
      });
    }
    if (Array.isArray(input.dibondSign.symbols)) {
      design.symbols = input.dibondSign.symbols.map(symbol => {
        const fields = pickFields(symbol, 'symbolId image name aspectRatio sizeMm xMm yMm');
        if (!/^\/api\/dibond-symbols\/images\/[a-f0-9-]{36}$/i.test(fields.image)) problem(400, 'Välj en symbol ur symbolbiblioteket.');
        return fields;
      });
    }
    for (const key of ['widthMm', 'heightMm']) {
      if (Object.hasOwn(design, key) && !(Number(design[key]) >= 1 && Number(design[key]) <= 100000)) problem(400, 'Ange giltiga skyltmått.');
    }
    next.dibondSign = {...existing.dibondSign, ...design};
  }
  if(input?.destinationCube)next.destinationCube = {...existing.destinationCube, ...pickFields(input.destinationCube, 'target floor')};
  if(input?.otBoard&&existing.otBoard) {
    const board=input.otBoard;
    const fields=pickFields(board, existing.otBoard.uploadedArtwork ? 'widthMm heightMm artworkPlacement' : 'showFloor lineStyle');
    if(!existing.otBoard.uploadedArtwork&&Array.isArray(board.rows)) {
      if(board.rows.length<1||board.rows.length>200)problem(400,'Ange ett giltigt antal rader.');
      fields.rows=board.rows.map(row=>({text:text(row?.text,120),target:text(row?.target,10),floor:text(row?.floor,10)}));
    }
    next.otBoard={...existing.otBoard,...fields};
    next.otBoardEdited=Boolean(input.otBoardEdited||existing.otBoardEdited);
  }
  if(Array.isArray(input?.elevatorBoard?.floors)&&Array.isArray(existing.elevatorBoard?.floors)) {
    next.elevatorBoard={...existing.elevatorBoard,floors:existing.elevatorBoard.floors.map((floor,index)=>
      typeof input.elevatorBoard.floors[index]?.text==='string'?{...floor,text:input.elevatorBoard.floors[index].text.slice(0,2000)}:floor)};
    next.elevatorBoardEdited=Boolean(input.elevatorBoardEdited||existing.elevatorBoardEdited);
  }
  if (input?.hangingSplit === null) next.hangingSplit = null;
  else if (input?.hangingSplit) {
    const split = input.hangingSplit;
    const half = value => pickFields(value, 'text line2 arrow ' + hangingGraphics);
    const sides = value => ({left: half(value.left), right: half(value.right)});
    next.hangingSplit = {...sides(split), front: split.front, back: split.back && sides(split.back)};
  }
  if (editableStack && existing.hangingStack && Array.isArray(input?.hangingStack?.items)) {
    next.hangingStack = {
      ...existing.hangingStack, ...pickFields(input.hangingStack, 'gapMm'),
      items: existing.hangingStack.items.map(item => {
        const edit = input.hangingStack.items.find(candidate => candidate?.id === item.id);
        return edit?.configuration ? {...item, configuration: buyerConfiguration(edit.configuration, item.configuration, false)} : item;
      })
    };
  }
  return next;
}

function installProjectSigns(app, {readProjects, writeProjects, readCatalog, readAccess, adminAccess, buyerEditor, markerFields, readDrawingPageCount, ...storage}) {
  const store = createArticleProductionStore(storage);
  const fileStore = createProjectSignFileStore(storage);
  const saveProduction = input => /^data:application\/pdf;/i.test(String(input?.dataUrl)) ? fileStore.save(input,true) : store.save(input);
  let queue = Promise.resolve();
  const locked = action => { const next = queue.then(action, action); queue = next.catch(() => {}); return next; };
  const wrap = (write, handler) => async (req, res) => {
    try {
      if (!await (write ? adminAccess : readAccess)(req)) return res.status(403).json({message: 'Åtkomst nekad.'});
      await handler(req, res);
    } catch (error) {
      res.status(error.status || (error.validation ? 400 : 500)).json({message: error.status || error.validation ? error.message : 'Kunde inte hantera projektets skyltar.'});
    }
  };
  const projectFrom = (projects, id) => projects.find(project => project.id === id) || problem(404, 'Projektet hittades inte.');
  app.get('/api/projects/:id/signs/:signId/changes', wrap(true, async (req, res) => {
    const project = projectFrom(await readProjects(), req.params.id);
    const {sign}=findSign(project,req.params.signId);
    const history=project.buyerSignHistory?.[sign.id];
    res.set('Cache-Control','private, no-store').json({entries:Array.isArray(history)?history:[],lastEditedAt:sign.buyerEditedAt||null});
  }));
  app.patch('/api/projects/:id/signs/:signId/buyer-edit', wrap(false, async (req, res) => {
    await locked(async () => {
      const projects = await readProjects();
      const project = projectFrom(projects, req.params.id);
      const author=await buyerEditor?.(req,project);
      if (!author) problem(403, 'Bara godkända beställare kan ändra skyltar i projekt de har tillgång till.');
      const {sign, collection, drawing} = findSign(project, req.params.signId);
      const body = req.body || {};
      if (!Object.hasOwn(body, 'expectedUpdatedAt') || body.expectedUpdatedAt !== (sign.updatedAt || null)) {
        problem(409, 'Skylten har ändrats. Öppna den igen för att hämta de senaste uppgifterna.');
      }
      const details = pickFields(body, `name description material notes quantity${sign.kind === 'svg' ? ' widthMm heightMm' : ''}`);
      let next = signDetails(details, sign, {custom: sign.kind === 'svg'});
      if (Object.hasOwn(body,'placement')) {
        const {x,y,page}=body.placement||{};
        if (!drawing) problem(400,'Skylten hör inte till en ritning.');
        if (![x,y,page].every(Number.isFinite)) problem(400,'Välj en giltig placering på ritningen.');
        try { next=markerFields({x,y,page,unplaced:false},next); }
        catch(error) { problem(400,error.message); }
        if (page!==sign.page || sign.unplaced) {
          let pageCount;
          try { pageCount=await readDrawingPageCount(project,drawing); }
          catch { problem(400,'Kunde inte kontrollera sidnumret i ritningen.'); }
          if (!Number.isSafeInteger(pageCount)||page>pageCount) problem(400,'Sidan finns inte i ritningen.');
        }
      }
      if (sign.kind !== 'svg' && body.configuration) {
        const fields = pickFields(body, 'text symbols');
        fields.configuration = buyerConfiguration(body.configuration, sign.configuration);
        const catalog = await readCatalog();
        const article = (catalog.articles || []).find(item => String(item.id) === String(sign.articleId));
        if (article && isAreaPriced(article)) {
          const pricing = calculateAreaPricing(article, fields.configuration);
          if (!pricing) problem(400, 'Ange giltiga mått för folieringen.');
          Object.assign(fields.configuration, pricing);
        }
        try { next = markerFields(fields, next); }
        catch (error) { problem(400, error.message); }
      }
      const changes=buyerSignChanges(sign,next);
      if (!changes.length) return res.json({sign, project:withoutBuyerSignHistory(project)});
      const now = new Date().toISOString();
      next.updatedAt = next.buyerEditedAt = project.updatedAt = now;
      const savedHistory=project.buyerSignHistory?.[sign.id];
      const history=Array.isArray(savedHistory)?savedHistory:sign.buyerEditedAt?[{at:sign.buyerEditedAt,changes:[]}]:[];
      project.buyerSignHistory={...project.buyerSignHistory,[sign.id]:[{at:now,author,changes},...history]};
      collection[collection.indexOf(sign)] = next;
      await writeProjects(projects);
      return res.json({sign: next, project:withoutBuyerSignHistory(project)});
    });
  }));
  const catalogFields = async (body, existing = {}) => {
    let fields;
    try { fields = markerFields(body, existing); } catch (error) { problem(400, error.message); }
    const catalog = await readCatalog();
    if (!(catalog.articles || []).some(article => String(article.id) === String(fields.articleId))) problem(400, 'Välj en giltig katalogartikel.');
    return signDetails(body, fields);
  };
  app.get('/api/projects/:id/signs', wrap(false, async (req, res) => {
    const project = projectFrom(await readProjects(), req.params.id);
    res.set('Cache-Control', 'no-store').json({signs: projectSigns(project)});
  }));
  const drawingPlacement=(project,input)=>{if(!input)return null;const drawing=(project.drawings||[]).find(d=>d.id===input.drawingId);if(!drawing)problem(404,'Ritningen hittades inte.');let coordinates;try{coordinates=markerFields({page:input.page,x:input.x,y:input.y});}catch(error){problem(400,error.message);}if(!['page','x','y'].every(key=>coordinates[key]!==undefined))problem(400,'Välj en placering på ritningen.');return {drawing,coordinates};};
  app.post('/api/projects/:id/signs/:signId/place',wrap(true,async(req,res)=>locked(async()=>{const projects=await readProjects(),project=projectFrom(projects,req.params.id),found=findSign(project,req.params.signId);if(found.drawing)problem(400,'Skylten är redan placerad på en ritning.');const target=drawingPlacement(project,req.body);if(!target)problem(400,'Välj en ritning.');const sign={...found.sign,...target.coordinates,unplaced:false,updatedAt:new Date().toISOString()};found.collection.splice(found.collection.indexOf(found.sign),1);target.drawing.markers=[...(target.drawing.markers||[]),sign];project.updatedAt=sign.updatedAt;await writeProjects(projects);res.json({sign,project});})));
  app.post('/api/projects/:id/signs', wrap(true, async (req, res) => locked(async () => {
    const body = req.body || {};
    // Validate ownership/project existence before accepting an asset.
    projectFrom(await readProjects(), req.params.id);
    const kind = body.kind || 'catalog';
    if (!['catalog', 'svg'].includes(kind)) problem(400, 'Välj katalogartikel eller SVG-original.');
    let fields;
    if (kind === 'svg') {
      fields = signDetails(body, {quantity: 1, price: 0, material: ''}, {custom: true});
      if(!body.original&&!body.proofOriginal)problem(400,'Välj en korrekturbild eller en produktionsfil.');
      // Validate both files before persisting either; each upload receives a new ID.
      const proof=body.proofOriginal?await parseProjectFile(body.proofOriginal):{};
      fields.widthMm=fields.widthMm??proof.widthMm;fields.heightMm=fields.heightMm??proof.heightMm;
      if(!fields.widthMm||!fields.heightMm)problem(400,'Korrekturbilden saknar fysiska mått. Ange skyltens bredd och höjd i mm.');
      if(body.original)fields.productionFile=await saveProduction(body.original);
      if(body.proofOriginal)fields.proofFile=await fileStore.save(body.proofOriginal);
    } else fields = await catalogFields({...body, unplaced: true});
    const projects = await readProjects(), project = projectFrom(projects, req.params.id);
    const number = Math.max(0, ...projectSigns(project).map(sign => Number(String(sign.position || '').replace(/\D/g, '')) || 0)) + 1;
    const now = new Date().toISOString();
    const sign = {...fields, kind, id: crypto.randomUUID(), position: `S${String(number).padStart(3, '0')}`, unplaced: true, x: null, y: null, page: null, quantity: fields.quantity || 1, createdAt: now, updatedAt: now};
    const target=drawingPlacement(project,body.placement);
    if(target){Object.assign(sign,target.coordinates,{unplaced:false});target.drawing.markers=[...(target.drawing.markers||[]),sign];}else project.signs = [...(project.signs || []), sign]; project.updatedAt = now;
    await writeProjects(projects);
    res.status(201).json({sign, project});
  })));
  app.post('/api/projects/:id/signs/:signId/duplicate', wrap(true, async (req, res) => locked(async () => {
    const projects = await readProjects(), project = projectFrom(projects, req.params.id);
    const {sign: source, drawing} = findSign(project, req.params.signId);
    if (drawing && source.kind!=='svg') problem(400, 'Duplicera ritningsplacerade skyltar från ritningen.');
    // Copy saved content, never client-supplied IDs or file references. Files are immutable.
    const copy = JSON.parse(JSON.stringify(source));
    for (const key of ['key', 'drawingId', 'drawingName', 'checkedAt']) delete copy[key];
    const number = Math.max(0, ...projectSigns(project).map(sign => Number(String(sign.position || '').replace(/\D/g, '')) || 0)) + 1;
    const now = new Date().toISOString();
    Object.assign(copy, {id: crypto.randomUUID(), position: `S${String(number).padStart(3, '0')}`, unplaced: true, x: null, y: null, page: null, createdAt: now, updatedAt: now});
    const target=drawingPlacement(project,req.body?.placement);
    if(target){Object.assign(copy,target.coordinates,{unplaced:false});target.drawing.markers=[...(target.drawing.markers||[]),copy];}else project.signs = [...(project.signs || []), copy]; project.updatedAt = now;
    await writeProjects(projects);
    res.status(201).json({sign: copy, project});
  })));
  app.patch('/api/projects/:id/signs/:signId', wrap(true, async (req, res) => locked(async () => {
    const projects = await readProjects(), project = projectFrom(projects, req.params.id);
    const {sign, collection, drawing} = findSign(project, req.params.signId), body = req.body || {};
    let next = sign.kind === 'svg' ? signDetails(body, sign, {custom: true}) : await catalogFields(body, sign);
    if(body.proofOriginal){
      if(sign.kind!=='svg')problem(400,'Endast specialskyltar kan ha en separat korrekturbild.');
      const proof=await parseProjectFile(body.proofOriginal);
      next.widthMm=Object.hasOwn(body,'widthMm')?next.widthMm:proof.widthMm;
      next.heightMm=Object.hasOwn(body,'heightMm')?next.heightMm:proof.heightMm;
      if(!next.widthMm||!next.heightMm)problem(400,'Korrekturbilden saknar fysiska mått. Ange skyltens bredd och höjd i mm.');
    }
    if (body.original) {
      if (sign.kind !== 'svg') problem(400, 'Endast specialskyltar kan byta SVG-original.');
      next.productionFile = await saveProduction(body.original);
    }
    if(body.proofOriginal)next.proofFile=await fileStore.save(body.proofOriginal);
    else if(body.removeProofFile===true){
      if(!next.productionFile?.id)problem(400,'Lägg till en produktionsfil eller ersätt korrekturbilden först.');
      delete next.proofFile;
    }
    // Identity, kind, placements and asset references cannot be injected by a client.
    if (drawing) for (const key of ['x', 'y', 'page', 'unplaced']) next[key] = sign[key];
    else Object.assign(next, {unplaced: true, x: null, y: null, page: null});
    const now = new Date().toISOString(); next.updatedAt = now;
    const onlyProductionChanged=body.original&&sign.proofFile?.id&&next.proofFile?.id===sign.proofFile.id&&
      Object.keys(next).every(key=>key==='productionFile'||key==='updatedAt'||(next[key]??'')===(sign[key]??''));
    collection[collection.indexOf(sign)] = next;
    if(!onlyProductionChanged)project.updatedAt = now;
    await writeProjects(projects); res.json({sign: next, project});
  })));
  app.delete('/api/projects/:id/signs/:signId', wrap(true, async (req, res) => locked(async () => {
    const projects = await readProjects(), project = projectFrom(projects, req.params.id);
    const {sign, collection} = findSign(project, req.params.signId);
    collection.splice(collection.indexOf(sign), 1); project.updatedAt = new Date().toISOString();
    // Never delete original bytes: historical proofs/orders may refer to them.
    await writeProjects(projects); res.json({project});
  })));
  app.get('/api/projects/:id/signs/:signId/original', wrap(false, async (req, res) => {
    const project = projectFrom(await readProjects(), req.params.id), {sign} = findSign(project, req.params.signId);
    if (sign.kind !== 'svg'||!sign.productionFile?.id) problem(404, 'Skylten saknar eget produktionsoriginal.');
    const pdf=sign.productionFile?.mime==='application/pdf';
    const asset = pdf?await fileStore.read(sign.productionFile.id):await store.read(sign.productionFile?.id);
    res.set({'Content-Type': asset.mime, 'Content-Disposition': `attachment; filename="skyltoriginal.${pdf?'pdf':'svg'}"; filename*=UTF-8''` + encodeURIComponent(asset.name), 'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox"}).send(pdf?asset.bytes:asset.svg);
  }));
  app.get('/api/projects/:id/signs/:signId/preview', wrap(false, async (req,res)=>{
    const project=projectFrom(await readProjects(),req.params.id),{sign}=findSign(project,req.params.signId);
    if(sign.kind!=='svg')problem(404,'Skylten saknar korrekturbild.');
    let asset;
    if(sign.proofFile)asset=await fileStore.read(sign.proofFile.id);
    else if(sign.productionFile?.id&&sign.productionFile.mime!=='application/pdf'){
      const original=await store.read(sign.productionFile?.id);asset={...original,bytes:Buffer.from(original.svg)};
    }else problem(404,'Ladda upp en separat korrekturbild för denna skylt.');
    res.set({'Content-Type':asset.mime,'Content-Disposition':"attachment; filename=\"korrekturbild\"; filename*=UTF-8''"+encodeURIComponent(asset.name),'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff','Content-Security-Policy':"default-src 'none'; style-src 'unsafe-inline'; sandbox"}).send(asset.bytes);
  }));
  return {store,fileStore};
}
module.exports = {projectSigns, findSign, signDetails, installProjectSigns};
