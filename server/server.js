const {installSignArtwork}=require('./signArtwork');
const {installProfileArticles}=require('../src/data/profileSigns');
const {installOutdoorOtArticle}=require('../src/data/outdoorOtArticle');
const {installHangingCategoryFamily}=require('../src/data/hangingCategoryFamily');
const {installAdditionalHangingArticles}=require('../src/data/additionalHangingArticles');
const {installThreePanelDoorArticles}=require('./threePanelDoorArticles');
const {buildProjectOrderCart}=require('./projectOrderItems');
const {installProjectOrders,projectOrderProof}=require('./projectOrders');
const {installProjectOrderFiles,withProjectProductionArtwork}=require('./projectOrderFiles');
const {installBraLivNameBadges}=require('../src/data/braLivNameBadges');
const {installDirectionArticles}=require('../src/data/directionSigns');
const {buildOrderConfirmationEmail}=require('./orderConfirmationEmail');
const {logServerError}=require('./serverLog');
const {requestRateLimit}=require('./requestRateLimit');
const {hashPassword,verifyPassword}=require('./accountPasswords');
const {newVerification,verificationDigest,needsEmailVerification,verificationMailer,RESEND_DELAY}=require('./accountVerification');
const {isRjlEmail,portalOrderEmail,RJL_EMAIL_ERROR}=require('../src/data/portalOrderEmail');
const {buyerOrderVisible}=require('../src/data/buyerOrders');
const {installHangingSignPlotter}=require('./hangingSignPlotter');
const {installArticleProduction,snapshotProductionFiles}=require('./articleProduction');
const {installDibondSymbols}=require('./dibondSymbols');
const {validateAttachments,createOrderAttachments}=require('./orderAttachments');
const {purchaserEmail,orderBelongsToUser,purchaserAccountId,getOrderOwner}=require('../src/data/orderOwnership');
const {withoutBuyerSignHistory}=require('./projectSignChanges');
const {installDoorAccessories}=require('../src/data/doorAccessories');
const {installHangingTextAccessories}=require('../src/data/hangingTextAccessories');
const {installSalesUnits}=require("../src/data/salesUnits");
const {installParkingPole}=require('../src/data/parkingPole');
const {installRoadSupplement,installYellowRoadSupplement,installRoadSupplementSizes}=require('../src/data/roadSupplement');
const {installRoadSignArticles}=require('../src/data/roadSignModels');
const {installParkingProducts}=require("../src/data/parkingSign");
const {installCustomDecalArticles}=require("../src/data/customDecalArticles");
const {installDibondArticles}=require("../src/data/dibondArticles");
const {installOutdoorArticles}=require("../src/data/outdoorBusinessSigns");
const {installAcrylicArticle}=require("../src/data/acrylicPocket");
const {installAluminiumArticles}=require("../src/data/aluminiumArticles");
const {installVinylText}=require('../src/data/vinylText');
const {installHangingWhiteThumbnail}=require('../src/data/hangingWhiteThumbnail');
const {installNameBadge0207Thumbnail}=require('../src/data/nameBadge0207Thumbnail');
const {guestCatalog,guestCanOrder}=require('../src/data/catalogAccess');
const {hasProofOnlyItems}=require('../src/data/catalogVisibility');
const {isBadgeOrder,isBadgeItem,splitBadgeOrder,normalizeBadgeDelivery,badgeCheckoutErrors}=require('../src/data/badgeProduction');
const {attachBadgeProduction}=require('./badgeProduction');
const {attachOTBoards} = require("./otBoards");
const {priceCheckoutCart,CheckoutPricingError} = require("./checkoutPricing");
const {canRead,canOpenPage} = require("../src/data/permissions");
const {installHomepageNotice} = require("./homepageNotice");
const {normalizeHomepageImages} = require("./homepageImages");
const express = require("express");
const {installHttpSecurity} = require('./httpSecurity');
const { installProfessionProducts } = require("../src/data/professionProducts");
const { installNameBadge0201 } = require("../src/data/nameBadge0201");
const path = require("path");
const crypto = require("crypto");
const { groupProjectOrderItems, buildProjectOrderItems } = require("./projectOrderGrouping");
const { BlobServiceClient } = require("@azure/storage-blob");
const { EmailClient } = require("@azure/communication-email");

const app = express();
const PORT = process.env.PORT || 8080;
const developmentMode = process.argv.includes('--development') && process.env.NODE_ENV !== 'production';

const trustedProxies = process.env.JSF_TRUSTED_PROXIES?.split(',').map(value => value.trim()).filter(Boolean);
if (trustedProxies?.length) app.set('trust proxy', trustedProxies);

installHttpSecurity(app,{development:developmentMode});
app.post('/api/orders', requestRateLimit({
  limit:30, windowMs:10 * 60 * 1000,
  message:'För många försök att skicka en beställning. Vänta en stund och försök igen.',
}));
const loginWindowMs = 15 * 60 * 1000;
const loginLimitMessage = 'För många inloggningsförsök. Vänta en stund och försök igen.';
app.post('/api/account/login', requestRateLimit({limit:60,windowMs:loginWindowMs,message:loginLimitMessage}));
const verificationPaths = ['/api/account/register','/api/account/resend-verification','/api/account/verify-email'];
app.post(verificationPaths, requestRateLimit({limit:30,windowMs:loginWindowMs,message:'För många försök att verifiera e-postadressen. Vänta en stund och försök igen.'}));
app.post(['/api/account/login','/api/account/change-password',...verificationPaths], express.json({limit:'16kb'}));
app.use(express.json({ limit: "35mb" }));

function asyncRoute(handler) {
  return (req, res, next) => handler(req, res, next).catch(next);
}

app.get("/api/health", (_req, res) => res.set("Cache-Control","no-store").json({
  ok:true, service:"jsf-flow-api", localStorage:useDevStorage
}));

const pdfAssets = path.dirname(require.resolve("pdfjs-dist/package.json"));
const pdfVersion = require("pdfjs-dist/package.json").version;
for (const folder of ["cmaps","iccs","standard_fonts","wasm"]) {
  app.use(`/api/pdf-assets/${pdfVersion}/${folder}`,express.static(path.join(pdfAssets,folder),{
    index:false, redirect:false, immutable:true, maxAge:"1y"
  }));
}

const connectionString = process.env.AZURE_STORAGE_CONNECTION_STRING?.trim();
const useDevStorage = !connectionString && developmentMode;
if (!connectionString && !useDevStorage) {
  throw new Error("AZURE_STORAGE_CONNECTION_STRING saknas. JSF Flow kräver Azure Blob Storage.");
}
const storage = useDevStorage
  ? require("./devBlobStorage").createDevBlobStorage()
  : BlobServiceClient.fromConnectionString(connectionString).getContainerClient("orders");
if (useDevStorage) {
  app.use("/api", (req, res, next) => {
    const forwarded = req.headers["x-forwarded-for"]?.split(",").at(-1).trim();
    if (forwarded && !["127.0.0.1", "::1", "::ffff:127.0.0.1"].includes(forwarded)) {
      return res.status(403).json({message:"Testläget kan bara användas från den här datorn."});
    }
    next();
  });
}
let storageReady;
async function projectsBlob(name) {
  storageReady ||= storage.createIfNotExists().catch(error => {
    storageReady = undefined;
    throw error;
  });
  await storageReady;
  return storage.getBlockBlobClient(name);
}

async function readBlobJson(name, fallback) {
  const blob = await projectsBlob(name);
  try {
    return JSON.parse((await blob.downloadToBuffer()).toString("utf8"));
  } catch (error) {
    if (error.code === "BlobNotFound" || error.details?.errorCode === "BlobNotFound") return fallback;
    throw error;
  }
}

async function writeBlobJson(name, value, conditions) {
  const blob = await projectsBlob(name);
  await blob.uploadData(Buffer.from(JSON.stringify(value, null, 2)), {
    blobHTTPHeaders: {blobContentType: "application/json"},
    ...(conditions && {conditions}),
  });
}

async function readStoredOrders() {
  return readBlobJson("orders.json", []);
}

async function prepareOrderParts(order, existing, childId=crypto.randomUUID()) {
  for(const item of order.cart||[])await signArtworkStore.validate(item);
  const parts=splitBadgeOrder({...order,badgeChildId:childId});
  for(const part of parts){
    delete part.badgeChildId;
    if(isBadgeOrder(part) && !part.orderNumber)part.orderNumber=await getNextOrderNumber([...existing,...parts.filter(p=>p!==part)],`order:${part.id}`);
    if(parts.length>1)part.relatedOrderIds=parts.filter(p=>p!==part).map(p=>p.id);
  }
  return parts;
}
async function readOrders() {
  return normalizeOrders(await readStoredOrders());
}

async function normalizeOrders(stored) {
  const result=[];
  for(const order of stored){
    // Older unapproved mixed submissions are separated with stable IDs.
    if(!order.workflow && ["väntar_godkännande","behöver_kompletteras","ny"].includes(order.status)){
      result.push(...await prepareOrderParts(order,[...stored,...result],order.id+"-badges"));
    }else if(isBadgeOrder(order)) result.push({...order,workflow:"badge-production",status:order.status==="skickad"?"levererad":order.status==="godkänd"?"ny":order.status});
    else result.push(order);
  }
  return result;
}

// Stored with the order so updates remain available after logout/restart.
function addOrderStatusNotification(previous, next) {
  if ((!purchaserEmail(next) && !next.accountUserId) || previous.status === next.status || !["godkänd", "levererad"].includes(next.status)) return;
  next.statusNotifications = [...(previous.statusNotifications || []), {
    id: crypto.randomUUID(), status: next.status, previousStatus: previous.status,
    createdAt: new Date().toISOString(), readAt: null,
  }];
}

class OrderWriteConflict extends Error {
  constructor() {
    super('Orderregistret uppdaterades samtidigt. Uppdatera listan och försök igen.');
    this.status = 409;
  }
}

async function readOrdersForUpdate() {
  const blob = await projectsBlob('orders.json');
  let response;
  try {
    response = await blob.download();
  } catch (error) {
    if (error.code === 'BlobNotFound' || error.details?.errorCode === 'BlobNotFound') {
      return {orders:[],conditions:{ifNoneMatch:'*'}};
    }
    throw error;
  }
  if (!response.etag) throw new Error('Orderregistret saknar ETag.');
  const chunks = [];
  for await (const chunk of response.readableStreamBody) chunks.push(chunk);
  const orders = await normalizeOrders(JSON.parse(Buffer.concat(chunks).toString('utf8')));
  return {orders,conditions:{ifMatch:response.etag}};
}

