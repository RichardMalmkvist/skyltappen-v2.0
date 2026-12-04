import '@testing-library/jest-dom';
import React,{useState} from 'react';
import {render,screen,fireEvent} from '@testing-library/react';
import ProductFormPage from './pages/ProductFormPage';
jest.mock('./components/layout/AppHeader',()=>()=>null);
jest.mock('./components/products/BadgePreview',()=>({productForm})=><div data-testid="live-sign">{productForm.doorHeading || productForm.customText}</div>);
jest.mock('./components/products/DoorSign3D',()=>({form,onEdit,articleNumber,slidePosition,onSlide,onUnavailable})=><div data-testid="three-model"><button onClick={onEdit}>{form.doorHeading}</button><button onClick={onUnavailable}>Simulera saknad 3D</button>{['0608','0609','0614'].includes(articleNumber)&&<input aria-label="3D-lucka" type="range" value={slidePosition*100} onChange={e=>onSlide(Number(e.target.value)/100)}/>}</div>);
const product={id:602,articleNumber:'0602',name:'Dörrskylt',desc:'Egen text',unitPrice:590,previewType:'door_sign',productType:'dorrskylt',image:'/example.png',images:['/example.png'],fields:{customText:true,quantity:true}};
function Example({submit=()=>true,article=product}){const [form,setForm]=useState({doorHeading:'Reception',quantity:1});return <ProductFormPage selectedBadge={article} selectedProductType={{id:'dorrskylt'}} productForm={form} setProductForm={setForm} getHeaderProps={()=>({})} goBackFromForm={()=>{}} selectedCategory={{title:'Dörrskyltar'}} inputStyle={{}} addCurrentItemToCart={submit}/>;}
test('preserves edited text across information and dimensions tabs',()=>{render(<Example/>);const text=screen.getByLabelText('Text:');fireEvent.change(text,{target:{value:'Behandling 2'}});fireEvent.click(screen.getByRole('tab',{name:'Information'}));expect(screen.getByText('Om produkten')).toBeVisible();fireEvent.click(screen.getByRole('tab',{name:'Mått & utförande'}));fireEvent.click(screen.getByRole('tab',{name:'Anpassa'}));expect(screen.getByLabelText('Text:')).toHaveValue('Behandling 2');});
test('articles without 3D retain the photo gallery',()=>{render(<Example article={{...product,id:605,articleNumber:'0605'}}/>);fireEvent.click(screen.getByRole('button',{name:'Visa produktbild 1'}));expect(screen.getByRole('img',{name:'Dörrskylt – bild 1'})).toBeVisible();fireEvent.change(screen.getByLabelText('Text:'),{target:{value:'Entré'}});expect(screen.queryByRole('img',{name:'Dörrskylt – bild 1'})).not.toBeInTheDocument();expect(screen.getByTestId('live-sign')).toHaveTextContent('Entré');});
test('uses the cart unit price and keeps submission wired',()=>{const submit=jest.fn(()=>true);render(<Example submit={submit}/>);expect(screen.getByText('590 kr')).toBeVisible();fireEvent.click(screen.getByRole('button',{name:/Lägg i kundkorg/}));expect(submit).toHaveBeenCalledTimes(1);});

