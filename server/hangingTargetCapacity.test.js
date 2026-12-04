const test=require('node:test'),assert=require('node:assert/strict');
const {faceLayout,exportOrder}=require('./hangingSignPlotter');
const {fonts,textCurves}=require('./productionText');
const {hangingTargetLayout}=require('../src/data/hangingTargetLayout');
const {largeHangingArrow}=require('../src/data/largeHangingArrow');
const {getHangingSplitFace,hangingSplitLayout}=require('../src/data/hangingSplit');
const {getHangingBackForm}=require('../src/data/hangingSignBackText');
const image='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><path d="M0 0H100V100H0Z"/></svg>');
const symbols=Array.from({length:9},(_,i)=>({id:'target-'+i,name:'Målpunkt '+i,kind:'target',image}));

test('leading spaces indent the printed text after a target on both split and full-width faces',()=>{
 const product={productType:'pendlad_skylt',hangingSignSizeMm:1500,hangingSignHeightMm:140};
 const target=symbols[0],assets=new Map([[target.id,target]]);
 const line='   Hus P3',font=fonts.regular,cap=70,y=70+cap*.4125;
 const form={customText:line,hangingTargetPosition:'left',hangingSignSymbols:[target.id]};
 assert.ok(faceLayout(product,form,assets).body.includes(textCurves(line,font,cap,312,y).body));
 const split={left:{text:line,hangingSignSymbols:[target.id]}};
 const shape=textCurves(line,font,cap,0,y);
 const indent=3*font.glyphs[' '].advance*cap/font.capHeight;
 const x=162-shape.bbox[0]+indent;
 assert.ok(faceLayout(product,{hangingSplit:split},assets).body.includes(`<g transform="translate(${x} 0)">${shape.body}`));
});

test('a second-row symbol follows the targets on a split sign and in the plotter file',()=>{
 const product={productType:'pendlad_skylt',hangingSignSizeMm:1500,hangingSignHeightMm:260,hangingSignTextMode:'double'};
 const target=symbols[0],symbol={id:'stairs',kind:'symbol',image};
 const assets=new Map([[target.id,target],[symbol.id,symbol]]);
 const settings={arrow:'right',hangingSignSymbols:[symbol.id,target.id],hangingTargetPosition:'left',hangingTargetRows:2,
  hangingTargetRowAssignments:{[target.id]:2},hangingSymbolRowAssignments:{[symbol.id]:2}};
 const face={right:settings};
 const {halves:[,right]}=hangingSplitLayout(product,face,id=>assets.get(id));
 const [first,second]=right.symbols;
 assert.equal(first.id,target.id);
 assert.equal(second.id,symbol.id);
 assert.equal(second.y,first.y);
 assert.equal(second.x,first.x+first.width+5);
 const result=faceLayout(product,{hangingSplit:face},assets);
 assert.ok(result.body.includes(`translate(${second.x} ${second.y})`));
 const unsplit=hangingTargetLayout(product,settings,[symbol,target]);
 assert.deepEqual(unsplit.items.map(item=>[item.id,item.row,item.x]),[[target.id,2,190],[symbol.id,2,312]]);
});