async function writeOrders(snapshot, orders = snapshot.orders) {
  if (!snapshot.conditions) throw new Error('Orderskrivningen saknar versionsvillkor.');
  try {
    await writeBlobJson('orders.json',orders,snapshot.conditions);
  } catch (error) {
    if (error.statusCode === 412 || error.code === 'BlobAlreadyExists' || error.details?.errorCode === 'BlobAlreadyExists') {
      throw new OrderWriteConflict();
    }
    throw error;
  }
}

async function addNewOrder(order) {
  const childId = crypto.randomUUID();
  for (let attempt = 0; attempt < 5; attempt++) {
    const snapshot = await readOrdersForUpdate();
    const {orders} = snapshot;
    const parts = await prepareOrderParts({...order,submissionNumber:getNextSubmissionNumber(orders)},orders,childId);
    if (order.source === 'manual') parts.forEach(part => addOrderStatusNotification({status:null},part));
    orders.unshift(...parts);
    try {
      await writeOrders(snapshot);
      return parts;
    } catch (error) {
      if (!(error instanceof OrderWriteConflict) || attempt === 4) throw error;
    }
  }
}

const CATALOG_BLOB_NAME = "catalog-v2.json";
const catalogSeed = require("./catalog.seed.json");

function seedCatalogProducts(catalog) {
  const existing=installProfileArticles(installOutdoorOtArticle(installDirectionArticles(installOutdoorArticles(installAcrylicArticle(installCustomDecalArticles(installDibondArticles(installAluminiumArticles(installSalesUnits(installParkingProducts(catalog))))))))));
  const updated=installBraLivNameBadges(installNameBadge0207Thumbnail(installHangingWhiteThumbnail(installVinylText(installHangingTextAccessories(installDoorAccessories(installProfessionProducts(installNameBadge0201(existing))))))));
  const withPanels=installParkingPole(installRoadSupplementSizes(installYellowRoadSupplement(installRoadSupplement(installRoadSignArticles(installHangingCategoryFamily(installAdditionalHangingArticles(installThreePanelDoorArticles(updated))))))));
  return withPanels;
}

async function readCatalog() {
  const catalog = await readBlobJson(CATALOG_BLOB_NAME, null);
  if (catalog !== null) return catalog;
  // Only initialize an empty store. A concurrent import or first request wins.
  try {
    return await writeCatalog(seedCatalogProducts(structuredClone(catalogSeed)), {ifNoneMatch:"*"});
  } catch (error) {
    if (error.statusCode !== 412 && error.code !== "BlobAlreadyExists") throw error;
    return readBlobJson(CATALOG_BLOB_NAME, null);
  }
}

async function writeCatalog(catalog, conditions) {
  const normalized = {
    homepageImages: normalizeHomepageImages(catalog?.homepageImages),
    productUpdates: Array.isArray(catalog?.productUpdates) ? catalog.productUpdates : [],
    version: Number(catalog?.version) || 2,
    updatedAt: new Date().toISOString(),
    categories: Array.isArray(catalog?.categories) ? catalog.categories : [],
    articles: Array.isArray(catalog?.articles) ? catalog.articles : [],
  };
  await writeBlobJson(CATALOG_BLOB_NAME, normalized, conditions);
  return normalized;
}

const {createOrderNumbers}=require('./orderNumbers');
const orderNumbers=createOrderNumbers({directory:__dirname,blobFor:projectsBlob,readOrders:readStoredOrders});

async function getNextOrderNumber(orders,key){return orderNumbers.reserve(key,orders);}
async function reserveProjectOrderNumber(project){
  if(project.orderId){const order=(await readStoredOrders()).find(order=>String(order.id)===String(project.orderId));if(order?.orderNumber)return order.orderNumber;}
  return orderNumbers.reserve(`project:${project.id}`);
}

function getNextSubmissionNumber(orders) {
  const prefix = "BEST-";
  let highestNumber = 10000;
  for (const order of orders) {
    if (!order || typeof order.submissionNumber !== "string") continue;
    if (!order.submissionNumber.startsWith(prefix)) continue;
    const parsed = parseInt(order.submissionNumber.replace(prefix, ""), 10);
    if (Number.isFinite(parsed) && parsed > highestNumber) highestNumber = parsed;
  }
  return `${prefix}${highestNumber + 1}`;
}


// Kontoansökningar och konton. Lösenord sparas enbart som scrypt-hash.
const sessions = new Map();
async function readUsers() {
  return readBlobJson("users.json", []);
}
async function updateUsers(change) {
  const blob = await projectsBlob('users.json');
  for (let attempt = 0; attempt < 4; attempt++) {
    let users = [], conditions = {ifNoneMatch:'*'};
    try {
      const response = await blob.download();
      const chunks = [];
      for await (const chunk of response.readableStreamBody) chunks.push(chunk);
      users = JSON.parse(Buffer.concat(chunks).toString('utf8'));
      conditions = {ifMatch:response.etag};
    } catch (error) {
      if (error.code !== 'BlobNotFound' && error.details?.errorCode !== 'BlobNotFound') throw error;
    }
    const result = change(users);
    if (!result) return null;
    try {
      await writeBlobJson('users.json',users,conditions);
      return result;
    } catch (error) {
      if (![409,412].includes(error.statusCode) || attempt === 3) throw error;
    }
  }
}

function publicUser(user) {
  const { passwordHash, emailVerification, sessionVersion, ...safe } = user;
  return {...safe,needsEmailVerification:needsEmailVerification(user)};
}

function sessionTokenFromRequest(req) {
  const credential = String(req.headers['x-admin-password'] || '');
  return credential.startsWith('account:') ? credential.slice(8) : String(req.headers.authorization || '').replace(/^Bearer /i,'');
}

function requireAccount(req, res, next) {
  accountSession(req).then(session => {
    if (!session) return res.status(401).json({ message: "Logga in igen." });
    req.accountId = session.id;
    req.sessionVersion = session.sessionVersion;
    next();
  }).catch(next);
}
// Behörighet hämtas från ett godkänt konto, aldrig från ett gammalt administratörslösenord.
async function accountSession(req) {
  const token = sessionTokenFromRequest(req);
  const session = sessions.get(token);
  if (!session || session.expires < Date.now()) return null;
  const user = (await readUsers()).find(u => u.id === session.id);
  if (!user || user.status !== "approved" || needsEmailVerification(user)
    || (user.sessionVersion ?? null) !== session.sessionVersion || sessions.get(token) !== session) return null;
  return { ...session, role: user.role };
}
async function adminAccess(req) {
  return (await accountSession(req))?.role === "admin";
}
const HOMEPAGE_NOTICE_BLOB = "homepage-notice-v1.json";
async function updateHomepageNotice(change) {
  const blob = await projectsBlob(HOMEPAGE_NOTICE_BLOB);
  for (let attempt = 0; attempt < 4; attempt++) {
    let current = null, conditions = {ifNoneMatch:"*"};
    try {
      const response = await blob.download();
      const chunks = [];
      for await (const chunk of response.readableStreamBody) chunks.push(chunk);
      current = JSON.parse(Buffer.concat(chunks).toString("utf8"));
      conditions = {ifMatch:response.etag};
    } catch (error) {
      if (error.code !== "BlobNotFound" && error.details?.errorCode !== "BlobNotFound") throw error;
    }
    const next = change(current);
    if (!next) return null;
    try {
      await writeBlobJson(HOMEPAGE_NOTICE_BLOB,next,conditions);
      return next;
    } catch (error) {
      if (![409,412].includes(error.statusCode) || attempt === 3) throw error;
    }
  }
}

installHomepageNotice(app, {
  asyncRoute,
  canEdit: adminAccess,
  read: () => readBlobJson(HOMEPAGE_NOTICE_BLOB, null),
  update: updateHomepageNotice,
});
async function readAccess(req) {
  return canRead((await accountSession(req))?.role);
}
async function staffAccess(req) {
  return ["admin", "personal"].includes((await accountSession(req))?.role);
}
const verificationResponse = 'Om en verifieringslänk kan skickas får du den via e-post. Kontrollera även skräpposten.';
const unavailableVerification = 'Verifieringsmejl kan inte skickas just nu. Försök igen senare.';
function normalizedAccountEmail(value) {
  return typeof value === 'string' ? value.trim().toLowerCase() : '';
}
function validAccountEmail(email) {
  return email.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
}
function deliverVerification(mail,address,token) {
  void mail(address,token).catch(error => logServerError('Kunde inte skicka verifieringsmejl:',error));
}
app.post('/api/account/register', asyncRoute(async (req,res) => {
  const {firstName,lastName,phone,organization,department} = req.body || {};
  const email = normalizedAccountEmail(req.body?.email);
  if (!validAccountEmail(email) || ![firstName,lastName,organization].every(value => typeof value === 'string' && value.trim() && value.length <= 200)) {
    return res.status(400).json({message:'Fyll i namn, e-postadress och organisation.'});
  }
  const mail = verificationMailer();
  if (!mail) return res.status(503).json({message:unavailableVerification});
  const {token,record} = newVerification();
  const user = {id:crypto.randomUUID(),firstName:firstName.trim(),lastName:lastName.trim(),email,phone:String(phone || '').trim().slice(0,200),organization:organization.trim(),department:String(department || '').trim().slice(0,200),role:'bestallare',status:'pending',createdAt:new Date().toISOString(),emailVerificationRequired:true,emailVerification:record};
  const created = await updateUsers(users => {
    if (users.some(account => normalizedAccountEmail(account.email) === email)) return null;
    users.push(user);
    return true;
  });
  res.set('Cache-Control','no-store').status(202).json({message:verificationResponse});
  if (created) deliverVerification(mail,email,token);
}));

app.post('/api/account/resend-verification', asyncRoute(async (req,res) => {
  const email = normalizedAccountEmail(req.body?.email);
  if (!validAccountEmail(email)) return res.status(400).json({message:'Ange en giltig e-postadress.'});
  const mail = verificationMailer();
  if (!mail) return res.status(503).json({message:unavailableVerification});
  const {token,record} = newVerification();
  const updated = await updateUsers(users => {
    const user = users.find(account => normalizedAccountEmail(account.email) === email);
    if (!user || user.status === 'rejected' || !needsEmailVerification(user) || record.issuedAt - (user.emailVerification?.issuedAt ?? 0) < RESEND_DELAY) return null;
    user.emailVerificationRequired = true;
    user.emailVerification = record;
    return true;
  });
  res.set('Cache-Control','no-store').status(202).json({message:verificationResponse});
  if (updated) deliverVerification(mail,email,token);
}));

