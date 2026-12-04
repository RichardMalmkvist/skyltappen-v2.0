import React from 'react';
import {render,screen,fireEvent,waitFor,cleanup,act,within} from '@testing-library/react';
import '@testing-library/jest-dom';
import ProjectDrawingPlanner from './pages/admin/ProjectDrawingPlanner';
import {projectSigns} from './data/projectSigns';
import {projectProofGroups} from './data/projectProof';
jest.mock('./data/browserPdf',()=>({openPdf:jest.fn()}));
const drawing={id:'d',name:'Plan 1',markers:[]},existing={id:'s',kind:'svg',name:'Corel original',position:'S001',widthMm:400,heightMm:300,quantity:1,price:100,productionFile:{id:'p',mime:'application/pdf'},proofFile:{id:'f',mime:'image/png'}};
const project={id:'p',drawings:[drawing],signs:[existing]},headers={'x-admin-password':'test'},catalog={articles:[],categories:[]};
afterEach(()=>{cleanup();jest.restoreAllMocks();});
function setup(){const onSaved=jest.fn();global.fetch=jest.fn(async(url,options)=>{if(String(url).includes('/preview'))return {ok:true,blob:async()=>new Blob(['image'])};if(options?.method==='POST'){const placed={...existing,unplaced:false,page:1,x:.25,y:.5};return {ok:true,json:async()=>({sign:placed,project:{...project,signs:[],drawings:[{...drawing,markers:[placed]}]}})};}return {ok:false};});global.URL.createObjectURL=jest.fn(()=> 'blob:test');global.URL.revokeObjectURL=jest.fn();render(<ProjectDrawingPlanner project={project} drawing={drawing} headers={headers} catalog={catalog} onClose={()=>{}} onSaved={onSaved}/>);fireEvent.click(screen.getByRole('button',{name:'+ Placera skylt'}));const stage=document.querySelector('.jsf-planner-stage');stage.getBoundingClientRect=()=>({left:0,top:0,width:1000,height:1000});fireEvent.click(stage,{clientX:250,clientY:500});return {onSaved};}
test('Drawing picker offers the same Corel upload dialog with the chosen location',async()=>{setup();fireEvent.click(screen.getByRole('button',{name:'Importera skylt från Corel'}));expect(screen.getByRole('dialog',{name:'Importera skylt'})).toBeInTheDocument();expect(screen.getByLabelText(/Korrekturbild/)).toHaveAttribute('type','file');expect(screen.getByLabelText(/Produktionsfil/)).toHaveAttribute('type','file');fireEvent.change(screen.getByLabelText('Benämning'),{target:{value:'Ny Corel'}});fireEvent.change(screen.getByLabelText(/Produktionsfil/),{target:{files:[new File(['%PDF-original'],'original.pdf',{type:'application/pdf'})]}});fireEvent.change(screen.getByLabelText('Bredd (mm)'),{target:{value:'400'}});fireEvent.change(screen.getByLabelText('Höjd (mm)'),{target:{value:'300'}});fireEvent.click(screen.getByRole('button',{name:'Spara skylt'}));await waitFor(()=>expect(fetch).toHaveBeenCalledWith('/api/projects/p/signs',expect.objectContaining({method:'POST'})));const body=JSON.parse(fetch.mock.calls.find(([url,options])=>url==='/api/projects/p/signs'&&options?.method==='POST')[1].body);expect(body.kind).toBe('svg');expect(body.placement).toEqual({drawingId:'d',page:1,x:.25,y:.5});});
test('Existing imported sign is placed from the list without uploading or duplicating its original',async()=>{const {onSaved}=setup();fireEvent.click(screen.getByRole('button',{name:/S001 · Corel original/}));await waitFor(()=>expect(onSaved).toHaveBeenCalled());expect(fetch).toHaveBeenCalledWith('/api/projects/p/signs/s/place',expect.objectContaining({method:'POST',body:JSON.stringify({drawingId:'d',page:1,x:.25,y:.5})}));const marker=screen.getByRole('button',{name:'001'});fireEvent.click(marker);expect(screen.getByRole('dialog',{name:'Skyltuppgifter'})).toBeInTheDocument();await act(async()=>{await Promise.resolve();});});
test('Placed Corel sign remains an original in the shared sign list and proof',()=>{const marker={...existing,page:1,x:.2,y:.3,unplaced:false,proofImage:'data:image/png;base64,eA=='};const p={...project,signs:[],drawings:[{...drawing,markers:[marker]}]};expect(projectSigns(p)[0]).toMatchObject({kind:'svg',key:'drawing:d:s',drawingId:'d'});const groups=projectProofGroups(p,[]);expect(groups[0].product.image).toBe(marker.proofImage);expect(groups[0].locations[0]).toMatchObject({drawingId:'d',unplaced:false});});