test('a textless custom back exports a symbol on the left beside its arrow',()=>{
 const product={productType:'pendlad_skylt',hangingSignSizeMm:1000,hangingSignHeightMm:186,hangingSignTextMode:'double',hangingSignSides:2};
 const symbol={id:'stairs',kind:'symbol',image};
 const form={...product,hangingSignDifferentBackText:true,backHangingSignWithoutText:true,backHangingSymbolPosition:'left',backHangingSignSymbols:[symbol.id],backArrowPlacement:'left',backArrowDirection:'up',backTextLine1:'Reception'};
 const {body}=faceLayout(form,getHangingBackForm(form),new Map([[symbol.id,symbol]]),{back:true});
 assert.match(body,/translate\(130 19\.5\) scale\(0\.7 0\.7\)/);
 assert.doesNotMatch(body,/scale\([^ ]+ -/);
});

test('a target before single-line text leaves a gap in the production layout',()=>{
 const product={hangingSignSizeMm:1500,hangingSignHeightMm:140};
 const target=symbols[0],assets=new Map([[target.id,target]]);
 const form={customText:'Hus P3',arrowPlacement:'left',arrowDirection:'left',hangingSignSymbols:[target.id],hangingTargetPosition:'left'};
 const {body}=faceLayout(product,form,assets);
 assert.ok(body.includes(textCurves('Hus P3',fonts.regular,70,312,70+70*.4125).body));
});

test('a wide symbol moves the stripe only as far as needed, including on the mirrored side',()=>{
 const product={productType:'pendlad_skylt',hangingSignSizeMm:1500,hangingSignHeightMm:140,hangingSignSides:2};
 const wide={id:'wide',image:'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 100"><path d="M0 0H600V100H0Z"/></svg>')};
 const target=symbols[0],assets=new Map([[wide.id,wide],[target.id,target]]);
 const form={hangingSplit:{left:{arrow:'left',hangingSignSymbols:[target.id]},right:{arrow:'right',hangingSignSymbols:[wide.id]}}};
 const layout=hangingSplitLayout(product,form.hangingSplit,id=>assets.get(id));
 assert.equal(layout.dividerMm,624);
 assert.ok(layout.halves.every(half=>!half.error));
 assert.equal(layout.halves[1].symbols[0].x-layout.dividerMm,14);
 assert.match(faceLayout(product,form,assets).body,/<rect x="622" y="0" width="4" height="140"\/>/);
 assert.match(faceLayout(product,form,assets,{back:true}).body,/<rect x="874" y="0" width="4" height="140"\/>/);
 const full={...form,hangingSplit:{...form.hangingSplit,left:{...form.hangingSplit.left,text:'Hiss'}}};
 const limited=hangingSplitLayout(product,full.hangingSplit,id=>assets.get(id),{measureWidth:()=>440});
 assert.ok(limited.dividerMm>624);
 assert.ok(limited.halves[1].error);
});

test('long text widens its half in preview layout and plotter output when there is room',()=>{
 const product={productType:'pendlad_skylt',hangingSignSizeMm:1500,hangingSignHeightMm:260,hangingSignSides:2,hangingSignTextMode:'double'};
 const target=symbols[0],assets=new Map([[target.id,target]]);
 const form={hangingSplit:{left:{arrow:'left',hangingSignSymbols:[target.id]},right:{arrow:'up',line2:'WWWWWWWW'}}};
 const measureWidth=line=>{
  const {bbox}=textCurves(line,fonts.regular,70,0,0);
  return bbox[2]-bbox[0];
 };
 const layout=hangingSplitLayout(product,form.hangingSplit,id=>assets.get(id),{measureWidth});
 assert.equal(layout.dividerMm,1340-14-measureWidth(form.hangingSplit.right.line2));
 assert.ok(layout.dividerMm<750);
 assert.ok(layout.halves.every(half=>!half.error));
 assert.ok(faceLayout(product,form,assets).body.includes(`<rect x="${layout.dividerMm-2}" y="0" width="4" height="260"/>`));
 const short={...form.hangingSplit,right:{...form.hangingSplit.right,line2:'Hiss'}};
 assert.equal(hangingSplitLayout(product,short,id=>assets.get(id),{measureWidth}).dividerMm,750);
});

test('targets growing from the divider keep the clearance around the arrow on either half',()=>{
 const product={productType:'pendlad_skylt',hangingSignSizeMm:1500,hangingSignHeightMm:260,hangingSignTextMode:'double'};
 const assets=new Map(symbols.map(symbol=>[symbol.id,symbol]));
 const ids=symbols.slice(0,6).map(symbol=>symbol.id);
 for(const side of ['left','right']){
  const other=side==='left'?'right':'left';
  const face={
   [side]:{arrow:'up',hangingTargetPosition:other,hangingSignSymbols:ids},
   [other]:{arrow:other,hangingSignSymbols:[symbols[6].id]},
  };
  const layout=hangingSplitLayout(product,face,id=>assets.get(id));
  assert.equal(layout.dividerMm,side==='right'?599:901);
  const half=layout.halves.find(half=>half.side===side);
  const start=Math.min(...half.symbols.map(symbol=>symbol.x));
  const end=Math.max(...half.symbols.map(symbol=>symbol.x+symbol.width));
  assert.equal(side==='right'?half.arrowBox.x-end:start-(half.arrowBox.x+half.arrowBox.width),20);
  assert.ok(layout.halves.every(half=>!half.error));
  assert.ok(faceLayout(product,{hangingSplit:face},assets).body.includes(`<rect x="${layout.dividerMm-2}" y="0" width="4" height="260"/>`));
 }
});