app.post('/api/account/verify-email', asyncRoute(async (req,res) => {
  const {token,password} = req.body || {};
  const tokenHash = verificationDigest(token);
  const invalidLink = 'Länken är ogiltig eller har gått ut. Be om en ny verifieringslänk.';
  const matches = user => user?.status !== 'rejected' && !user?.emailVerifiedAt && user?.emailVerification?.digest === tokenHash && user.emailVerification.expiresAt > Date.now();
  res.set('Cache-Control','no-store');
  if (!tokenHash || !(await readUsers()).some(matches)) return res.status(400).json({message:invalidLink});
  if (typeof password !== 'string' || password.length < 12 || password.length > 128) {
    return res.status(400).json({message:'Lösenordet måste vara 12–128 tecken.'});
  }
  const passwordHash = await hashPassword(password);
  const verified = await updateUsers(users => {
    const user = users.find(matches);
    if (!user) return null;
    user.passwordHash = passwordHash;
    user.emailVerifiedAt = new Date().toISOString();
    delete user.emailVerification;
    return true;
  });
  if (!verified) return res.status(400).json({message:invalidLink});
  return res.json({message:'E-postadressen är bekräftad. Du kan logga in när en administratör har godkänt kontot.'});
}));
const limitAccountLogin = requestRateLimit({
  limit:10, windowMs:loginWindowMs, message:loginLimitMessage,
  key:req => crypto.createHash('sha256').update(req.loginEmail).digest('hex'),
});
app.post("/api/account/login", (req, res, next) => {
  const {email, password} = req.body || {};
  req.loginEmail = typeof email === 'string' ? email.trim().toLowerCase() : '';
  if (!req.loginEmail || req.loginEmail.length > 254 || typeof password !== 'string' || !password || password.length > 128) {
    return res.status(401).json({message:'Fel e-postadress eller lösenord.'});
  }
  next();
}, limitAccountLogin, asyncRoute(async (req, res) => {
  try {
    const users = await readUsers();
    const user = users.find(u => u.email === req.loginEmail);
    if (!await verifyPassword(req.body.password, user?.passwordHash)) return res.status(401).json({ message: "Fel e-postadress eller lösenord." });
    if (needsEmailVerification(user)) return res.status(403).json({message:'Bekräfta först din e-postadress via verifieringsmejlet.'});
    if (user.status !== "approved") return res.status(403).json({ message: user.status === "rejected" ? "Kontot har inte godkänts." : "Kontot väntar på godkännande." });
    const token = crypto.randomBytes(32).toString("hex");
    sessions.set(token, { id: user.id, role: user.role, status: user.status, sessionVersion:user.sessionVersion ?? null, expires: Date.now() + 8 * 60 * 60 * 1000 });
    return res.json({ token, user: publicUser(user) });
  } catch (error) { logServerError('Inloggningen misslyckades:',error); return res.status(500).json({ message: "Inloggningen misslyckades." }); }
}));
app.get("/api/account/me", requireAccount, asyncRoute(async (req, res) => {
  try {
    const user = (await readUsers()).find(u => u.id === req.accountId && u.status === "approved");
    if (!user) return res.status(403).json({ message: "Kontot är inte aktivt." });
    return res.json({ user: publicUser(user) });
  } catch { return res.status(500).json({ message: "Kunde inte läsa kontot." }); }
}));
app.patch("/api/account/me", requireAccount, asyncRoute(async (req, res) => {
  try {
    const fields = ["firstName", "lastName", "phone", "organization", "department"];
    const patch = {};
    for (const key of fields) {
      if (Object.prototype.hasOwnProperty.call(req.body || {}, key)) {
        if (typeof req.body[key] !== "string" || req.body[key].length > 200) return res.status(400).json({ message: "Ogiltiga profiluppgifter." });
        patch[key] = req.body[key].trim();
      }
    }
    if (!patch.firstName && Object.prototype.hasOwnProperty.call(patch, "firstName")) return res.status(400).json({ message: "Förnamn krävs." });
    if (!patch.lastName && Object.prototype.hasOwnProperty.call(patch, "lastName")) return res.status(400).json({ message: "Efternamn krävs." });
    if (!patch.organization && Object.prototype.hasOwnProperty.call(patch, "organization")) return res.status(400).json({ message: "Organisation krävs." });
    const user = await updateUsers(users => {
      const current = users.find(u => u.id === req.accountId && u.status === 'approved' && !needsEmailVerification(u));
      if (!current) return null;
      return Object.assign(current,patch,{updatedAt:new Date().toISOString()});
    });
    if (!user) return res.status(403).json({ message: "Kontot är inte aktivt." });
    return res.json({ user: publicUser(user) });
  } catch (error) { logServerError('Kunde inte spara profiluppgifterna:',error); return res.status(500).json({ message: "Kunde inte spara profiluppgifterna." }); }
}));
app.post("/api/account/change-password", requireAccount, asyncRoute(async (req, res) => {
  try {
    const { currentPassword, newPassword } = req.body || {};
    if (typeof newPassword !== "string" || newPassword.length < 12 || newPassword.length > 128) return res.status(400).json({ message: "Nytt lösenord måste vara 12–128 tecken." });
    const current = (await readUsers()).find(u => u.id === req.accountId && u.status === "approved");
    if (current && (current.sessionVersion ?? null) !== req.sessionVersion) return res.status(401).json({message:'Logga in igen.'});
    if (!current || !await verifyPassword(String(currentPassword || ""), current.passwordHash)) return res.status(403).json({ message: "Nuvarande lösenord stämmer inte." });
    const passwordHash = await hashPassword(newPassword);
    const sessionVersion = crypto.randomUUID();
    const changed = await updateUsers(users => {
      const user = users.find(u => u.id === req.accountId && u.status === 'approved' && !needsEmailVerification(u));
      if (!user || user.passwordHash !== current.passwordHash || (user.sessionVersion ?? null) !== req.sessionVersion) return null;
      user.passwordHash = passwordHash;
      user.sessionVersion = sessionVersion;
      return true;
    });
    if (!changed) return res.status(409).json({message:"Kontot har ändrats. Försök igen."});
    const currentToken = sessionTokenFromRequest(req);
    for (const [token,session] of sessions) {
      if (session.id !== req.accountId || session.sessionVersion === sessionVersion) continue;
      if (token === currentToken) session.sessionVersion = sessionVersion;
      else sessions.delete(token);
    }
    return res.json({ message: "Lösenordet har ändrats. Övriga sessioner har loggats ut." });
  } catch (error) { logServerError('Kunde inte ändra lösenord:',error); return res.status(500).json({ message: "Kunde inte ändra lösenord." }); }
}));
app.get("/api/account/orders", requireAccount, asyncRoute(async (req, res) => {
  try {
    const user = (await readUsers()).find(u => u.id === req.accountId && u.status === "approved");
    if (!user) return res.status(403).json({ message: "Kontot är inte aktivt." });
    const allOrders = (await readOrders()).filter(order => user.role !== 'bestallare' || buyerOrderVisible(order));
    const showAll = req.query?.scope === "all";
    const orders = (showAll ? allOrders : allOrders.filter(order => orderBelongsToUser(order,user))).map(order => {
      const { statusNotifications, ...sharedOrder } = order;
      return {...sharedOrder,orderedBy:getOrderOwner(order)};
    });
    res.setHeader("Cache-Control", "no-store");
    return res.json({ orders });
  } catch { return res.status(500).json({ message: "Kunde inte läsa beställningar." }); }
}));
let projectProofApprovals;
app.get('/api/account/orders/:id/proof', requireAccount, asyncRoute(async (req, res) => {
  const user = (await readUsers()).find(user => user.id === req.accountId && user.status === 'approved');
  if (!user) return res.status(403).json({message: 'Kontot är inte aktivt.'});
  const order = (await readOrders()).find(order => String(order.id) === req.params.id &&
    (user.role !== 'bestallare' || (buyerOrderVisible(order) && orderBelongsToUser(order,user))));
  if (order?.source === 'project' && order.projectId) {
    const proofs = await readProjectProofs();
    const link = projectOrderProof(order, proofs);
    const pdf = link && await projectProofApprovals.orderPdf(link, order, user, proofs);
    if (pdf) {
      return res.set({'Content-Type':'application/pdf','Content-Disposition':`inline; filename="${pdf.filename}"`,'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}).send(pdf.bytes);
    }
  }
  return res.status(404).json({message: 'Ordern saknar en tillgänglig korrektur-PDF.'});
}));
function visibleAccountNotification(event, now = Date.now()) {
  if (event.dismissedAt || !["godkänd", "levererad"].includes(event.status)) return false;
  if (!event.readAt) return true;
  const readTime = Date.parse(event.readAt);
  const lastRead = Number.isFinite(readTime) ? readTime : Date.parse(event.createdAt);
  return lastRead >= now - 30 * 24 * 60 * 60 * 1000;
}
app.get("/api/account/notifications", requireAccount, asyncRoute(async (req, res) => {
  try {
    const user=(await readUsers()).find(user=>user.id===req.accountId);
    const orders = (await readOrders()).filter(order => orderBelongsToUser(order,user) && (user.role !== 'bestallare' || buyerOrderVisible(order)));
    const notifications = orders.flatMap(order => (order.statusNotifications || []).filter(event => visibleAccountNotification(event)).map(event => ({
      ...event, orderId: order.id, orderNumber: order.orderNumber || order.submissionNumber,
    }))).sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)));
    res.setHeader("Cache-Control", "no-store");
    const projectEvents=await projectProofApprovals.notificationsFor(user);
    return res.json({ notifications:[...notifications,...projectEvents].sort((a,b)=>String(b.createdAt).localeCompare(String(a.createdAt))), orders });
  } catch { return res.status(500).json({ message: "Kunde inte hämta notiser." }); }
}));
app.post("/api/account/notifications/clear-read", requireAccount, asyncRoute(async (req, res) => {
  try {
    const snapshot = await readOrdersForUpdate();
    const {orders} = snapshot;
    const clearedIds = [];
    const now = new Date().toISOString();
    const user=(await readUsers()).find(user=>user.id===req.accountId);
    orders.filter(order => orderBelongsToUser(order,user) && (user.role !== 'bestallare' || buyerOrderVisible(order))).forEach(order => {
      (order.statusNotifications || []).forEach(event => {
        if (event.readAt && !event.dismissedAt) { event.dismissedAt = now; clearedIds.push(event.id); }
      });
    });
    if (clearedIds.length) await writeOrders(snapshot);
    clearedIds.push(...await projectProofApprovals.clearRead(user));
    return res.json({ success: true, clearedIds });
  } catch (error) {
    if (error instanceof OrderWriteConflict) throw error;
    return res.status(500).json({ message: "Kunde inte rensa lästa notiser." });
  }
}));
app.patch("/api/account/notifications/:id/read", requireAccount, asyncRoute(async (req, res) => {
  try {
    if(req.params.id.startsWith('proof-event-')){
      const user=(await readUsers()).find(user=>user.id===req.accountId);
      const event=await projectProofApprovals.markRead(user,req.params.id);
      return event?res.json({success:true,notification:event}):res.status(404).json({message:'Notisen hittades inte.'});
    }
    const snapshot = await readOrdersForUpdate();
    const {orders} = snapshot;
    const user=(await readUsers()).find(user=>user.id===req.accountId);
    const order = orders.find(order => orderBelongsToUser(order,user) && (user.role !== 'bestallare' || buyerOrderVisible(order)) && (order.statusNotifications || []).some(event => event.id === req.params.id));
    if (!order) return res.status(404).json({ message: "Notisen hittades inte." });
    const event = order.statusNotifications.find(event => event.id === req.params.id);
    event.readAt = event.readAt || new Date().toISOString();
    await writeOrders(snapshot);
    return res.json({ success: true, notification: event });
  } catch (error) {
    if (error instanceof OrderWriteConflict) throw error;
    return res.status(500).json({ message: "Kunde inte markera notisen som läst." });
  }
}));
app.post("/api/account/logout", requireAccount, (req, res) => {
  sessions.delete(sessionTokenFromRequest(req));
  res.json({ success: true });
});
app.get("/api/admin/users", asyncRoute(async (req, res) => {
  if (!(await adminAccess(req))) return res.status(403).json({ message: "Åtkomst nekad." });
  try { return res.json({ users: (await readUsers()).map(publicUser) }); }
  catch { return res.status(500).json({ message: "Kunde inte läsa användare." }); }
}));
app.patch("/api/admin/users/:id", asyncRoute(async (req, res) => {
  if (!(await adminAccess(req))) return res.status(403).json({ message: "Åtkomst nekad." });
  const { status, role } = req.body || {};
  if ((status && !["approved", "rejected", "pending"].includes(status)) || (role && !["bestallare", "personal", "admin"].includes(role)))
    return res.status(400).json({ message: "Ogiltig status eller roll." });
  try {
    let verificationRequired;
    const user = await updateUsers(users => {
      const current = users.find(u => u.id === req.params.id);
      verificationRequired = Boolean(current && status === 'approved' && needsEmailVerification(current));
      if (!current || verificationRequired) return null;
      if (current.status === 'pending' && !current.emailVerifiedAt) current.emailVerificationRequired = true;
      if (status) current.status = status;
      if (role) current.role = role;
      return current;
    });
    if (verificationRequired) return res.status(409).json({message:'Användaren måste bekräfta sin e-postadress innan kontot kan aktiveras.'});
    if (!user) return res.status(404).json({ message: "Användaren hittades inte." });
    for (const session of sessions.values()) {
      if (session.id === user.id) { session.role = user.role; session.status = user.status; }
    }
    return res.json({ user: publicUser(user) });
  } catch { return res.status(500).json({ message: "Kunde inte uppdatera användaren." }); }
}));

