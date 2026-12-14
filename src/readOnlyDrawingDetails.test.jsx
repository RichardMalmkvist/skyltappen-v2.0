import React from 'react';
import {render,screen,fireEvent,within,cleanup} from '@testing-library/react';
import '@testing-library/jest-dom';
import ProjectDrawingPlanner from './pages/admin/ProjectDrawingPlanner';
import {newDibondSign} from './data/dibondHelpers';
jest.mock('./data/browserPdf',()=>({openPdf:()=>({promise:Promise.resolve({numPages:1,getPage:async()=>({getViewport:({scale})=>({width:600*scale,height:400*scale}),render:()=>({promise:Promise.resolve(),cancel:()=>{}})}),destroy:()=>{}}),destroy:()=>{}})}));
jest.mock('./pages/admin/DrawingDetailLayer',()=>()=>null);
const article={id:'sign',articleNumber:'0601',name:'Taktil rumsfunktionsskylt',previewType:'door_sign',productType:'dorrskylt',doorSignTextEnabled:true,doorSignTextConfig:{layoutMode:'tactile'},fields:{customText:true,quantity:true},format:'192 × 93,75 mm'};
const marker={id:'marker',articleId:'sign',position:'S001',page:1,x:.5,y:.5,text:'LABORATORIET',notes:'Rum 102012',configuration:{customText:'LABORATORIET'}};
const drawing={id:'drawing',name:'Plan 2',markers:[marker]},project={id:'project',number:'PRJ-1003',drawings:[drawing]};
beforeEach(()=>{global.fetch=jest.fn(async()=>({ok:true,arrayBuffer:async()=>new ArrayBuffer(1)}));jest.spyOn(HTMLCanvasElement.prototype,'getContext').mockReturnValue({measureText:()=>({width:100})});});
afterEach(()=>{cleanup();jest.restoreAllMocks();});
test.each([false,true])('Read-only marker clicks show the real preview, notes and disabled fields (library=%s)',async registerMode=>{
 render(<ProjectDrawingPlanner readOnly registerMode={registerMode} registerUrl="/library-test" project={project} drawing={drawing} headers={{}} catalog={{articles:[article],categories:[]}} onClose={()=>{}}/>);
 const position=await screen.findByTitle(/S001 – 0601/);position.focus();fireEvent.click(position);
 const dialog=screen.getByRole('dialog',{name:'Visa skylt'});
 expect(within(dialog).getByLabelText('Produktfoto med anpassningsbar textyta')).toBeInTheDocument();
 expect(within(dialog).getByDisplayValue('LABORATORIET')).toBeDisabled();expect(within(dialog).getByDisplayValue('Rum 102012')).toBeDisabled();
 expect(within(dialog).getByText('Taktil rumsfunktionsskylt')).toBeInTheDocument();expect(within(dialog).getByText('LABORATORIET',{selector:'text'})).toBeInTheDocument();
 for(const name of [/Byt artikel/,/Spara skylt/,/Spara befintlig/,/Ta bort skylt/])expect(within(dialog).queryByRole('button',{name})).not.toBeInTheDocument();
 fireEvent.submit(dialog.querySelector('form'));
 expect(fetch.mock.calls.every(([,options])=>!options?.method||options.method==='GET')).toBe(true);
 fireEvent.keyDown(document,{key:'Escape'});expect(screen.queryByRole('dialog')).not.toBeInTheDocument();expect(position).toHaveFocus();
});
test('Missing articles show the saved information without exposing the article picker',async()=>{
 render(<ProjectDrawingPlanner readOnly project={project} drawing={drawing} headers={{}} catalog={{articles:[],categories:[]}} onClose={()=>{}}/>);
 fireEvent.click(await screen.findByTitle(/S001/));const dialog=screen.getByRole('dialog',{name:'Visa skylt'});
 expect(dialog).toHaveTextContent('Artikeln saknas');expect(dialog).toHaveTextContent('LABORATORIET');expect(dialog).toHaveTextContent('Rum 102012');expect(within(dialog).queryByText('Alla artiklar')).not.toBeInTheDocument();
});
test('Admin retains editable fields and save/delete actions',async()=>{
 render(<ProjectDrawingPlanner project={project} drawing={drawing} headers={{}} catalog={{articles:[article],categories:[]}} onClose={()=>{}}/>);
 fireEvent.click(await screen.findByTitle(/S001 – 0601/));const dialog=screen.getByRole('dialog',{name:'Välj och anpassa skylt'});
 expect(within(dialog).getByDisplayValue('LABORATORIET')).toBeEnabled();expect(within(dialog).getByRole('button',{name:'Spara skylt i projektet'})).toBeEnabled();expect(within(dialog).getByRole('button',{name:'Ta bort skylt'})).toBeEnabled();
});

