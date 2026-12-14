import {useState} from 'react';
import {render,screen,fireEvent,within} from '@testing-library/react';
import '@testing-library/jest-dom';
import {hangingTextAccessoryDefinitions} from './data/hangingTextAccessories';
import {saveHangingSignSymbols,resetHangingSignSymbols} from './data/hangingSignSymbols';
import {renderConfiguredField} from './data/formFieldHelpers';
import BadgePreview from './components/products/BadgePreview';
import {createFormCartItem,validateCurrentItem} from './data/cartHelpers';
const image='data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><path d="M1 1H9V9H1Z"/></svg>');
const assets=[{id:'test-stairs',name:'Trappa',kind:'symbol',image,active:true},{id:'target-a',name:'Målpunkt A',kind:'target',image,active:true}];
beforeEach(()=>saveHangingSignSymbols(assets));afterEach(resetHangingSignSymbols);
test('the shared preview only shifts the front text and back symbols when they collide',()=>{
 const rect=(top,width,height)=>({top,width,height,bottom:top+height});
 const bounds=jest.spyOn(Element.prototype,'getBoundingClientRect').mockImplementation(function(){
  if(this.hasAttribute('data-hanging-face'))return rect(0,600,55.8);
  if(this.textContent==='Hiss')return rect(10,70,30);
  if(this.textContent==='Akutvagn, Hjärtstartare')return rect(10,372,30);
  return rect(0,0,0);
 });
 try{
  const product={productType:'pendlad_skylt',previewType:'hanging_sign',hangingSignSides:2,hangingSignSizeMm:1000,hangingSignHeightMm:93,hangingSignRules:{textStartMm:130}};
  const form={hangingSignSymbols:assets.map(asset=>asset.id),arrowPlacement:'right',arrowDirection:'right'};
  const preview=text=><BadgePreview product={product} productType="pendlad_skylt" productForm={{...form,customText:text}}/>;
  const {container,rerender}=render(preview('Hiss'));
  const positions=(side,text)=>{
   const face=container.querySelector(`[data-hanging-face="${side}"]`);
   return [parseFloat(within(face).getByText(text).parentElement.style.left),
    parseFloat(within(face).getByRole('img',{name:'Målpunkt A'}).style.left)];
  };
  expect(positions('front','Hiss')).toEqual([78,438]);
  expect(positions('back','Hiss')).toEqual([78,438]);
  rerender(preview('Akutvagn, Hjärtstartare'));
  expect(positions('front','Akutvagn, Hjärtstartare')).toEqual([57,438]);
  expect(positions('back','Akutvagn, Hjärtstartare')).toEqual([78,459]);
 }finally{bounds.mockRestore();}
});
test('split hanging sign edits both halves and saves the artwork and custom back',()=>{
 const product={productType:'pendlad_skylt',previewType:'hanging_sign',hangingSignSizeMm:1000,hangingSignHeightMm:93,hangingSignSides:2,fields:{customText:true}};
 let form;
 function Editor(){
  const [values,setProductForm]=useState({quantity:1});form=values;
  const Field=({label,children})=><label>{label}{children}</label>;
  const updateFormValue=(key,value)=>setProductForm(previous=>({...previous,[key]:value}));
  return <>{['hangingSplit','customText','hangingBackText'].map(key=>renderConfiguredField(key,{Field,selectedBadge:product,productForm:values,setProductForm,updateFormValue}))}
   <BadgePreview product={product} productType="pendlad_skylt" productForm={values}/></>;
 }
 const {container}=render(<Editor/>);
 fireEvent.click(screen.getByRole('switch',{name:'Mittstreck'}));
 const front=within(screen.getByRole('group',{name:'Framsida'}));
 const left=within(front.getByRole('group',{name:'Vänster halva'})),right=within(front.getByRole('group',{name:'Höger halva'}));
 fireEvent.change(left.getByRole('textbox',{name:'Text'}),{target:{value:'Hiss'}});
 expect(left.getByLabelText('Pilriktning')).toHaveValue('left');
 expect(right.getByLabelText('Pilriktning')).toHaveValue('right');
 fireEvent.click(right.getByRole('switch',{name:'Målpunkter'}));
 fireEvent.click(right.getByRole('button',{name:'Målpunkt A'}));
 expect(within(container.querySelector('[data-hanging-face="front"]')).getByText('Hiss')).toBeInTheDocument();
 const preview=container.querySelector('[data-hanging-face="front"]');
 const centerStripe=preview.querySelector('[data-hanging-center-stripe]');
 for(const edge of preview.querySelectorAll('.jsf-hanging-end-strip')){
  expect(centerStripe.style.width).toBe(edge.style.width);
  expect(centerStripe.style.backgroundColor).toBe(edge.style.backgroundColor);
 }
 expect(within(container.querySelector('[data-hanging-face="back"]')).getByText('Hiss')).toHaveStyle('text-align: right');
 fireEvent.click(screen.getByRole('switch',{name:'Anpassa baksidan'}));
 const back=within(screen.getByRole('group',{name:'Baksida'}));
 fireEvent.change(within(back.getByRole('group',{name:'Höger halva'})).getByLabelText('Text'),{target:{value:'Entré'}});
 expect(validateCurrentItem(product,'skylt',form)).toBeNull();
 expect(createFormCartItem(product,'skylt',form)).toMatchObject({hangingSplit:{left:{text:'Hiss'},right:{hangingSignSymbols:['target-a']},back:{right:{text:'Entré'}}},hangingSignSymbolAssets:[{id:'target-a',image}]});
 fireEvent.click(screen.getByRole('switch',{name:'Mittstreck på baksidan'}));
 fireEvent.change(screen.getByLabelText('Baksida – text'),{target:{value:'Reception'}});
 const face=side=>container.querySelector(`[data-hanging-face="${side}"]`);
 expect(face('front').querySelector('[data-hanging-center-stripe]')).toBeInTheDocument();
 expect(face('back').querySelector('[data-hanging-center-stripe]')).not.toBeInTheDocument();
 expect(within(face('back')).getByText('Reception')).toBeInTheDocument();
 expect(validateCurrentItem(product,'skylt',form)).toBeNull();
 expect(createFormCartItem(product,'skylt',form)).toMatchObject({hangingSplit:{back:false},hangingSignDifferentBackText:true,backTextLine1:'Reception'});
 fireEvent.click(screen.getByRole('switch',{name:'Mittstreck på baksidan'}));
 fireEvent.click(screen.getByRole('switch',{name:'Mittstreck'}));
 fireEvent.change(screen.getByPlaceholderText('Skriv text här'),{target:{value:'Utgång'}});
 expect(face('front').querySelector('[data-hanging-center-stripe]')).not.toBeInTheDocument();
 expect(face('back').querySelector('[data-hanging-center-stripe]')).toBeInTheDocument();
 expect(validateCurrentItem(product,'skylt',form)).toBeNull();
 expect(createFormCartItem(product,'skylt',form)).toMatchObject({customText:'Utgång',hangingSplit:{front:false,back:{right:{text:'Hiss'}}}});
});
test('double-line split halves keep their text row when targets use the other row',()=>{
 const product={productType:'pendlad_skylt',previewType:'hanging_sign',hangingSignSizeMm:1500,hangingSignHeightMm:260,hangingSignTextMode:'double',hangingSignSides:2};
 let form;
 function Editor(){
  const [values,setProductForm]=useState({quantity:1,hangingSplit:{left:{},right:{}}});
  form=values;
  const Field=({label,children})=><label>{label}{children}</label>;
  const context={Field,selectedBadge:product,productForm:values,setProductForm,updateFormValue:(key,value)=>setProductForm(previous=>({...previous,[key]:value}))};
  return <>{['hangingTextHeightMm','hangingSplit'].map(key=>renderConfiguredField(key,context))}
   <BadgePreview product={product} productType="pendlad_skylt" productForm={values}/></>;
 }
 const {container}=render(<Editor/>);
 const left=within(screen.getByRole('group',{name:'Vänster halva'}));
 fireEvent.change(left.getByLabelText('Textrad 2'),{target:{value:'Reception'}});
 fireEvent.click(left.getByRole('switch',{name:'Målpunkter'}));
 fireEvent.click(left.getByRole('button',{name:'Målpunkt A'}));
 const front=within(container.querySelector('[data-hanging-face="front"]'));
 const back=within(container.querySelector('[data-hanging-face="back"]'));
 expect(front.getByText('Reception')).toHaveAttribute('data-text-row','2');
 expect(front.getByRole('img',{name:'Målpunkt A'})).toHaveAttribute('data-target-row','1');
 expect(back.getByRole('img',{name:'Målpunkt A'})).toHaveAttribute('data-target-row','1');
 const originalFontSize=parseFloat(front.getByText('Reception').style.fontSize);
 const originalTargetTop=front.getByRole('img',{name:'Målpunkt A'}).style.top;
 const height=screen.getByRole('combobox',{name:'Texthöjd'});
 expect(height).toHaveValue('70');
 fireEvent.change(height,{target:{value:'40'}});
 expect(parseFloat(front.getByText('Reception').style.fontSize)/originalFontSize).toBeCloseTo(40/70);
 expect(front.getByText('Reception')).toHaveStyle({fontWeight:'400'});
 expect(back.getByText('Reception')).toHaveStyle({fontWeight:'400'});
 expect(front.getByRole('img',{name:'Målpunkt A'}).style.top).toBe(originalTargetTop);
 expect(validateCurrentItem(product,'skylt',form)).toBeNull();
 fireEvent.click(left.getByRole('button',{name:'Rad 2'}));
 fireEvent.click(left.getByRole('button',{name:'Målpunkt A'}));
 fireEvent.change(left.getByLabelText('Textrad 2'),{target:{value:''}});
 fireEvent.change(left.getByLabelText('Textrad 1'),{target:{value:'Hiss'}});
 expect(front.getByRole('img',{name:'Målpunkt A'})).toHaveAttribute('data-target-row','2');
 expect(front.getByText('Hiss')).toHaveAttribute('data-text-row','1');
 expect(createFormCartItem(product,'skylt',form)).toMatchObject({hangingTextHeightMm:40,hangingSplit:{left:{text:'Hiss',line2:'',hangingTargetRowAssignments:{'target-a':2}}}});
 const right=within(screen.getByRole('group',{name:'Höger halva'}));
 fireEvent.change(right.getByLabelText('Textrad 1'),{target:{value:'Hus P3'}});
 fireEvent.click(right.getByRole('switch',{name:'Målpunkter'}));
 fireEvent.click(right.getByRole('button',{name:'Målpunkt A'}));
 fireEvent.change(right.getByRole('combobox',{name:'Målpunkternas placering'}),{target:{value:'left'}});
 const [rightTarget]=front.getAllByRole('img',{name:'Målpunkt A'}).filter(image=>image.dataset.targetRow==='1');
 const rightText=front.getByText('Hus P3');
 expect(rightText).toHaveStyle({textAlign:'left'});
 expect(parseFloat(rightText.style.left)).toBeGreaterThan(parseFloat(rightTarget.style.left)+parseFloat(rightTarget.style.width));
 expect(createFormCartItem(product,'skylt',form).hangingSplit.right.hangingTargetPosition).toBe('left');
});
test('a wide symbol moves the divider in the preview without covering the opposite target',()=>{
 const product={productType:'pendlad_skylt',previewType:'hanging_sign',hangingSignSizeMm:1500,hangingSignHeightMm:140,hangingSignSides:2};
 const wide={id:'wide',name:'Entré 14',kind:'symbol',image:'data:image/svg+xml,'+encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 600 100"><path d="M0 0H600V100H0Z"/></svg>')};
 const form={quantity:1,hangingSignSymbolAssets:[...assets,wide],hangingSplit:{left:{arrow:'left',hangingSignSymbols:['target-a']},right:{arrow:'right',hangingSignSymbols:[wide.id]}}};
 const {container}=render(<BadgePreview product={product} productType="pendlad_skylt" productForm={form}/>);
 const stripe=side=>container.querySelector(`[data-hanging-face="${side}"] [data-hanging-center-stripe]`);
 expect(parseFloat(stripe('front').style.left)).toBeCloseTo(624/15);
 expect(parseFloat(stripe('back').style.left)).toBeCloseTo(876/15);
 expect(validateCurrentItem(product,'skylt',form)).toBeNull();
});
test('a sign can use only a left-aligned symbol, including on an independently configured back',()=>{
 const product={productType:'pendlad_skylt',previewType:'hanging_sign',hangingSignSizeMm:1000,hangingSignHeightMm:186,hangingSignTextMode:'double',hangingSignSides:2,hangingSignRules:{widthMm:1000,heightMm:186},fields:{customTextLine1:true,customTextLine2:true,hangingSignSymbols:true}};
 const first={quantity:1,customTextLine1:'Reception',customTextLine2:'Entré'};
 let form;
 function Editor(){
  const [values,setForm]=useState(first);
  form=values;
  return <>{renderConfiguredField('hangingSignSymbols',{selectedBadge:product,productForm:values,updateFormValue:(key,value)=>setForm(previous=>({...previous,[key]:value}))})}
   <BadgePreview product={product} productType="pendlad_skylt" productForm={values}/></>;
 }
 const {container}=render(<Editor/>);
 const front=within(container.querySelector('[data-hanging-face="front"]'));
 fireEvent.click(screen.getByRole('switch',{name:'Symboler'}));
 fireEvent.click(screen.getByRole('button',{name:'Trappa'}));
 fireEvent.change(screen.getByRole('combobox',{name:'Symbolernas placering'}),{target:{value:'left'}});
 expect(parseFloat(front.getByText('Reception').parentElement.style.left)).toBeCloseTo(123);
 fireEvent.click(screen.getByRole('switch',{name:'Utan text på skylten'}));
 expect(front.queryByText('Reception')).not.toBeInTheDocument();
 expect(front.getByRole('img',{name:'Trappa'})).toHaveStyle({left:'78px'});
 fireEvent.click(within(screen.getByRole('group',{name:'Välj symbolens rad'})).getByRole('button',{name:'Rad 2'}));
 fireEvent.click(screen.getByRole('button',{name:'Trappa'}));
 expect(front.getByRole('img',{name:'Trappa'})).toHaveAttribute('data-target-row','2');
 expect(validateCurrentItem(product,'skylt',form)).toBeNull();
 const independent={...form,hangingSignDifferentBackText:true,backHangingSignWithoutText:true,backHangingSymbolPosition:'left',backHangingSignSymbols:['test-stairs']};
 expect(validateCurrentItem(product,'skylt',independent)).toBeNull();
 expect(createFormCartItem(product,'skylt',independent)).toMatchObject({hangingSignWithoutText:true,hangingSymbolPosition:'left',hangingSymbolRowAssignments:{'test-stairs':2},backHangingSignWithoutText:true,backHangingSymbolPosition:'left',customTextLine1:''});
});
test.each(hangingTextAccessoryDefinitions())('$articleNumber supports symbols and targets in preview and order snapshot',product=>{
 const save=jest.fn();
 function Form(){const [form,setForm]=useState({customText:'Entré',quantity:2,hangingSignSymbols:[]});return <>{renderConfiguredField('hangingSignSymbols',{selectedBadge:product,productForm:form,updateFormValue:(key,value)=>setForm(current=>({...current,[key]:value}))})}<BadgePreview product={product} productType="pendlad_skylt" productForm={form}/><button onClick={()=>save(createFormCartItem(product,'skylt',form))}>Beställ</button></>;}
 const {container}=render(<Form/>);fireEvent.click(screen.getByRole('switch',{name:'Symboler'}));fireEvent.click(screen.getByRole('button',{name:'Trappa'}));fireEvent.click(screen.getByRole('switch',{name:'Målpunkter'}));fireEvent.click(screen.getByRole('button',{name:'Målpunkt A'}));
 expect(screen.getByRole('img',{name:'Trappa'})).toBeInTheDocument();expect(screen.getByRole('img',{name:'Målpunkt A'})).toBeInTheDocument();
 fireEvent.click(screen.getByRole('button',{name:'Beställ'}));const item=save.mock.calls[0][0];expect(item.hangingSignSymbols).toEqual(['test-stairs','target-a']);expect(item.hangingSignSymbolAssets).toEqual(assets.map(({active,...asset})=>asset));expect(item.quantity).toBe(2);expect(item.extraFields.some(field=>field.value.includes('Trappa')&&field.value.includes('Målpunkt A'))).toBe(true);
 expect(container.querySelector('[style*="border-left"]')).not.toBeInTheDocument();
});