// Publikt artikelregister. Beställningsportalen läser alltid härifrån.
app.get("/api/catalog", asyncRoute(async (req, res) => {
  try {
    const catalog = await readCatalog();
    res.set('Cache-Control','private, no-store');
    res.vary(['Authorization','x-admin-password']);
    if (!(await accountSession(req))) {
      if(req.headers.authorization || req.headers["x-admin-password"])
        return res.status(401).json({message:"Logga in igen för att hämta hela artikelregistret."});
      return res.json(guestCatalog(catalog));
    }
    // Elevator variants are resolved from the saved drawing library, not published copies.
    const [drawings, hangingSymbols, doorSymbols] = await Promise.all([
      readDrawingLibrary(), readBlobJson("hanging-sign-symbols-v1.json", null), readBlobJson("door-sign-symbols-v1.json", null)
    ]);
    catalog.signSymbols = {hanging:hangingSymbols, door:doorSymbols};
    return res.json(attachOTBoards(attachElevatorBoards(catalog,drawings),drawings));
  } catch (error) {
    logServerError("Fel vid läsning av artikelregister:", error);
    return res.status(500).json({ message: "Kunde inte läsa artikelregistret." });
  }
}));

function attachElevatorBoards(catalog,drawings) {
    const folders=drawings.folders||[];
    const articleByNumber = new Map((catalog.articles||[]).map(article=>[String(article.articleNumber||"").trim(),article]));
    const variants=[];
    for (const item of drawings.items||[]) {
      if(item.type!=="elevator")continue;
      const names=[];let folder=folders.find(f=>f.id===item.folderId);const seen=new Set();
      while(folder&&!seen.has(folder.id)){seen.add(folder.id);names.unshift(folder.name);folder=folders.find(f=>f.id===folder.parentId);}
      const completeNumber=String(item.completeArticleNumber||"").trim();
      const printNumber=String(item.printArticleNumber||item.articleNumber||"").trim();
      variants.push({id:item.id,name:item.name,location:names.join(" / "),board:item.board,floorCopies:item.floorCopies??1,cabinCopies:item.cabinCopies??0,
        options:{complete:completeNumber?{articleNumber:completeNumber,articleId:articleByNumber.get(completeNumber)?.id,articleName:articleByNumber.get(completeNumber)?.name,unitPrice:Number(articleByNumber.get(completeNumber)?.unitPrice)||0}:null,
        print:printNumber?{articleNumber:printNumber,articleId:articleByNumber.get(printNumber)?.id,articleName:articleByNumber.get(printNumber)?.name,unitPrice:Number(articleByNumber.get(printNumber)?.unitPrice)||0}:null}});
    }
    // All lift choices are available regardless of which of the two products opened the configurator.
    for(const article of catalog.articles||[]){
      const number=String(article.articleNumber||"").trim();
      if(!number||!variants.some(v=>v.options.complete?.articleNumber===number||v.options.print?.articleNumber===number))continue;
      article.elevatorBoards=variants;
      article.previewType="elevator_board";
      article.elevatorBoardConfig=variants[0].board;
      article.fields={...(article.fields||{}),quantity:false};
    }
    return catalog;
}

app.put("/api/admin/sign-symbols/:library", asyncRoute(async (req, res) => {
  try {
    if (!await adminAccess(req)) return res.status(401).json({message:"Obehörig"});
    const files = {hanging:"hanging-sign-symbols-v1.json", door:"door-sign-symbols-v1.json"};
    const library = req.params.library;
    if (!Object.hasOwn(files, library)) return res.status(404).json({message:"Symbolbiblioteket hittades inte."});
    const symbols = req.body?.symbols;
    if (!Array.isArray(symbols) || symbols.some(symbol =>
      typeof symbol?.id !== "string" || !symbol.id.trim() ||
      typeof symbol.name !== "string" || !symbol.name.trim() ||
      typeof symbol.image !== "string" || symbol.image.length > 7 * 1024 * 1024 ||
      !(symbol.image === "/symbol-vantrum.svg" || /^data:image\/(?:png|jpeg|webp|svg\+xml);base64,[A-Za-z\d+/=]+$/.test(symbol.image))
    ) || new Set(symbols.map(symbol => symbol.id)).size !== symbols.length) {
      return res.status(400).json({message:"Kontrollera symbolnamn och bilder. Varje bild får vara högst 5 MB."});
    }
    await writeBlobJson(files[library], symbols);
    return res.json({symbols});
  } catch (error) {
    logServerError("Kunde inte spara symbolbiblioteket:", error);
    return res.status(500).json({message:"Kunde inte spara symbolbiblioteket i Azure. Försök igen."});
  }
}));

// Admin sparar hela artikelregistret. Det gör appen till master i stället för koden.
app.put("/api/admin/catalog", asyncRoute(async (req, res) => {
  const password = req.headers["x-admin-password"];
  if (!(await adminAccess(req))) {
    return res.status(401).json({ success: false, message: "Obehörig" });
  }
  try {
    const catalog = await writeCatalog(req.body || {});
    return res.json({ success: true, catalog });
  } catch (error) {
    logServerError("Fel vid sparning av artikelregister:", error);
    return res.status(500).json({ success: false, message: "Kunde inte spara artikelregistret." });
  }
}));

// Projekt sparas separat från ordrar och artikelregister.
const PROJECTS_BLOB = "projects-v1.json";
async function readProjects() {
  return readBlobJson(PROJECTS_BLOB, []);
}
async function writeProjects(projects) {
  await writeBlobJson(PROJECTS_BLOB, projects);
}

const {createProjectFolderStore,installProjectFolders}=require('./projectFolders');
const projectFolders=installProjectFolders(app,{store:createProjectFolderStore({blobFor:projectsBlob,directory:__dirname}),readAccess,adminAccess,readProjects,writeProjects});
const {createProofStore,installProjectProofApprovals}=require('./projectProofApprovals');
const projectProofStore=createProofStore({blobFor:projectsBlob,directory:__dirname});
const readProjectProofs=async()=>(await projectProofStore.readState()).proofs;
projectProofApprovals=installProjectProofApprovals(app,{
  reserveOrderNumber:reserveProjectOrderNumber,store:projectProofStore,accountSession,readUsers,readProjects,readCatalog:readProjectBoardCatalog,getDrawing:projectDrawingSnapshot,assetStorage:{blobFor:projectsBlob,directory:__dirname},
  buildQuote:async(project,catalog)=>{
    const cart=buildProjectOrderCart(project,catalog,{requireProduction:false}),details=getProjectDocumentDetails(project);
    return {orderNumber:`OFF-${project.number||project.id}`,createdAt:new Date().toISOString(),source:'project-quote',projectId:project.id,cart,
      orderTotal:Math.round(cart.reduce((sum,item)=>sum+item.lineTotal,0)*100)/100,currency:'SEK',orderer:getProjectOrderer(project),delivery:{company:project.customer||''},orderDetails:details,...details};
  }
});
// Shared drawing library, stored separately from projects, orders and catalogue.
const { installDrawingLibrary } = require("./drawingLibrary");
const DRAWING_LIBRARY_BLOB = "drawing-library-v1.json";
async function readDrawingLibrary() {
  const data = await readBlobJson(DRAWING_LIBRARY_BLOB, {folders:[], items:[]});
  return {folders:Array.isArray(data.folders)?data.folders:[],items:Array.isArray(data.items)?data.items:[]};
}

async function readProjectBoardCatalog() {
  const [catalog,library] = await Promise.all([readCatalog(), readDrawingLibrary()]);
  return attachOTBoards(catalog,library);
}
const {syncProjectBoardsOnProductionStart} = installDrawingLibrary(app, {
  canAccess: readAccess,
  canEdit: adminAccess,
  canPublish: adminAccess, readCatalog, writeCatalog,
  getProjectDrawing: projectDrawingSnapshot,
  read: readDrawingLibrary,
  write: library => writeBlobJson(DRAWING_LIBRARY_BLOB, library),
});