test('A saved original can be duplicated and the placed copy can be deleted from its details',async()=>{
 const source={...existing,page:1,x:.2,y:.3,unplaced:false};
 const copy={...source,id:'copy',position:'S002',x:.4,y:.6};
 const currentDrawing={...drawing,markers:[source]};
 const currentProject={...project,signs:[],drawings:[currentDrawing]};
 const onSaved=jest.fn();
 global.fetch=jest.fn(async(_url,options)=>{
  if(options?.method==='POST')return {ok:true,json:async()=>({sign:copy,project:{...currentProject,drawings:[{...drawing,markers:[source,copy]}]}})};
  if(options?.method==='DELETE')return {ok:true,json:async()=>({drawing:currentDrawing})};
  return {ok:true,blob:async()=>new Blob(['original'])};
 });
 URL.createObjectURL=jest.fn(()=>'blob:test');
 URL.revokeObjectURL=jest.fn();
 const {container}=render(<ProjectDrawingPlanner project={currentProject} drawing={currentDrawing} headers={headers} catalog={catalog} onClose={()=>{}} onSaved={onSaved}/>);
 fireEvent.click(screen.getByRole('button',{name:'001'}));
 const dialog=within(screen.getByRole('dialog',{name:'Skyltuppgifter'}));
 fireEvent.click(dialog.getByRole('tab',{name:'Filer'}));
 fireEvent.click(dialog.getByRole('button',{name:'Duplicera skylt'}));
 expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
 expect(screen.getByText('Kopia av S001 – klicka på ritningen för att placera kopian.')).toBeVisible();
 expect(fetch.mock.calls.some(([,options])=>options?.method==='POST')).toBe(false);
 const stage=container.querySelector('.jsf-planner-stage');
 stage.getBoundingClientRect=()=>({left:0,top:0,width:1000,height:1000});
 fireEvent.click(stage,{clientX:400,clientY:600});
 await waitFor(()=>expect(onSaved).toHaveBeenCalledTimes(1));
 expect(fetch).toHaveBeenCalledWith('/api/projects/p/signs/drawing%3Ad%3As/duplicate',expect.objectContaining({
  method:'POST',body:JSON.stringify({placement:{drawingId:'d',page:1,x:.4,y:.6}}),
 }));
 expect(screen.getByRole('button',{name:'001'})).toBeInTheDocument();
 expect(screen.getByRole('button',{name:'002'})).toBeInTheDocument();
 HTMLDialogElement.prototype.showModal=function(){this.setAttribute('open','');};
 HTMLDialogElement.prototype.close=function(){this.removeAttribute('open');};
 fireEvent.click(screen.getByRole('button',{name:'002'}));
 const copyDetails=within(screen.getByRole('dialog',{name:'Skyltuppgifter'}));
 fireEvent.click(copyDetails.getByRole('button',{name:'Ta bort skylt'}));
 fireEvent.click(within(screen.getByRole('dialog',{name:'Ta bort skylt?'})).getByRole('button',{name:'Avbryt'}));
 expect(fetch.mock.calls.some(([,options])=>options?.method==='DELETE')).toBe(false);
 fireEvent.click(copyDetails.getByRole('button',{name:'Ta bort skylt'}));
 const confirmation=within(screen.getByRole('dialog',{name:'Ta bort skylt?'}));
 expect(confirmation.getByText('S002',{selector:'strong'})).toBeVisible();
 fireEvent.click(confirmation.getByRole('button',{name:'Ta bort skylt'}));
 await waitFor(()=>expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
 expect(fetch).toHaveBeenCalledWith('/api/projects/p/drawings/d/markers/copy',expect.objectContaining({method:'DELETE'}));
 expect(screen.queryByRole('button',{name:'002'})).not.toBeInTheDocument();
 expect(screen.getByRole('button',{name:'001'})).toBeInTheDocument();
});