test('assigned buyer saves the selected drawing sign and sees the change on its row',async()=>{
 const onSaved=jest.fn();
 fetch.mockImplementation(async (url,options)=>{
  if(options?.method==='PATCH'){
   expect(url).toBe('/api/projects/project/signs/drawing%3Adrawing%3Amarker/buyer-edit');
   const body=JSON.parse(options.body);
   expect(body.expectedUpdatedAt).toBeNull();
   expect(body.configuration.customText).toBe('Nytt laboratorium');
   return {ok:true,json:async()=>({sign:{...marker,text:body.text,configuration:body.configuration,buyerEditedAt:'2026-12-14T10:00:00Z'}})};
  }
  return {ok:true,arrayBuffer:async()=>new ArrayBuffer(1)};
 });
 render(<ProjectDrawingPlanner readOnly canEditExistingSigns project={project} drawing={drawing} headers={{}} catalog={{articles:[article],categories:[]}} onClose={()=>{}} onSaved={onSaved}/>);
 fireEvent.click(await screen.findByTitle(/S001 – 0601/));
 const dialog=screen.getByRole('dialog',{name:'Välj och anpassa skylt'});
 expect(within(dialog).queryByRole('button',{name:'Ta bort skylt'})).not.toBeInTheDocument();
 fireEvent.change(within(dialog).getByDisplayValue('LABORATORIET'),{target:{value:'Nytt laboratorium'}});
 fireEvent.click(within(dialog).getByRole('button',{name:'Spara skylt i projektet'}));
 expect(await screen.findByText('Ändrad av beställare')).toBeInTheDocument();
 expect(onSaved).toHaveBeenCalledTimes(1);
});

test('admin opens the change history on the drawing marker and sees the date and values',async()=>{
 const at='2026-12-14T10:15:00Z';
 const updated={...marker,buyerEditedAt:at};
 const plan={...drawing,markers:[updated]};
 fetch.mockImplementation(async url=>String(url).endsWith('/changes')
  ? {ok:true,json:async()=>({lastEditedAt:at,entries:[{at,changes:[{label:'Bredd',before:'650 mm',after:'700 mm'}]}]})}
  : {ok:true,arrayBuffer:async()=>new ArrayBuffer(1)});
 render(<ProjectDrawingPlanner project={project} drawing={plan} headers={{'x-admin-password':'admin'}} catalog={{articles:[article],categories:[]}} onClose={()=>{}}/>);
 fireEvent.click(await screen.findByTitle(/S001 – 0601/));
 const dialog=screen.getByRole('dialog',{name:'Välj och anpassa skylt'});
 fireEvent.click(within(dialog).getByText('Ändringshistorik'));
 expect(await within(dialog).findByText('700 mm')).toBeInTheDocument();
 expect(within(dialog).getByText('650 mm')).toBeInTheDocument();
 expect(dialog.querySelector(`time[datetime="${at}"]`)).toHaveTextContent('11:15');
 expect(fetch).toHaveBeenCalledWith('/api/projects/project/signs/drawing%3Adrawing%3Amarker/changes',expect.objectContaining({headers:{'x-admin-password':'admin'}}));
});

test.each([false,true])('A buyer can open saved dimensions and finish details (standalone=%s)', async signOnly => {
 const dibond = {id:'dibond',articleNumber:'0706',name:'Dibondskylt',format:'Max 900 × 900 mm',previewType:'dibond_sign',fields:{dibond:true},material:'Dibond'};
 const savedSign = {...marker,articleId:dibond.id,unplaced:signOnly,configuration:{dibondSign:{
  ...newDibondSign(dibond),widthMm:725,heightMm:630,frameEnabled:false,cornerRadiusMm:5,cornerRadiusAuto:false,
 }}};
 const plan = {...drawing,markers:[savedSign]};
 const onClose = jest.fn();
 render(<ProjectDrawingPlanner readOnly signOnly={signOnly} initialSign={signOnly ? savedSign : null} project={project} drawing={plan} headers={{}} catalog={{articles:[dibond],categories:[]}} onClose={onClose}/>);
 if (!signOnly) fireEvent.click(await screen.findByTitle(/S001 – 0706/));
 const dialog = await screen.findByRole('dialog',{name:'Visa skylt'});
 const tabs = within(dialog).getByRole('tablist',{name:'Produktuppgifter'});
 const dimensions = within(tabs).getByRole('tab',{name:'Mått & utförande'});
 expect(dimensions).toBeEnabled();
 fireEvent.keyDown(within(tabs).getByRole('tab',{name:'Innehåll'}),{key:'ArrowRight'});
 expect(dimensions).toHaveFocus();
 const panel = within(dialog).getByRole('tabpanel',{name:'Mått & utförande'});
 for(const [label,value] of [['Bredd','725 mm'],['Höjd','630 mm'],['Material','Dibond'],['Hörnradie','5 mm'],['Ram','Ingen ram']]) {
  expect(within(panel).getByText(label,{selector:'dt'}).nextElementSibling).toHaveTextContent(value);
 }
 fireEvent.click(within(tabs).getByRole('tab',{name:'Innehåll'}));
 expect(within(dialog).getByLabelText('Anteckningar')).toBeDisabled();
 expect(within(dialog).queryByRole('button',{name:'Spara skylt i projektet'})).not.toBeInTheDocument();
 expect(fetch.mock.calls.every(([,options])=>!options?.method||options.method==='GET')).toBe(true);
 if (signOnly) {
  fireEvent.click(within(dialog).getAllByRole('button',{name:'Stäng'}).at(-1));
  expect(onClose).toHaveBeenCalledTimes(1);
 }
});
