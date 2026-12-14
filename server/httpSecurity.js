const cors = require('cors');
const helmet = require('helmet');

const DEFAULT_PORTAL_ORIGIN = 'https://skyltar-rjl.se';

function configuredPortalOrigin(value = process.env.JSF_PUBLIC_ORIGIN) {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:' || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return null;
    return url.origin;
  } catch { return null; }
}

function installHttpSecurity(app, {development = false} = {}) {
  const allowedOrigins = [configuredPortalOrigin() || DEFAULT_PORTAL_ORIGIN];
  if (development) allowedOrigins.push('http://localhost:3000','http://127.0.0.1:3000','http://[::1]:3000');

  app.use(helmet({
    strictTransportSecurity: development ? false : {includeSubDomains:false},
    contentSecurityPolicy:{
      directives:{
        // The PDF worker decodes images using WebAssembly, while product previews load blob and data images.
        scriptSrc:["'self'","'wasm-unsafe-eval'"],
        workerSrc:["'self'",'blob:'],
        imgSrc:["'self'",'blob:','data:','https:'],
        connectSrc:["'self'",'blob:','data:'],
        styleSrc:["'self'","'unsafe-inline'"],
        fontSrc:["'self'",'data:'],
        frameAncestors:["'none'"],
        upgradeInsecureRequests:development ? null : [],
      },
    },
    xFrameOptions:{action:'deny'},
  }));
  app.use(cors({origin:allowedOrigins,exposedHeaders:['Content-Disposition']}));
}

module.exports = {configuredPortalOrigin,installHttpSecurity};