const projectFields = ["name", "customer", "contact", "phone", "email", "object", "targetPoint", "responsible", "notes", "status", "accountNumber", "customerReference", "projectCode", "managementObject", "property", "building", "floor", "room", "priority", "requestedCompletionDate", "requestedExecutionNote", "purchaserName", "purchaserEmail", "purchaserPhone"];
function cleanProject(body, original = {}) {
  const result = { ...original };
  for (const key of projectFields) if (Object.prototype.hasOwnProperty.call(body, key)) result[key] = String(body[key] ?? "").slice(0, key === "notes" ? 4000 : 250);
  if (!["Planering", "Pågående", "Pausat", "Avslutat"].includes(result.status)) result.status = "Planering";
  if (!["planeringsbar","snarast","datum"].includes(result.priority)) result.priority="planeringsbar";
  if (result.priority!=="datum") result.requestedCompletionDate="";
  return result;
}
function getProjectDocumentDetails(project) {
  return normalizeOrderDetails({orderDetails:{projectName:project.name,
    projectCode:project.projectCode ?? project.number, customerReference:project.customerReference ?? project.number,
    managementObject:project.managementObject ?? project.object,targetPoint:project.targetPoint,
    property:project.property,building:project.building,floor:project.floor,room:project.room,
    priority:project.priority || "planeringsbar",requestedCompletionDate:project.requestedCompletionDate || "",
    requestedExecutionNote:project.requestedExecutionNote ?? ""}});
}
function getProjectOrderer(project) {
  return {purchaserName:project.purchaserName||"",purchaserEmail:project.purchaserEmail||"",purchaserPhone:project.purchaserPhone||"",customer:project.customer || "",ordererName:project.contact || "",ordererEmail:project.email || "",
    ordererPhone:project.phone || "",accountNumber:project.accountNumber || "",messageToSupplier:project.notes || ""};
}
function clearMissingProjectOrderLinks(projects, orders) {
  const orderIds = new Set(orders.map(order => String(order.id)));
  let changed = false;
  for (const project of projects) {
    if (project.orderId && !orderIds.has(String(project.orderId))) {
      delete project.orderId;
      delete project.orderNumber;
      project.updatedAt = new Date().toISOString();
      changed = true;
    }
  }
  return changed;
}
// Buyer edits and the project list share the same project visibility policy.
function canViewProject(account, project) {
  return Boolean(project && canOpenPage(account?.role, 'projects'));
}
app.get("/api/projects", asyncRoute(async (req, res) => {
  const account=await accountSession(req);
  if (!canOpenPage(account?.role,'projects')) return res.status(403).json({ message: "Åtkomst nekad." });
  try {
    const projects = await readProjects();
    if (clearMissingProjectOrderLinks(projects, await readOrders())) await writeProjects(projects);
    const reservations=await orderNumbers.reservations();
    const visibleProjects=projects.filter(project=>canViewProject(account,project));
    res.set("Cache-Control","no-store").json({ projects:visibleProjects.map(project=>({...withoutBuyerSignHistory(project),reservedOrderNumber:reservations[`project:${project.id}`]||project.orderNumber||null})), folders:await projectFolders.readFolders() });
  }
  catch (e) { logServerError('Kunde inte läsa projekt:',e); res.status(500).json({ message: "Kunde inte läsa projekt." }); }
}));
app.post("/api/projects", asyncRoute(async (req, res) => {
  if (!(await adminAccess(req))) return res.status(403).json({ message: "Åtkomst nekad." });
  try {
    if (!String(req.body?.name || "").trim()) return res.status(400).json({ message: "Ange projektnamn." });
    const projects = await readProjects();
    const next = Math.max(1000, ...projects.map(p => Number(String(p.number || "").replace(/\D/g, "")) || 0)) + 1;
    const now = new Date().toISOString();
    const folderId=await projectFolders.validateFolderId(req.body?.folderId);
    const project = { ...cleanProject(req.body), folderId, id: crypto.randomUUID(), number: `PRJ-${next}`, drawings: [], createdAt: now, updatedAt: now };
    projects.unshift(project);
    await writeProjects(projects);
    res.status(201).json({ project });
  } catch (e) { logServerError('Kunde inte skapa projekt:',e); res.status(e.status||500).json({ message:e.status?e.message:"Kunde inte skapa projekt." }); }
}));
app.patch("/api/projects/:id", asyncRoute(async (req, res) => {
  if (!(await adminAccess(req))) return res.status(403).json({ message: "Åtkomst nekad." });
  try {
    const projects = await readProjects();
    const index = projects.findIndex(p => p.id === req.params.id);
    if (index < 0) return res.status(404).json({ message: "Projektet hittades inte." });
    const project = cleanProject(req.body || {}, projects[index]);
    if(Object.hasOwn(req.body||{},"folderId"))project.folderId=await projectFolders.validateFolderId(req.body.folderId);
    if (!project.name.trim()) return res.status(400).json({ message: "Ange projektnamn." });
    // Moving a project changes organization, not the content of a prepared proof.
    if(Object.keys(req.body||{}).length===1&&Object.hasOwn(req.body,"folderId"))project.organizedAt=new Date().toISOString();
    else project.updatedAt = new Date().toISOString();
    projects[index] = project;
    await writeProjects(projects);
    res.json({ project });
  } catch (e) { logServerError('Kunde inte spara projekt:',e); res.status(e.status||500).json({ message:e.status?e.message:"Kunde inte spara projekt." }); }
}));
app.delete("/api/projects/:id", asyncRoute(async (req, res) => {
  if (!(await adminAccess(req))) return res.status(403).json({ message: "Åtkomst nekad." });
  try {
    const projects = await readProjects();
    const remaining = projects.filter(project => project.id !== req.params.id);
    if (remaining.length === projects.length) return res.status(404).json({ message: "Projektet hittades inte." });
    // Orders and imported library drawings are independent snapshots. Keep them,
    // and retain stored PDF assets rather than risking shared file references.
    await writeProjects(remaining);
    res.json({ success: true });
  } catch (e) { logServerError('Kunde inte ta bort projektet:',e); res.status(500).json({ message: "Kunde inte ta bort projektet." }); }
}));
app.post("/api/projects/:id/drawings", asyncRoute(async (req, res) => {
  if (!(await adminAccess(req))) return res.status(403).json({ message: "Åtkomst nekad." });
  try {
    const { name, data } = req.body || {};
    if (typeof data !== "string" || !/^data:application\/pdf;base64,/.test(data)) return res.status(400).json({ message: "Välj en PDF-ritning." });
    const buffer = Buffer.from(data.split(",")[1], "base64");
    if (buffer.length > 20 * 1024 * 1024 || buffer.subarray(0,5).toString() !== "%PDF-") return res.status(400).json({ message: "PDF-filen är ogiltig eller större än 20 MB." });
    const projects = await readProjects();
    const project = projects.find(p => p.id === req.params.id);
    if (!project) return res.status(404).json({ message: "Projektet hittades inte." });
    const drawing = { id: crypto.randomUUID(), name: String(name || "Ritning").slice(0,150), fileName: `${crypto.randomUUID()}.pdf`, uploadedAt: new Date().toISOString(), markers: [] };
    const blob = await projectsBlob(`project-pdfs/${project.id}/${drawing.fileName}`);
    await blob.uploadData(buffer, {blobHTTPHeaders:{blobContentType:"application/pdf"}});

    project.drawings = [...(project.drawings || []), drawing];
    project.updatedAt = new Date().toISOString();
    await writeProjects(projects);
    res.status(201).json({ drawing });
  } catch (e) { logServerError('Kunde inte ladda upp ritningen:',e); res.status(500).json({ message: "Kunde inte ladda upp ritningen." }); }
}));
async function projectDrawingSnapshot(projectId,drawingId) {
  const project=(await readProjects()).find(project=>project.id===projectId);
  const drawing=project?.drawings?.find(drawing=>drawing.id===drawingId);
  if(!drawing)return null;
  const blob=await projectsBlob(`project-pdfs/${project.id}/${drawing.fileName}`);
  const bytes = await blob.downloadToBuffer();

  return {project,drawing,bytes};
}
app.get("/api/projects/:id/drawings/:drawingId/file", asyncRoute(async (req, res) => {
  if (!(await readAccess(req))) return res.status(403).json({ message: "Åtkomst nekad." });
  try {
    const source=await projectDrawingSnapshot(req.params.id,req.params.drawingId);
    if(!source)return res.status(404).json({message:"Ritningen hittades inte."});
    res.set("Content-Type", "application/pdf");
    res.set("Content-Disposition", "inline");
    res.send(source.bytes);
  } catch (e) { logServerError('Kunde inte öppna ritningen:',e); res.status(500).json({ message: "Kunde inte öppna ritningen." }); }
}));

// Skyltmarkeringar: koordinater normaliseras till varje PDF-sida (0..1).
const {markerFields,createUpdateMarkerHandler}=require('./projectMarkerFields');
const {installProjectSigns}=require('./projectSigns');
installProjectSigns(app,{
  readProjects,writeProjects,readCatalog,readAccess,adminAccess,markerFields,blobFor:projectsBlob,directory:__dirname,
  readDrawingPageCount:async(project,drawing)=>{
    const blob=await projectsBlob(`project-pdfs/${project.id}/${drawing.fileName}`);
    const bytes=await blob.downloadToBuffer();
    const {getDocument}=await import('pdfjs-dist/legacy/build/pdf.mjs');
    const task=getDocument({data:new Uint8Array(bytes),disableFontFace:true,useSystemFonts:false,isEvalSupported:false});
    try { return (await task.promise).numPages; }
    finally { await task.destroy(); }
  },
  buyerEditor:async(req,project)=>{
    const session=await accountSession(req);
    if(session?.role!=='bestallare'||!canViewProject(session,project))return null;
    const user=(await readUsers()).find(user=>user.id===session.id&&user.status==='approved'&&user.role==='bestallare');
    if(!user)return null;
    const name=[user.firstName,user.lastName].filter(Boolean).join(' ').trim()||user.email||'Beställare';
    return {id:user.id,name};
  }
});

