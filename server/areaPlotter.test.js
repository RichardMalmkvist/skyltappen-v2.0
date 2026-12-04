const test=require('node:test'),assert=require('node:assert/strict');
const {PDFDocument}=require('pdf-lib');
const {areaCutLayout}=require('./areaPlotter');
const {exportOrder}=require('./hangingSignPlotter');

const rectangle={articleNumber:'1701',pricingMode:'area',areaShape:'rectangle',areaWidthMm:675,areaHeightMm:1615,quantity:1};
const striped={...rectangle,decorStyle:'striped',stripeHeightMm:35,stripeGapMm:15,areaHeightMm:122};

test('rectangular stripes get separate closed contours including the clipped last stripe',()=>{
 assert.deepEqual(areaCutLayout(striped),{width:675,height:122,body:'<rect y="0" width="675" height="35"/><rect y="50" width="675" height="35"/><rect y="100" width="675" height="22"/>'});
 assert.equal(areaCutLayout({...striped,stripeGapMm:0}).body,'<rect width="675" height="122"/><path d="M 0 35 H 675"/><path d="M 0 70 H 675"/><path d="M 0 105 H 675"/>');
});

test('striped circles use curved ends on each closed stripe',()=>{
 const layout=areaCutLayout({...striped,areaShape:'circle',areaDiameterMm:122});
 assert.equal(layout.width,122);
 assert.equal((layout.body.match(/<path /g)||[]).length,3);
 assert.match(layout.body,/M 61 0 H 61 A 61 61 0 0 1/);
 assert.match(layout.body,/H 61 A 61 61 0 0 1 [^"]+ Z"\/>$/);
});

test('existing order rows export spot-colour CutContour with the ordered millimetre dimensions',async()=>{
 const result=await exportOrder({orderNumber:'TEST',cart:[rectangle,striped]},{itemIndex:1});
 assert.equal(result.type,'application/pdf');
 assert.match(result.name,/TEST-02-etsfoliering\.pdf/);
 assert.match(result.data.toString('latin1'),/\/CutContour/);
 const pdf=await PDFDocument.load(result.data),box=pdf.getPage(0).getTrimBox();
 assert.ok(Math.abs(box.width*25.4/72-675)<.001);
 assert.ok(Math.abs(box.height*25.4/72-122)<.001);
 const bulk=await exportOrder({orderNumber:'TEST',cart:[rectangle,striped]});
 assert.equal(bulk.type,'application/zip');
});