test('40 mm text on a 1500 mm sign keeps the regular font and shares the arrow and symbol row centers',()=>{
 const product={productType:'pendlad_skylt',hangingSignSizeMm:1500,hangingSignHeightMm:260,hangingSignTextMode:'double'};
 const font=fonts.regular,cap=40;
 const form={hangingTextHeightMm:40,customTextLine1:'Hiss',customTextLine2:'Reception',arrowPlacement:'right',arrowDirection:'right'};
 const body=faceLayout(product,form,new Map()).body;
 assert.ok(body.includes(textCurves('Hiss',font,cap,190,78+cap/2).body));
 assert.ok(body.includes(textCurves('Reception',font,cap,190,200+cap/2).body));
 assert.ok(body.includes('translate(1360 38) scale(1 1)'));
 const split=faceLayout(product,{...form,hangingSplit:{left:{text:'Hiss',line2:'Reception'},right:{arrow:'right'}}},new Map()).body;
 assert.ok(split.includes(textCurves('Reception',font,cap,0,200+cap/2).body));
 assert.ok(split.includes('translate(1360 38) scale(1 1)'));
});

for(const [width,height] of [[1000,186],[1500,260]]){
 test(`Target on the first row and text on the second export at their own positions at ${width} mm`,()=>{
  const product={hangingSignSizeMm:width,hangingSignHeightMm:height,hangingSignTextMode:'double'};
  const target=symbols[0],assets=new Map([[target.id,target]]);
  const form={hangingSignSymbols:[target.id],hangingTargetPosition:'left',customTextLine1:'',customTextLine2:'Hiss'};
  const large=width===1500,cap=large?70:40,font=large?fonts.regular:fonts.bold;
  const firstY=(large?78:54.5)+cap/2;
  const y=(large?200:129.5)+cap/2,start=large?190:130;
  const result=faceLayout(product,form,assets);
  assert.ok(result.body.includes(textCurves('Hiss',font,cap,start,y).body));
  assert.match(result.body,/M0 0H100V100H0Z/);
  const splitProduct={...product,productType:'pendlad_skylt'};
  const split={left:{line2:'Hiss',hangingTargetRows:2,hangingSignSymbols:[target.id]},right:{text:'Entré',hangingTargetRows:2,hangingSignSymbols:[target.id],hangingTargetRowAssignments:{[target.id]:2}}};
  const {halves:[left,right]}=hangingSplitLayout(splitProduct,split,id=>assets.get(id));
  assert.equal(left.symbols[0].row,1);
  assert.equal(right.symbols[0].row,2);
  assert.ok(left.textBounds[1].left<left.textBounds[0].left);
  assert.ok(right.textBounds[0].right>right.textBounds[1].right);
  const splitResult=faceLayout(splitProduct,{hangingSplit:split},assets);
  assert.ok(splitResult.body.includes(textCurves('Hiss',font,cap,0,y).body));
  assert.ok(splitResult.body.includes(textCurves('Entré',font,cap,0,firstY).body));
 });
}