app.post("/api/projects/:id/drawings/:drawingId/markers", asyncRoute(async (req, res) => {
  if (!(await adminAccess(req))) return res.status(403).json({ message: "Åtkomst nekad." });
  try {
    const projects = await readProjects();
    const project = projects.find(p => p.id === req.params.id);
    const drawing = project?.drawings?.find(d => d.id === req.params.drawingId);
    if (!drawing) return res.status(404).json({ message: "Ritningen hittades inte." });
    const fields = markerFields(req.body || {});
    if (!fields.articleId || (fields.unplaced!==true && (!Number.isFinite(fields.x) || !Number.isFinite(fields.y) || !fields.page))) return res.status(400).json({ message: "Välj artikel och placering." });
    const positions = [...(project.signs||[]),...(project.drawings || []).flatMap(d => d.markers || [])].map(m => Number(String(m.position || "").replace(/\D/g, "")) || 0);
    const number = Math.max(0, ...positions) + 1;
    const marker = { ...fields, id: crypto.randomUUID(), position: `S${String(number).padStart(3, "0")}`, createdAt: new Date().toISOString() };
    drawing.markers = [...(drawing.markers || []), marker];
    project.updatedAt = new Date().toISOString();
    await writeProjects(projects);
    return res.status(201).json({ marker, drawing });
  } catch (e) { logServerError('Kunde inte spara markering:',e); return res.status(400).json({ message: e.message || "Kunde inte spara markering." }); }
}));
app.patch("/api/projects/:id/drawings/:drawingId/markers/:markerId",createUpdateMarkerHandler({adminAccess,readProjects,writeProjects}));

app.delete("/api/projects/:id/drawings/:drawingId/markers/:markerId", asyncRoute(async (req, res) => {
  if (!(await adminAccess(req))) return res.status(403).json({ message: "Åtkomst nekad." });
  try {
    const projects = await readProjects();
    const project = projects.find(p => p.id === req.params.id);
    const drawing = project?.drawings?.find(d => d.id === req.params.drawingId);
    if (!drawing || !(drawing.markers || []).some(m => m.id === req.params.markerId)) return res.status(404).json({ message: "Markeringen hittades inte." });
    drawing.markers = drawing.markers.filter(m => m.id !== req.params.markerId);
    project.updatedAt = new Date().toISOString();
    await writeProjects(projects);
    return res.json({ drawing });
  } catch (e) { logServerError('Kunde inte ta bort markeringen:',e); return res.status(500).json({ message: "Kunde inte ta bort markeringen." }); }
}));

async function readOrdersForProduction(){
  const orders=await readOrders();
  if(!orders.some(order=>order.source==='project'&&order.projectId))return orders;
  const projects=new Map((await readProjects()).map(project=>[String(project.id),project]));
  return orders.map(order=>withProjectProductionArtwork(order,projects.get(String(order.projectId))));
}

app.get("/api/orders", asyncRoute(async (req, res) => {
  const password = req.headers["x-admin-password"];
  if (!(await staffAccess(req))) {
    return res.status(401).json({ success: false, message: "Obehörig" });
  }
  const orders = await readOrdersForProduction();
  const needsProofLookup=order=>order.source==='project'&&order.projectId&&!order.approvedProof;
  if(!orders.some(needsProofLookup))return res.json({success:true,orders});
  const proofs=await readProjectProofs();
  return res.json({success:true,orders:orders.map(order=>needsProofLookup(order)?{...order,approvedProof:projectOrderProof(order,proofs)}:order)});
}));

let productionStatusQueue = Promise.resolve();
function serializeProductionUpdate(handler) {
  return (req, res) => {
    const task = productionStatusQueue.then(() => handler(req, res));
    productionStatusQueue = task.catch(() => {});
    return task.catch(error => {
      if (error.status !== 409) logServerError("Produktionsstatus:", error);
      if (!res.headersSent) res.status(error.status === 409 ? 409 : 500).json({
        success:false,
        message:error.status === 409 ? error.message : "Kunde inte spara produktionsstatus eller uppdatera Ritningar. Försök igen."
      });
    });
  };
}

async function saveProductionStatus(snapshot, index, previousOrder) {
  const order = snapshot.orders[index];
  // An order already in production may still need a drawing sync after a failed attempt.
  const beforeProduction = ['påbörjad','klar'].includes(previousOrder.status) ? {...previousOrder,status:'godkänd'} : previousOrder;
  await syncProjectBoardsOnProductionStart(beforeProduction,order,{validateOnly:true});
  addOrderStatusNotification(previousOrder,order);
  await writeOrders(snapshot);
  try {
    await syncProjectBoardsOnProductionStart(beforeProduction,order);
  } catch (error) {
    logServerError('Ritningssynk:',error);
    throw Object.assign(new Error('Produktionsstatusen sparades. Ritningarna kunde inte uppdateras. Upprepa statusändringen för att försöka igen.'),{status:409});
  }
}

app.patch("/api/orders/:id/department-status", serializeProductionUpdate(async (req, res) => {
  if (!(await staffAccess(req))) return res.status(401).json({ success:false, message:"Obehörig" });
  const { department, status } = req.body || {};
  if (!["Layout", "Produktion", "Montering", "Packning"].includes(department) || !["ej_paborjad", "paborjad", "pausad", "klar"].includes(status)) return res.status(400).json({success:false,message:"Ogiltig avdelning eller status"});
  const snapshot = await readOrdersForUpdate();
  const {orders} = snapshot;
  const index = orders.findIndex(o => String(o.id) === String(req.params.id));
  if (index < 0) return res.status(404).json({success:false,message:"Ordern hittades inte"});
  const order = orders[index];
  if(isBadgeOrder(order)) return res.status(409).json({message:"Brickbeställningar hanteras i den separata kön."});
  const plan = order.productionPlan;
  if (!plan?.departments?.[department]?.enabled) return res.status(400).json({success:false,message:"Avdelningen är inte planerad för ordern"});
  const departments = { ...plan.departments, [department]: { ...plan.departments[department], status } };
  const enabled = Object.values(departments).filter(item => item?.enabled);
  const complete = enabled.length > 0 && enabled.every(item => item.status === "klar");
  const started = enabled.some(item => ["paborjad", "pausad", "klar"].includes(item.status));
  // Delivery is always a separate manual action. Never overwrite delivered orders.
  if (order.status === "levererad") return res.status(409).json({success:false,message:"Återöppna ordern innan avdelningsstatus ändras."});
  const managed = ["godkänd", "påbörjad", "klar"].includes(String(order.status || "").toLowerCase());
  const nextStatus = managed ? (complete ? "klar" : started ? "påbörjad" : "godkänd") : order.status;
  orders[index] = { ...order, status: nextStatus, productionPlan:{ ...plan, departments }, updatedAt:new Date().toISOString() };
  await saveProductionStatus(snapshot, index, order);
  return res.json({success:true,order:orders[index]});
}));

app.patch("/api/orders/:id/status", serializeProductionUpdate(async (req, res) => {
  const password = req.headers["x-admin-password"];
  const { id } = req.params;
  const { status } = req.body;
  if (!(await staffAccess(req))) {
    return res.status(401).json({ success: false, message: "Obehörig" });
  }
  const allowedStatuses = ["ny", "väntar_godkännande", "behöver_kompletteras", "godkänd", "påbörjad", "klar", "skickad", "levererad"];
  if (!allowedStatuses.includes(status)) {
    return res.status(400).json({ success: false, message: "Ogiltig status" });
  }
  const snapshot = await readOrdersForUpdate();
  const {orders} = snapshot;
  const orderIndex = orders.findIndex((order) => order.id === id);
  if (orderIndex === -1) {
    return res.status(404).json({ success: false, message: "Beställningen hittades inte" });
  }
  if (isBadgeOrder(orders[orderIndex])) return res.status(409).json({message:"Ändra status under Namnbrickor & yrkestitlar."});
  if (status === "levererad") {
    const current = orders[orderIndex];
    const departments = Object.values(current.productionPlan?.departments || {}).filter(item => item?.enabled);
    if (!departments.length || !departments.every(item => item.status === "klar")) {
      return res.status(409).json({ success:false, message:"Alla valda avdelningar måste vara klara innan ordern kan levereras." });
    }
  }
  const previousOrder = orders[orderIndex];
  orders[orderIndex] = { ...orders[orderIndex], status, updatedAt:new Date().toISOString(),
    ...(status === "levererad" ? { deliveredAt: new Date().toISOString() } : { deliveredAt: null }) };
  await saveProductionStatus(snapshot, orderIndex, previousOrder);
  return res.json({ success: true, message: "Status uppdaterad", order: orders[orderIndex] });
}));

app.patch("/api/orders/:id/approval", asyncRoute(async (req, res) => {
  const password = req.headers["x-admin-password"];
  const { id } = req.params;
  const { action, productionPlan } = req.body || {};

  if (!(await adminAccess(req))) {
    return res.status(401).json({ success: false, message: "Obehörig" });
  }
  if (!["approve", "needs_info"].includes(action)) {
    return res.status(400).json({ success: false, message: "Ogiltig åtgärd" });
  }

  const snapshot = await readOrdersForUpdate();
  const {orders} = snapshot;
  const orderIndex = orders.findIndex((order) => order.id === id);
  if (orderIndex === -1) {
    return res.status(404).json({ success: false, message: "Beställningen hittades inte" });
  }

  const current = orders[orderIndex];
  if (isBadgeOrder(current)) return res.status(409).json({message:"Brickbeställningar kräver inget godkännande."});
  if (action === "approve") {
    const departments = ["Layout", "Produktion", "Montering", "Packning"];
    const year = Number(productionPlan?.year);
    const entries = productionPlan?.departments;
    const valid = Number.isInteger(year) && year >= 2025 && year <= 2100 && entries && typeof entries === "object"
      && departments.some(name => entries[name]?.enabled)
      && departments.every(name => !entries[name]?.enabled || (Number.isInteger(Number(entries[name]?.week)) && Number(entries[name]?.week) >= 1 && Number(entries[name]?.week) <= 53 && Number.isInteger(Number(entries[name]?.day)) && Number(entries[name]?.day) >= 1 && Number(entries[name]?.day) <= 5))
      && (productionPlan?.deliveryDate || productionPlan?.installationDate)
      && [productionPlan?.deliveryDate, productionPlan?.installationDate].every(value => !value || /^\d{4}-\d{2}-\d{2}$/.test(value));
    if (!valid) return res.status(400).json({success:false,message:"Fyll i giltig produktionsplanering och bekräftat datum före godkännande."});
    const orderNumber = current.orderNumber || await getNextOrderNumber(orders,`order:${current.id}`);
    orders[orderIndex] = {
      ...current,
      orderNumber,
      status: "godkänd",
      approvedAt: new Date().toISOString(),
      productionPlan,
    };
  } else {
    orders[orderIndex] = {
      ...current,
      status: "behöver_kompletteras",
      needsInfoAt: new Date().toISOString(),
    };
  }

  addOrderStatusNotification(current, orders[orderIndex]);
  await writeOrders(snapshot);
  return res.json({ success: true, order: orders[orderIndex] });
}));

