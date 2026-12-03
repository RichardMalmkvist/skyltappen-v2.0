const test = require('node:test');
const assert = require('node:assert/strict');
const {doorLayout,makeDoorPdf} = require('./doorProduction');

const product = {articleNumber:'0602',previewType:'door_sign',doorSignTextConfig:{layoutMode:'expedition',referenceVersion:1,line1BaselineMm:28,line2BaselineMm:54}};
const baselines = ({lines}) => lines.map(line => Number(line.y.toFixed(2)));

test('three-line door heading stays on the corrected baselines when long text shrinks', async () => {
  const output = {...product,doorHeading:'OMKLÄDNINGS-\nRUM\nDAMER'};
  const long = doorLayout(output);
  const short = doorLayout({...product,doorHeading:'RUM\nRUM\nDAMER'});
  assert.ok(long.lines[0].fontSize < short.lines[0].fontSize);
  assert.deepEqual(baselines(long),[28.3,51.8,76.5]);
  assert.deepEqual(baselines(short),baselines(long));
  assert.equal((await makeDoorPdf(output,1,'Dörrskylt',{label:null})).subarray(0,5).toString(),'%PDF-');
});

test('room name under two heading lines matches the white reference', () => {
  const layout = doorLayout({...product,doorHeading:'KONFERENS-\nRUM',doorUseName:true,doorName:'Utsikten'});
  assert.deepEqual(baselines(layout),[28.3,51.8,76.5]);
  assert.ok(layout.lines[2].fontSize < layout.lines[1].fontSize);
});

test('side text follows the number baseline at the reference size on either side', async () => {
  const form={...product,doorHeading:'BEHANDLINGSRUM',doorSideText:'Sårvård',doorUseNumber:true,
    doorNumber:'2',doorNumberConfig:{leftMm:14.5,rightMm:14.5,topMm:41,textHeightMm:32}};
  for(const side of ['right','left']){
    const output={...form,doorSideTextSide:side,doorNumberSide:side==='left'?'right':'left'};
    const [heading,sideText,number]=doorLayout(output).lines;
    assert.equal(heading.y,28.3);
    assert.equal(sideText.text,'SÅRVÅRD');
    assert.equal(sideText.fontSize,15.5/.715);
    assert.equal(sideText.y,number.y);
    assert.equal(sideText.x,side==='left'?14.5:165.5);
    assert.equal(sideText.textAnchor,side==='left'?'start':'end');
    assert.equal((await makeDoorPdf(output,1,'Dörrskylt',{label:null})).subarray(0,5).toString(),'%PDF-');
  }
});
