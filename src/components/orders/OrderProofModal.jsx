import {useEffect, useRef, useState} from 'react';
import {createPortal} from 'react-dom';
import {getCartPreviewConfig} from '../../data/previewHelpers';
import {getCatalogArticles} from '../../data/catalogStore';
import {proofFormat} from '../../data/projectProof';
import {getOrderCustomer} from '../../data/orderCustomer';
import useModalFocus from '../../hooks/useModalFocus';
import FittedProductPreview from '../products/FittedProductPreview';
import ProofProduct from '../projects/ProofProduct';
import ProofZoom,{useProofZoom} from '../projects/ProofZoom';
import '../projects/ProjectProofModal.css';
import './OrderProofModal.css';

const rowsPerPage = 4;

function OrderProofImage({item, index, orderId, credential, buyerToken, product, form}) {
 const [image, setImage] = useState('');
 const [unavailable, setUnavailable] = useState(false);
 const hasOriginalPreview = item.projectOriginal && Boolean(item.proofFile || (!buyerToken && item.productionFile?.mime === 'image/svg+xml'));

 useEffect(() => {
  if (!hasOriginalPreview) return undefined;
  const controller = new AbortController();
  let url;
  fetch(`/api/orders/${encodeURIComponent(orderId)}/project-original/${index}/proof`, {
   headers: buyerToken ? {Authorization:`Bearer ${buyerToken}`} : {'x-admin-password':credential}, signal:controller.signal,
  }).then(async response => {
   if (!response.ok) throw new Error('Korrekturbilden kunde inte läsas.');
   const blob = await response.blob();
   if (controller.signal.aborted) return;
   url = URL.createObjectURL(blob);
   setImage(url);
  }).catch(() => { if (!controller.signal.aborted) setUnavailable(true); });
  return () => {controller.abort(); if (url) URL.revokeObjectURL(url);};
 }, [buyerToken, credential, hasOriginalPreview, index, orderId]);

 if (hasOriginalPreview && !unavailable) {
  return image
   ? <FittedProductPreview align="bottom" horizontalAlign="right"><img src={image} alt={product.name}/></FittedProductPreview>
   : <p role="status" className="proof-missing">Hämtar korrekturbild…</p>;
 }
 return <ProofProduct group={{product, form}} align="bottom"/>;
}

export default function OrderProofModal({order, credential, buyerToken, catalogArticles = getCatalogArticles(), onClose}) {
 const panel = useRef(null);
 const viewport=useRef(null),[zoom,setZoom]=useProofZoom(viewport);
 const [printing, setPrinting] = useState(false);
 const [savedPdf,setSavedPdf]=useState(null);
 const [pdfError,setPdfError]=useState('');
 const reference = order.orderNumber || order.submissionNumber || order.id;
 const customer = getOrderCustomer(order);
 const rows = order.cart || [];
 const pages = Array.from({length:Math.ceil(rows.length / rowsPerPage)}, (_, index) => rows.slice(index * rowsPerPage, (index + 1) * rowsPerPage));
 useModalFocus(true, panel, onClose);
 useEffect(()=>{
  if(!buyerToken||order.source!=='project')return;
  const controller=new AbortController();
  let url;
  fetch(`/api/account/orders/${encodeURIComponent(order.id)}/proof`,{
   headers:{Authorization:`Bearer ${buyerToken}`},signal:controller.signal,cache:'no-store'
  }).then(async response=>{
   if(response.status===404)return;
   if(!response.ok)throw new Error('Kunde inte hämta orderns sparade korrektur.');
   const blob=await response.blob();
   if(controller.signal.aborted)return;
   url=URL.createObjectURL(blob);
   setSavedPdf(url);
  }).catch(error=>{if(!controller.signal.aborted)setPdfError(error.message);});
  return()=>{controller.abort();if(url)URL.revokeObjectURL(url);};
 },[buyerToken,order.id,order.source]);

 async function print() {
  setPrinting(true);
  const title = document.title;
  try {
   await document.fonts?.ready;
   if (!panel.current) return;
   await Promise.allSettled(Array.from(panel.current.querySelectorAll('img'), image => image.decode?.()));
   if (!panel.current) return;
   document.title = `${buyerToken?'Korrektur':'Internt_korrektur'}_${String(reference).replace(/[^a-z0-9_-]/gi,'_')}`;
   document.body.classList.add('jsf-print-project-proof');
   window.print();
  } finally {
   document.title = title;
   document.body.classList.remove('jsf-print-project-proof');
   setPrinting(false);
  }
 }

 const title = buyerToken ? 'Korrektur' : 'Internt korrektur';
 return createPortal(<div ref={panel} className="project-proof-overlay project-proof-review order-proof-overlay" role="dialog" aria-modal="true" aria-label={`${title} ${reference}`} tabIndex={-1}>
  <div className="proof-toolbar">
   <div><strong>{title} {reference}</strong><small>Utseende enligt orderns sparade uppgifter</small></div>
   {savedPdf&&<a className="proof-open-pdf" href={savedPdf} target="_blank" rel="noopener noreferrer">Öppna sparad PDF</a>}
   <button type="button" disabled={printing || !rows.length} onClick={print}>Skriv ut / spara PDF</button>
   <button type="button" onClick={onClose}>Stäng</button>
  </div>
  <ProofZoom zoom={zoom} setZoom={setZoom}/>
  <div className="proof-viewport" ref={viewport}>
  {pdfError&&<p className="proof-alert" role="alert">{pdfError}</p>}
  {!rows.length && <p className="proof-progress">Ordern har inga artiklar.</p>}
  <div className="proof-pages" style={{'--proof-zoom':zoom/100}}>
   {pages.map((items, pageIndex) => <section className={`proof-page${items.length === 1 ? ' proof-page-single' : items.length > 2 ? ' order-proof-page-grid' : ''}`} key={pageIndex}>
    <header className="proof-page-header">
     <div><small>{title.toUpperCase()}</small><h2>{reference}</h2>{customer && <p>{customer}</p>}</div>
     <img className="order-proof-logo" src="/jsf-logo.jpg" alt="Jönköpings Skyltfabrik"/>
    </header>
    <div className="proof-products">
     {items.map((item, index) => {
      const rowIndex = pageIndex * rowsPerPage + index;
      const articleId = item.articleId || item.badgeId;
      const article = catalogArticles.find(entry => (articleId && String(entry.id) === String(articleId)) || (item.articleNumber && entry.articleNumber === item.articleNumber));
      const form = {...item, ...item.configuration};
      const previewType = form.previewType || article?.previewType || getCartPreviewConfig(form).previewType;
      const product = {...article, ...form, id:article?.id || articleId, previewType, image:item.image || article?.image, name:item.badgeName || item.productName || item.name || article?.name || 'Artikel'};
      return <article className="proof-product" key={item.id || rowIndex}>
       <div className="proof-product-image"><OrderProofImage item={item} index={rowIndex} orderId={order.id} credential={credential} buyerToken={buyerToken} product={product} form={form}/></div>
       <div className="proof-product-info">
        {item.articleNumber && <strong>Art.nr {item.articleNumber}</strong>}
        <h3>{product.name}</h3>
        <p>{proofFormat(product, form) || item.format}<br/>Antal: {item.quantity || 1} st</p>
        {item.position && <p>{item.position}</p>}
       </div>
      </article>;
     })}
    </div>
    <footer className="proof-page-footer"><span>Bilderna visas inte i skala.</span><span>{pageIndex + 1} / {pages.length}</span></footer>
   </section>)}
  </div>
  </div>
 </div>, document.body);
}