const ORDER_DETAIL_KEYS = [
  "customerReference", "projectName", "projectCode", "managementObject", "targetPoint",
  "property", "building", "floor", "room",
  "requestedCompletionDate", "requestedExecutionNote",
];

function normalizeOrderDetails(order = {}) {
  const nested = order.orderDetails && typeof order.orderDetails === "object" ? order.orderDetails : {};
  return ORDER_DETAIL_KEYS.reduce((result, key) => {
    // Nested orderDetails is canonical. Top-level fallback keeps older clients compatible.
    const value = nested[key] ?? order[key] ?? "";
    result[key] = typeof value === "string" ? value.trim() : value;
    return result;
  }, {});
}

// Shared project order flow includes drawing markers, standalone articles and Corel originals.
const readProjectOrderAsset=installProjectOrderFiles(app,{
  readOrders:readOrdersForProduction,staffAccess,
  buyerOwnOrder:async req=>{
    const session=await accountSession(req);
    if(session?.role!=='bestallare')return null;
    const user=(await readUsers()).find(user=>user.id===session.id&&user.status==='approved');
    if(!user)return null;
    return (await readOrders()).find(order=>String(order.id)===req.params.id&&buyerOrderVisible(order)&&orderBelongsToUser(order,user));
  },
  blobFor:projectsBlob,directory:__dirname
});
installProjectOrders(app,{readProjects,writeProjects,readOrdersForUpdate,writeOrders,readCatalog:readProjectBoardCatalog,staffAccess,adminAccess,accountSession,readUsers,purchaserAccountId,prepareOrderParts,addOrderStatusNotification,reserveProjectOrderNumber,getNextSubmissionNumber,getProjectDocumentDetails,getProjectOrderer,clearMissingProjectOrderLinks,readAsset:readProjectOrderAsset,readProofs:readProjectProofs});

// Ändra produktionsplanering på en redan godkänd order, även manuella ordrar.
app.put("/api/orders/:id/production-plan", serializeProductionUpdate(async (req, res) => {
  if (!(await adminAccess(req))) return res.status(401).json({ success:false, message:"Obehörig" });
  const snapshot = await readOrdersForUpdate();
  const {orders} = snapshot;
  const index = orders.findIndex(o => String(o.id) === String(req.params.id));
  if (index < 0) return res.status(404).json({ success:false, message:"Ordern hittades inte." });
  const order = orders[index];
  if (isBadgeOrder(order)) return res.status(409).json({message:"Brickbeställningar hanteras i den separata kön."});
  if (!["godkänd", "påbörjad", "klar"].includes(order.status)) return res.status(409).json({ success:false, message:"Endast aktiva, godkända ordrar kan planeras." });
  const input = req.body || {};
  const departments = ["Layout", "Produktion", "Montering", "Packning"];
  const validDate = value => !value || (typeof value === "string" && /^\d{4}-\d{2}-\d{2}$/.test(value) && !Number.isNaN(Date.parse(value + "T12:00:00Z")));
  const year = Number(input.year);
  if (!Number.isInteger(year) || year < 2025 || year > 2100 || !validDate(input.deliveryDate) || !validDate(input.installationDate)) return res.status(400).json({success:false,message:"Kontrollera år och leveransdatum."});
  const old = order.productionPlan?.departments || {};
  const next = {};
  for (const name of departments) {
    const item = input.departments?.[name] || {};
    const enabled = item.enabled === true;
    const week = Number(item.week), day = Number(item.day);
    if (enabled && (!Number.isInteger(week) || week < 1 || week > 53 || !Number.isInteger(day) || day < 1 || day > 5)) return res.status(400).json({success:false,message:`Kontrollera planeringen för ${name}.`});
    next[name] = { enabled, week:enabled ? week : null, day:enabled ? day : null,
      status: enabled ? (old[name]?.enabled ? old[name].status || "ej_paborjad" : "ej_paborjad") : "ej_paborjad" };
  }
  if (!departments.some(name => next[name].enabled)) return res.status(400).json({success:false,message:"Välj minst en avdelning."});
  if (!input.deliveryDate && !input.installationDate) return res.status(400).json({success:false,message:"Ange slutleveransdatum."});
  const active = Object.values(next).filter(d => d.enabled);
  const complete = active.every(d => d.status === "klar");
  const started = active.some(d => ["paborjad","pausad","klar"].includes(d.status));
  orders[index] = {...order, status:complete ? "klar" : started ? "påbörjad" : "godkänd",
    productionPlan:{year, deliveryDate:input.deliveryDate || "", installationDate:input.installationDate || "", departments:next},updatedAt:new Date().toISOString()};
  await saveProductionStatus(snapshot, index, order);
  return res.json({success:true,order:orders[index]});
}));

app.post("/api/orders/manual", asyncRoute(async (req, res) => {
  if (!(await adminAccess(req))) return res.status(401).json({ success: false, message: "Obehörig" });
  const input = req.body || {};
  if (!Array.isArray(input.cart) || input.cart.length === 0 || input.cart.length > 500) {
    return res.status(400).json({ success: false, message: "Ordern måste innehålla 1–500 artiklar." });
  }
  let cart = input.cart.map(item => {
    const quantity = Number(item.quantity);
    const unitPrice = Number(item.unitPrice ?? 0);
    if (!Number.isFinite(quantity) || !Number.isInteger(quantity) || quantity < 1 || quantity > 100000 || !Number.isFinite(unitPrice) || unitPrice < 0) return null;
    return { ...item, quantity, unitPrice, currency: "SEK", lineTotal: Math.round(quantity * unitPrice * 100) / 100 };
  });
  if (cart.some(item => !item)) return res.status(400).json({ success: false, message: "Kontrollera antal och pris på artiklarna." });
  try {
    for(const item of cart)await signArtworkStore.validate(item);
    cart = snapshotProductionFiles(cart, await readCatalog());
    const session = await accountSession(req);
    const details = normalizeOrderDetails(input);
    const now = new Date().toISOString();
    const id = crypto.randomUUID();
    const order = {
      accountUserId: session?.id || null,
      id, orderNumber: await getNextOrderNumber([],`order:${id}`), source: "manual",
      createdAt: now, approvedAt: now, status: "godkänd",
      cart, orderTotal: Math.round(cart.reduce((sum, item) => sum + item.lineTotal, 0) * 100) / 100,
      currency: "SEK", orderer: input.orderer || {}, delivery: input.delivery || {},
      orderDetails: details, ...details,
    };
    order.createdByAccountId=session?.id || null;
    order.accountUserId=purchaserAccountId(order,await readUsers());
    const parts=await addNewOrder(order);
    return res.status(201).json({ success: true, order:parts[0],orders:parts });
  } catch (error) {
    if (error instanceof OrderWriteConflict) throw error;
    logServerError("Kunde inte skapa intern order:", error);
    return res.status(500).json({ success: false, message: "Kunde inte skapa ordern." });
  }
}));

const signArtworkStore=installSignArtwork(app,{accountSession,blobFor:projectsBlob,directory:__dirname});
installDibondSymbols(app,{accountSession,staffAccess:adminAccess,blobFor:projectsBlob,directory:__dirname});

const orderAttachmentStore=createOrderAttachments({app,readOrders,accountSession,blobFor:projectsBlob,directory:path.join(__dirname,'order-attachments')});

app.post("/api/orders", asyncRoute(async (req, res) => {
  const session = req.headers.authorization ? await accountSession(req) : null;
  if (req.headers.authorization && !session) return res.status(401).json({ success: false, message: "Logga in igen innan du skickar beställningen." });
  const order = req.body;
  if (!order || !Array.isArray(order.cart) || order.cart.length === 0 || order.cart.some(item => !item || typeof item !== 'object' || Array.isArray(item))) {
    return res.status(400).json({ success: false, message: "Tom beställning" });
  }
  const customerEmail = portalOrderEmail(order.orderer);
  if (!isRjlEmail(customerEmail)) {
    return res.status(422).json({success:false,message:RJL_EMAIL_ERROR});
  }
  const orderCatalog=await readCatalog();
  if(hasProofOnlyItems(order.cart,orderCatalog))return res.status(403).json({success:false,message:"En artikel i kundkorgen är endast tillgänglig för Projekt & Korrektur och kan inte beställas på beställningssidan."});
  if (!session) {
    const catalog = orderCatalog;
    if (!order.cart.every(item => guestCanOrder(item, catalog)))
      return res.status(403).json({success:false,message:"Logga in för att beställa övriga artiklar. Utan inloggning kan du beställa namnbrickor, yrkestitelsskyltar och extra magnetfästen."});
  }
  if (session) {
    const drawings = await readDrawingLibrary();
    attachOTBoards(attachElevatorBoards(orderCatalog,drawings),drawings);
  }
  let pricedCart;
  try {
    pricedCart = snapshotProductionFiles(priceCheckoutCart(order.cart,orderCatalog),orderCatalog);
  } catch (error) {
    if (!(error instanceof CheckoutPricingError)) throw error;
    return res.status(422).json({success:false,message:error.message});
  }
  if(pricedCart.every(isBadgeItem)){
    const errors=badgeCheckoutErrors(order.orderer,order.delivery);
    if(Object.keys(errors).length)return res.status(422).json({message:Object.values(errors)[0],fields:errors});
    order.delivery=normalizeBadgeDelivery(order.delivery);
  }
  let pdfFiles;
  try{pdfFiles=validateAttachments(order.orderer?.pdfAttachments);}
  catch(error){return res.status(400).json({success:false,message:error.message});}
  const {pdfAttachments,...cleanOrderer}=order.orderer||{};
  try{for(const item of pricedCart)await signArtworkStore.validate(item);}catch(error){return res.status(400).json({message:error.message});}
  const orderTotal = Math.round(pricedCart.reduce((sum, item) => sum + Number(item.lineTotal || 0), 0) * 100) / 100;
  const newOrder = {
    id: crypto.randomUUID(),
    accountUserId: session?.id || null,
    orderNumber: null,
    createdAt: new Date().toISOString(),
    status: "väntar_godkännande",
    cart: pricedCart,
    orderTotal,
    currency: "SEK",
    orderer: {...cleanOrderer,purchaserEmail:customerEmail},
    delivery: order.delivery || {},
    orderDetails: normalizeOrderDetails(order),
    // Spara också samma värden på toppnivå så äldre vyer och importer förblir kompatibla.
    ...normalizeOrderDetails(order),
  };
  newOrder.createdByAccountId=session?.id || null;
  newOrder.accountUserId=purchaserAccountId(newOrder,await readUsers());
  let parts;
  try{
    newOrder.attachments=await orderAttachmentStore.save(pdfFiles);
    parts=await addNewOrder(newOrder);
  }catch(error){
    if (newOrder.attachments?.length) {
      const current = await readStoredOrders().catch(() => null);
      if (current && !current.some(order => order.id === newOrder.id)) await orderAttachmentStore.remove(newOrder.attachments);
    }
    if (error instanceof OrderWriteConflict) throw error;
    logServerError('Kunde inte spara order och bilagor:',error);
    return res.status(500).json({success:false,message:'Kunde inte spara beställningen och PDF-bilagorna. Försök igen.'});
  }

  if (useDevStorage) return res.json({success:true, order:parts[0], orders:parts});

  const {submissionNumber} = parts[0];
  try {
    const emailClient = new EmailClient(process.env.ACS_CONNECTION_STRING);
    const productLines = newOrder.cart.map((item, i) => {
      if (item.productType === "yrkestitelsskyltar") {
        return `${i + 1}. ${item.badgeName}\n   Text: ${item.title}\n   Antal: ${item.quantity}`;
      }
      let line = `${i + 1}. ${item.badgeName}\n   Namn: ${item.name}\n   Titel: ${item.title}`;
      if (item.titleLine2) line += `\n   Titel rad 2: ${item.titleLine2}`;
      if (item.orgLine1) line += `\n   Verksamhet: ${item.orgLine1}`;
      if (item.orgLine2) line += `\n   Verksamhet rad 2: ${item.orgLine2}`;
      line += `\n   Fäste: ${item.fastening}\n   Extra magnetfästen: ${item.extraMagnets}\n   Antal: ${item.quantity}`;
      return line;
    }).join("\n\n");

    const message = await buildOrderConfirmationEmail(parts, { submissionNumber, productLines });
    const poller = await emailClient.beginSend(message);
    const result = await poller.pollUntilDone({ intervalInMs: 5000 });
    if (result.status !== 'Succeeded') throw Object.assign(new Error(),{code:'EmailDeliveryFailed'});
    console.log('Bekräftelsemejl skickat för beställning',submissionNumber);
  } catch (error) {
    logServerError(`Kunde inte skicka bekräftelsemejl för beställning ${submissionNumber}:`,error);
  }

  return res.json({ success: true, order: parts[0], orders: parts });
}));


