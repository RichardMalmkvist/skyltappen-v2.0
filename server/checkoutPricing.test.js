const test = require('node:test');
const assert = require('node:assert/strict');
const { priceCheckoutCart, CheckoutPricingError } = require('./checkoutPricing');

const badge = { id:'badge', articleNumber:'0201', name:'Namnbricka', categoryId:'namnbrickor', productType:'namnbricka', nameBadgePreset:'rjl_0201', unitPrice:167, fields:{extraMagnets:true}, extraMagnetArticleNumber:'02030' };
const magnet = { id:'magnet', articleNumber:'02030', name:'Magnetfäste', unitPrice:52 };
const film = { id:'film', articleNumber:'1701', name:'Etsfoliering', categoryId:'etsfoliering', unitPrice:1050 };
const ot = { id:'ot', articleNumber:'0810', name:'OT-tavla', previewType:'ot_board', unitPrice:800, otBoards:[{id:'entre-10',name:'Entré 10',unitPrice:1320}] };
const board = { id:'lift-print', articleNumber:'0808', name:'Byte av pappersutskrift', previewType:'elevator_board', unitPrice:340, elevatorBoards:[{id:'hiss-g',name:'Hiss G',floorCopies:4,cabinCopies:1,options:{print:{articleId:'lift-print'},complete:{articleId:'lift-complete'}}}] };
const catalog = { articles:[badge,magnet,film,ot,board] };

test('ordinary articles and magnet rows use the current catalog price and product type', () => {
  const [main, extra] = priceCheckoutCart([{
    id:'line', badgeId:'badge', quantity:2, unitPrice:0, lineTotal:1, currency:'USD', productType:'dekal',
    extraMagnets:3, extraMagnetProduct:{id:'magnet',unitPrice:0},
  }],catalog);
  assert.deepEqual([main.productType,main.unitPrice,main.lineTotal,main.currency,main.extraMagnets],['namnbricka',167,334,'SEK',0]);
  assert.deepEqual([extra.articleNumber,extra.quantity,extra.unitPrice,extra.lineTotal],['02030',3,52,156]);
  assert.equal(priceCheckoutCart([{badgeId:'magnet',quantity:1,unitPrice:0}],catalog)[0].lineTotal,52);
});

test('area pricing uses the configured geometry and the saved rate', () => {
  const [line] = priceCheckoutCart([{badgeId:'film',quantity:2,areaShape:'rectangle',areaWidthMm:675,areaHeightMm:1615,areaM2:9,pricePerM2:1,unitPrice:0}],catalog);
  assert.deepEqual([line.pricePerM2,line.areaM2,line.unitPrice,line.lineTotal],[1050,1.090125,1144.63,2289.26]);
});

test('saved OT variants and elevator options determine prices and copy quantities', () => {
  const [otLine,liftLine] = priceCheckoutCart([
    {badgeId:'ot',quantity:1,otBoard:{rows:[]},otBoardId:'entre-10',unitPrice:0},
    {badgeId:'lift-print',quantity:1,elevatorBoard:{floors:[]},elevatorBoardId:'hiss-g',elevatorOrderMode:'print',floorCopies:1,cabinCopies:0,unitPrice:0},
  ],catalog);
  assert.deepEqual([otLine.otBoardName,otLine.lineTotal],['Entré 10',1320]);
  assert.deepEqual([liftLine.floorCopies,liftLine.cabinCopies,liftLine.unitPrice,liftLine.lineTotal],[4,1,340,1700]);
  assert.equal(priceCheckoutCart([{badgeId:'ot',quantity:1,otBoard:{uploadedArtwork:{id:'original'}}}],catalog)[0].lineTotal,800);
});

test('unknown articles, conflicting article identifiers and unavailable variants are rejected', () => {
  for (const item of [
    {badgeId:'missing'}, {badgeId:'badge',articleNumber:'02030'}, {badgeId:'badge',articleId:'magnet'},
    {badgeId:'badge',quantity:1.5}, {badgeId:'ot',otBoard:{},otBoardId:'missing'},
    {badgeId:'lift-print',elevatorBoard:{},elevatorBoardId:'hiss-g',elevatorOrderMode:'complete'},
  ]) {
    assert.throws(() => priceCheckoutCart([{quantity:1,...item}],catalog),CheckoutPricingError);
  }
});