test('only colliding text moves on the front, while the back moves the targets',()=>{
 const product={productType:'pendlad_skylt',hangingSignSides:2,hangingSignSizeMm:1000,hangingSignHeightMm:93,
  arrowPlacement:'right',arrowDirection:'right'};
 const pair=symbols.slice(0,2),assets=new Map(pair.map(asset=>[asset.id,asset]));
 const form={...product,hangingSignSymbols:pair.map(asset=>asset.id)};
 const positions=(text,back)=>[...faceLayout(product,{...form,customText:text},assets,{back}).body
  .matchAll(/<g transform="translate\(([\d.]+) [\d.]+\) scale/g)].slice(0,3).map(match=>Number(match[1]));
 assert.deepEqual(positions('Hiss',false),[805,730,130]);
 assert.deepEqual(positions('Hiss',true),[805,730,130]);
 const front=positions('Akutvagn, Hjärtstartare',false);
 const back=positions('Akutvagn, Hjärtstartare',true);
 assert.deepEqual(front.slice(0,2),[805,730]);
 assert.ok(front[2]>14&&front[2]<130);
 assert.equal(back[2],130);
 assert.ok(back[1]>730);
 const inkRight=textCurves('Akutvagn, Hjärtstartare',fonts.bold,40,0,63).bbox[2];
 assert.ok(Math.abs(front[1]-front[2]-inkRight-15)<1e-6);
 assert.ok(Math.abs(back[1]-back[2]-inkRight-15)<1e-6);
 assert.ok(Math.abs(130-front[2]-(back[1]-730))<1e-6);
 assert.throws(()=>positions('Akutvagn, Hjärtstartare och trappa',true),/får inte plats bredvid varandra/);
});

for(const [width,height] of [[1000,93],[1500,140]])for(const sides of [1,2]){
 test(`Split sign exports text, a target and the center line at ${width} mm with ${sides} face(s)`,async()=>{
  const target=symbols[0];
  const stripe=sides===2?5:4;
  const product={id:'split',productType:'pendlad_skylt',hangingSignSides:sides,hangingSignSizeMm:width,hangingSignHeightMm:height,quantity:1,
   ...(sides===2?{hangingSignRules:{sideStripeMm:stripe}}:{}),
   hangingSplit:{left:{text:'Hiss',arrow:'left'},right:{arrow:'right',hangingSignSymbols:[target.id]}},hangingSignSymbolAssets:[target]};
  const assets=new Map([[target.id,target]]);
  const front=faceLayout(product,product,assets);
  for(const x of [0,(width-stripe)/2,width-stripe]){
   assert.ok(front.body.includes(`<rect x="${x}" y="0" width="${stripe}" height="${height}"/>`));
  }
  assert.match(front.body,/M0 0H100V100H0Z/);
  assert.equal(getHangingSplitFace(product,product,true).right.text,'Hiss');
  const custom={...product,hangingSplit:{...product.hangingSplit,back:{left:{text:'Entré'},right:{}}}};
  const back=faceLayout(custom,custom,assets,{back:true});
  assert.doesNotMatch(back.body,/M0 0H100V100H0Z/);
  if(sides===2){
   const stripeMarkup=`<rect x="${(width-stripe)/2}" y="0" width="${stripe}" height="${height}"/>`;
   const frontOnly={...product,hangingSignDifferentBackText:true,backTextLine1:'Reception',hangingSplit:{...product.hangingSplit,back:false}};
   assert.ok(faceLayout(frontOnly,frontOnly,assets).body.includes(stripeMarkup));
   assert.ok(!faceLayout(frontOnly,getHangingBackForm(frontOnly),assets,{back:true}).body.includes(stripeMarkup));
   const backOnly={...custom,customText:'Reception',hangingSplit:{front:false,back:custom.hangingSplit.back}};
   assert.ok(!faceLayout(backOnly,backOnly,assets).body.includes(stripeMarkup));
   assert.ok(faceLayout(backOnly,backOnly,assets,{back:true}).body.includes(stripeMarkup));
  }
  const result=await exportOrder({id:'split',cart:[product]});
  assert.equal(result.type,sides===1?'application/pdf':'application/zip');
  const tooLong={...product,hangingSplit:{...product.hangingSplit,left:{text:'W'.repeat(35)}}};
  assert.throws(()=>faceLayout(tooLong,tooLong,assets),/Vänster halva: Texten får inte plats/);
 });
}

test('1500 mm production uses the supplied arrow geometry at 110 mm', async () => {
 const product={hangingSignSizeMm:1500,hangingSignHeightMm:140};
 const form={customText:'Reception',leftArrowDirection:'left',rightArrowDirection:'up'};
 const layout=faceLayout(product,form,new Map());
 assert.deepEqual(largeHangingArrow('left').viewBox,[0,0,110,80]);
 assert.deepEqual(largeHangingArrow('up').viewBox,[0,0,80,110]);
 assert.ok(layout.body.includes('translate(30 30) scale(1 1)'));
 assert.ok(layout.body.includes(largeHangingArrow('left').body));
 assert.ok(layout.body.includes(largeHangingArrow('up').body));
 const small=faceLayout({hangingSignSizeMm:1000,hangingSignHeightMm:93},form,new Map());
 assert.ok(!small.body.includes(largeHangingArrow('left').body));
 const result=await exportOrder({id:'large',cart:[{...product,...form,productType:'pendlad_skylt',quantity:1}]});
 assert.equal(result.type,'application/pdf');
});

for (const [width,singleHeight,doubleHeight,symbolHeight] of [[1000,93,186,70],[1500,140,260,117]]) {
 test(`${width} mm double-line signs align both symbol rows to the upper arrow axis`, () => {
  const single={hangingSignSizeMm:width,hangingSignHeightMm:singleHeight,hangingSignTextMode:'single'};
  const double={...single,hangingSignHeightMm:doubleHeight,hangingSignTextMode:'double'};
  const assets=[{id:'ordinary'},...symbols.slice(0,2)];
  const first=hangingTargetLayout(single,{},assets);
  const second=hangingTargetLayout(double,{},assets);
  assert.deepEqual(second.items.map(item=>item.y),first.items.map(item=>item.y+8));
  const twoRows=hangingTargetLayout(double,{hangingTargetRows:2,hangingTargetRowAssignments:{'target-1':2}},assets);
  assert.deepEqual(twoRows.items.map(item=>item.y),[19.5,19.5,19.5+symbolHeight+5]);
 });
}
for(const sides of [1,2])test('Nine targets export on a '+sides+'-sided 1000 mm hanging sign',async()=>{
 const form={hangingSignWithoutText:true,hangingTargetPosition:'left',hangingSignSymbols:symbols.map(s=>s.id),hangingSignSymbolAssets:symbols,arrowPlacement:'right',arrowDirection:'up'};
 const product={id:'test',articleNumber:sides===1?'0303':'0304',productType:'pendlad_skylt',previewType:'hanging_sign',hangingSignSides:sides,hangingSignSizeMm:1000,hangingSignHeightMm:93,hangingSignTextMode:'single',quantity:1,...form};
 const layout=faceLayout(product,form,new Map(symbols.map(s=>[s.id,s])));assert.equal(layout.width,1000);assert.equal((layout.body.match(/M0 0H100V100H0Z/g)||[]).length,9);
 const result=await exportOrder({id:'test',orderNumber:'TEST',cart:[product]});assert.equal(result.type,sides===1?'application/pdf':'application/zip');assert.ok(result.data.length>500);
 const overflowing={...form,hangingSignSymbols:Array.from({length:13},(_,i)=>'target-'+i)};const assets=new Map(Array.from({length:13},(_,i)=>['target-'+i,{...symbols[0],id:'target-'+i}]));assert.throws(()=>faceLayout(product,overflowing,assets),/bredd|överlappar/);
});

for(const width of [1000,1500])for(const sides of [1,2])test('Production enforces the row limit for '+width+' mm / '+sides+' faces',async()=>{const limit=width===1000?10:9,assets=Array.from({length:limit+1},(_,i)=>({...symbols[0],id:'target-'+i}));const form={hangingSignWithoutText:true,hangingTargetPosition:'left',hangingSignSymbols:assets.slice(0,limit).map(s=>s.id),hangingSignSymbolAssets:assets};const product={id:'limit',articleNumber:'0303',productType:'pendlad_skylt',previewType:'hanging_sign',hangingSignSides:sides,hangingSignSizeMm:width,hangingSignHeightMm:140,hangingSignTextMode:'single',quantity:1,...form};const result=await exportOrder({id:'limit',cart:[product]});assert.ok(result.data.length>500);await assert.rejects(()=>exportOrder({id:'limit',cart:[{...product,hangingSignSymbols:assets.map(s=>s.id)}]}),new RegExp('högst '+limit+' målpunkter'));});