app.put("/api/orders/:id", asyncRoute(async (req, res) => {
  const password = req.headers["x-admin-password"];
  const { id } = req.params;
  if (!(await adminAccess(req))) {
    return res.status(401).json({ success: false, message: "Obehörig" });
  }

  const snapshot = await readOrdersForUpdate();
  const {orders} = snapshot;
  const orderIndex = orders.findIndex((order) => order.id === id);
  if (orderIndex === -1) {
    return res.status(404).json({ success: false, message: "Beställningen hittades inte" });
  }

  const current = orders[orderIndex];
  const incoming = req.body || {};
  const cart = Array.isArray(incoming.cart) ? incoming.cart : current.cart || [];
  if (!cart.length) {
    return res.status(400).json({ success: false, message: "Ordern måste innehålla minst en artikel." });
  }

  if(isBadgeOrder(current) && !cart.every(require("../src/data/badgeProduction").isBadgeItem)) return res.status(400).json({message:"Övriga skyltar måste läggas som separat beställning."});
  try{for(const item of cart)await signArtworkStore.validate(item);}catch(error){return res.status(400).json({message:error.message});}
  const normalizedCart = snapshotProductionFiles(cart.map((item) => {
    const quantity = Math.max(1, Number(item?.quantity) || 1);
    const unitPrice = Math.max(0, Number(item?.unitPrice) || 0);
    return {
      ...item,
      quantity,
      unitPrice,
      currency: item?.currency || "SEK",
      lineTotal: Math.round(quantity * unitPrice * 100) / 100,
    };
  }),await readCatalog(),current.cart||[]);
  const orderTotal = Math.round(normalizedCart.reduce((sum, item) => sum + Number(item.lineTotal || 0), 0) * 100) / 100;

  const normalizedOrderDetails = normalizeOrderDetails({
    ...current,
    ...incoming,
    orderDetails: { ...(current.orderDetails || {}), ...(incoming.orderDetails || {}) },
  });

  orders[orderIndex] = {
    ...current,
    orderer: { ...(current.orderer || {}), ...(incoming.orderer || {}) },
    delivery: { ...(current.delivery || {}), ...(incoming.delivery || {}) },
    orderDetails: normalizedOrderDetails,
    ...normalizedOrderDetails,
    cart: normalizedCart,
    orderTotal,
    currency: incoming.currency || current.currency || "SEK",
    updatedAt: new Date().toISOString(),
  };

  await writeOrders(snapshot);
  return res.json({ success: true, order: orders[orderIndex] });
}));

app.delete("/api/orders/:id", asyncRoute(async (req, res) => {
  const password = req.headers["x-admin-password"];
  const { id } = req.params;
  if (!(await adminAccess(req))) {
    return res.status(401).json({ success: false, message: "Obehörig" });
  }
  try {
  const snapshot = await readOrdersForUpdate();
  const {orders} = snapshot;
  const filteredOrders = orders.filter((order) => order.id !== id);
  if (filteredOrders.length === orders.length) {
    return res.status(404).json({ success: false, message: "Beställningen hittades inte" });
  }
  await writeOrders(snapshot,filteredOrders);
  const projects = await readProjects();
  const linkedProjects = projects.filter(project => String(project.orderId) === id);
  if (clearMissingProjectOrderLinks(linkedProjects,filteredOrders)) await writeProjects(projects);
  return res.json({ success: true, message: "Beställningen är borttagen" });
  } catch (error) {
    if (error instanceof OrderWriteConflict) throw error;
    logServerError("Kunde inte radera beställningen:", error);
    return res.status(500).json({ success: false, message: "Kunde inte slutföra borttagningen. Uppdatera sidan och försök igen." });
  }
}));

const BADGE_SETTINGS_BLOB = "badge-production-settings.json";
const readBadgeSettings = () => readBlobJson(BADGE_SETTINGS_BLOB, {});
const writeBadgeSettings = settings => writeBlobJson(BADGE_SETTINGS_BLOB, settings);

attachBadgeProduction(app,{readOrders,readOrdersForUpdate,writeOrders,readCatalog,readSettings:readBadgeSettings,writeSettings:writeBadgeSettings,staffAccess:adminAccess,adminAccess,addOrderStatusNotification});

installHangingSignPlotter(app,{readOrders:readOrdersForProduction,readCatalog,staffAccess,blobFor:projectsBlob,directory:__dirname});
installArticleProduction(app,{adminAccess,staffAccess,blobFor:projectsBlob,directory:__dirname});

const buildPath = path.join(__dirname, "../build");
app.use(express.static(buildPath));

app.get("*", (req, res) => {
  res.sendFile(path.join(buildPath, "index.html"));
});

app.use((error, req, res, next) => {
  if (res.headersSent) {
    logServerError('Serverfel efter påbörjat svar:',error);
    return next(new Error('Serverfel efter påbörjat svar.'));
  }
  if (!req.path.startsWith('/api/')) {
    logServerError('Kunde inte visa sidan:',error);
    const status = Number(error.status || error.statusCode);
    return res.sendStatus(Number.isInteger(status) && status >= 400 && status < 600 ? status : 500);
  }
  if (error instanceof OrderWriteConflict) return res.status(409).json({success:false,message:error.message});
  const status = Number(error.status || error.statusCode);
  if (status >= 400 && status < 500 && error.type === "entity.parse.failed") {
    return res.status(status).json({message:"Begäran innehåller ogiltig JSON."});
  }
  if (error.type === "entity.too.large") {
    return res.status(413).json({message:"Begäran är för stor."});
  }
  logServerError("API-fel:", error);
  return res.status(503).json({message:"Tjänsten kunde inte läsa eller spara uppgifterna. Försök igen."});
});

async function createInitialAdmin() {
  const blob = useDevStorage ? await projectsBlob("users.json") : null;
  if (blob && await blob.exists()) return;
  const existing=useDevStorage?await require("./devBlobStorage").readDevUsers():[];
  if(existing.some(user=>user?.id&&user.role==="admin"&&user.status==="approved"&&
    /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(user.email||"")&&/^[a-f0-9]{32}:[a-f0-9]{128}$/i.test(user.passwordHash||""))){
    await blob.uploadData(Buffer.from(JSON.stringify(existing)),{conditions:{ifNoneMatch:"*"}});
    console.log("De befintliga lokala kontona kan användas.");
    return;
  }
  const email = useDevStorage ? "admin@jsf.test" : process.env.INITIAL_ADMIN_EMAIL?.trim().toLowerCase();
  const password = useDevStorage ? crypto.randomBytes(15).toString("base64url") : process.env.INITIAL_ADMIN_PASSWORD;
  if (!email && !password) return;
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email || "") || !password || password.length < 12 || password.length > 128) {
    throw Object.assign(new Error('Ogiltiga inställningar för första administratören.'),{code:'InvalidInitialAdminSettings'});
  }
  const user = {id:crypto.randomUUID(),email,firstName:"Admin",lastName:"",role:"admin",status:"approved",
    passwordHash:await hashPassword(password),createdAt:new Date().toISOString()};
  const users = [...existing,user];
  try {
    await (blob||await projectsBlob("users.json")).uploadData(Buffer.from(JSON.stringify(users)), {
      conditions:{ifNoneMatch:"*"},
      blobHTTPHeaders:{blobContentType:"application/json"}
    });
    if (useDevStorage) {
      console.log("Testadmin:", email);
      console.log("Testlösenord:", password);
    } else {
      console.log("Första administratörskontot har skapats.");
    }
  } catch (error) {
    if (error.code !== "BlobAlreadyExists" && error.statusCode !== 412) throw error;
  }
}

async function startServer() {
  if (useDevStorage) {
    const summary=await require("./devBlobStorage").seedDevData(storage);
    if(summary){
      const {ordrar, projekt, korrekturversioner, ritningsobjekt}=summary;
      console.log(`Inläst från arbetskopian: ${ordrar} ordrar, ${projekt} projekt, ${korrekturversioner} korrekturversioner och ${ritningsobjekt} ritningsobjekt.`);
    }
    console.log("Lokalt utvecklingsläge. Data sparas i .jsf-dev-data och finns kvar efter omstart.");
  }
  await createInitialAdmin();
  const onListening = () => console.log(`Server kör på http://localhost:${PORT}`);
  if (useDevStorage) app.listen(PORT, "127.0.0.1", onListening);
  else app.listen(PORT, onListening);
}

startServer().catch(error => {
  logServerError("Servern kunde inte starta:", error);
  process.exitCode = 1;
});