test('edits up to three heading lines and chooses a separate side text placement',()=>{
  render(<Example/>);
  const heading=screen.getByLabelText('Text:');
  fireEvent.change(heading,{target:{value:'VÅRD\nBEHANDLING\nRUM\nEXTRA'}});
  expect(heading).toHaveValue('VÅRD\nBEHANDLING\nRUM');
  const sideTextSwitch=screen.getByRole('switch',{name:'Text bredvid siffran'});
  expect(sideTextSwitch).not.toBeChecked();
  expect(screen.queryByLabelText('Sidotext:')).not.toBeInTheDocument();
  fireEvent.click(sideTextSwitch);
  const sideText=screen.getByLabelText('Sidotext:');
  fireEvent.change(sideText,{target:{value:'Sårvård'}});
  expect(screen.getByLabelText('Textens placering:')).toHaveValue('right');
  fireEvent.change(screen.getByLabelText('Textens placering:'),{target:{value:'left'}});
  fireEvent.click(screen.getByRole('tab',{name:'Information'}));
  fireEvent.click(screen.getByRole('tab',{name:'Anpassa'}));
  expect(screen.getByLabelText('Text:')).toHaveValue('VÅRD\nBEHANDLING\nRUM');
  expect(screen.getByLabelText('Sidotext:')).toHaveValue('Sårvård');
  expect(screen.getByLabelText('Textens placering:')).toHaveValue('left');
  const switchAfterTabChange=screen.getByRole('switch',{name:'Text bredvid siffran'});
  fireEvent.click(switchAfterTabChange);
  expect(screen.queryByLabelText('Sidotext:')).not.toBeInTheDocument();
  expect(screen.queryByLabelText('Textens placering:')).not.toBeInTheDocument();
  fireEvent.click(switchAfterTabChange);
  expect(screen.getByLabelText('Sidotext:')).toHaveValue('');
});

test('offers optional name and title directly without extra add buttons',()=>{render(<Example/>);expect(screen.queryByText('Lägg till fler uppgifter')).not.toBeInTheDocument();fireEvent.change(screen.getByLabelText('Namn (valfritt):'),{target:{value:'Anna Berg'}});fireEvent.change(screen.getByLabelText('Titel (valfri):'),{target:{value:'Sjuksköterska'}});fireEvent.click(screen.getByRole('tab',{name:'Information'}));fireEvent.click(screen.getByRole('tab',{name:'Anpassa'}));expect(screen.getByLabelText('Namn (valfritt):')).toHaveValue('Anna Berg');expect(screen.getByLabelText('Titel (valfri):')).toHaveValue('Sjuksköterska');});
test('switches reveal number and symbol controls and clear a disabled number',()=>{render(<Example/>);fireEvent.click(screen.getByRole('switch',{name:'Siffra'}));const number=screen.getByLabelText('Siffra på skylten:');fireEvent.change(number,{target:{value:'12a'}});expect(number).toHaveValue('12');fireEvent.click(screen.getByRole('switch',{name:'Siffra'}));fireEvent.click(screen.getByRole('switch',{name:'Siffra'}));expect(screen.getByLabelText('Siffra på skylten:')).toHaveValue('');fireEvent.click(screen.getByRole('switch',{name:'Symbol'}));expect(screen.getByLabelText('Välj symbol:')).toBeVisible();expect(screen.getByRole('group',{name:'Placering'})).toBeVisible();});

test.each(['0601','0602','0603','0604','0608','0609','0614'])('%s starts in 3D without gallery or view toggle',async articleNumber=>{render(<Example article={{...product,id:articleNumber,articleNumber}}/>);expect(await screen.findByTestId('three-model')).toHaveTextContent('Reception');expect(screen.queryByRole('button',{name:'Visa i 3D'})).not.toBeInTheDocument();expect(screen.queryByLabelText('Produktbilder')).not.toBeInTheDocument();expect(screen.queryByRole('button',{name:'Nästa produktbild'})).not.toBeInTheDocument();fireEvent.change(screen.getByLabelText('Text:'),{target:{value:'Entré'}});expect(screen.getByTestId('three-model')).toHaveTextContent('Entré');});
test('3D failure automatically reveals the live fallback without adding gallery controls',async()=>{const {container}=render(<Example/>);await screen.findByTestId('three-model');expect(container.querySelector('.jsf-studio-live-preview')).toHaveAttribute('data-three','true');fireEvent.click(screen.getByRole('button',{name:'Simulera saknad 3D'}));expect(screen.queryByTestId('three-model')).not.toBeInTheDocument();expect(container.querySelector('.jsf-studio-live-preview')).toHaveAttribute('data-three','false');expect(screen.queryByLabelText('Produktbilder')).not.toBeInTheDocument();});
test('other articles retain their existing preview without 3D',()=>{render(<Example article={{...product,id:605,articleNumber:'0605'}}/>);expect(screen.queryByTestId('three-model')).not.toBeInTheDocument();expect(screen.getByRole('button',{name:'Visa produktbild 1'})).toBeVisible();});
