import {useEffect, useState} from 'react';
import {readApiResponse} from '../../data/apiResponse';
import HomepageNotice from '../../components/layout/HomepageNotice';
import {compressHomepageImage} from '../../data/prepareHomepageImage';
import './HomepageNoticeEditor.css';

const endpoint = '/api/admin/homepage-notice';

export default function HomepageNoticeEditor({adminPassword}) {
  const [draft, setDraft] = useState(null);
  const [banners, setBanners] = useState([]);
  const [selecting, setSelecting] = useState(false);
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const busy = saving || uploading || selecting;
  const notice = draft && {
    bannerId:draft.bannerId ?? null,
    imageSrc:draft.imageSrc || '', imageAlt:draft.imageAlt || 'Meddelande från Jönköpings Skyltfabrik',
    scrolling:Boolean(draft.scrolling), allPages:Boolean(draft.allPages),
    imageLayout:draft.imageLayout || 'fill',
    enabled:Boolean(draft.enabled), heading:draft.heading || '', message:draft.message || '',
    startsOn:draft.startsOn || '', endsOn:draft.endsOn || '', tone:draft.tone || 'neutral', snow:Boolean(draft.snow),
  };

  useEffect(() => {
    const controller = new AbortController();
    fetch(endpoint, {headers: {'x-admin-password': adminPassword}, signal: controller.signal})
      .then(readApiResponse)
      .then(({notice, bannerId, banners}) => {
        if (controller.signal.aborted) return;
        setDraft({...notice, bannerId});
        setBanners(banners || []);
      })
      .catch(() => { if (!controller.signal.aborted) setError('Kunde inte hämta startsidemeddelandet.'); });
    return () => controller.abort();
  }, [adminPassword, retry]);

  function change(patch) {
    setDraft(previous => ({...previous, ...patch}));
    setSaved(false);
  }

  async function selectBanner(id) {
    setSelecting(true);
    setError('');
    setSaved(false);
    try {
      const response = await fetch(`${endpoint}?bannerId=${encodeURIComponent(id)}`, {headers:{'x-admin-password':adminPassword}});
      const {notice, bannerId, banners} = await readApiResponse(response);
      setDraft({...notice,bannerId});
      setBanners(banners);
    } catch (failure) {setError(failure.message);}
    finally {setSelecting(false);}
  }

  async function chooseImage(file) {
    if (!file) return;
    setUploading(true);
    setError('');
    try {
      const imageSrc = await compressHomepageImage(file, {transparent: true});
      const imageAlt = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim().slice(0, 240);
      change({bannerId:null, imageSrc, imageAlt, enabled:true, heading:'', message:'', startsOn:'', endsOn:'',
        tone:'neutral', snow:false, imageLayout:'fill'});
    }
    catch (failure) { setError(failure.message); }
    finally { setUploading(false); }
  }

  async function save(event) {
    event.preventDefault();
    setSaving(true);
    setError('');
    setSaved(false);
    try {
      const response = await fetch(endpoint, {
        method: 'PUT', headers: {'x-admin-password': adminPassword, 'Content-Type': 'application/json'},
        body: JSON.stringify(notice),
      });
      const {notice: storedNotice, bannerId, banners} = await readApiResponse(response);
      setDraft({...storedNotice,bannerId});
      if (banners) setBanners(banners);
      setSaved(true);
    } catch (failure) { setError(failure.message || 'Meddelandet kunde inte sparas.'); }
    finally { setSaving(false); }
  }

  return <section className="groups-featured-manager homepage-notice-editor" aria-labelledby="homepage-notice-heading">
    <h2 id="homepage-notice-heading">Startsidemeddelande</h2>
    <p>Välj en sparad banner eller ladda upp en ny. Du kan dölja en banner och visa den igen senare.</p>
    {error && <p role="alert" className="groups-image-error">{error}</p>}
    {!draft && (error ? <button type="button" onClick={() => {setError(''); setRetry(value => value + 1);}}>Försök igen</button> : <p role="status">Hämtar meddelandet…</p>)}
    {draft && <form onSubmit={save}>
      <fieldset disabled={busy} aria-label="Redigera startsidemeddelande">
        {banners.length > 0 && <label>Sparade banners<select value={notice.bannerId ?? ''} onChange={event => selectBanner(event.target.value)}>
          <option value="" disabled>Ny banner</option>
          {banners.map(banner => <option key={banner.id} value={banner.id}>{banner.name} ({banner.enabled ? 'visas' : 'dold'})</option>)}
        </select></label>}
        <label>Bannerbild<input type="file" accept="image/jpeg,image/png,image/webp" onChange={event => {
          const file = event.currentTarget.files[0]; event.currentTarget.value = ''; chooseImage(file);
        }}/></label>
        <label className="homepage-notice-checkbox"><input type="checkbox" checked={notice.enabled} disabled={!notice.imageSrc && !notice.message} onChange={event => change({enabled:event.target.checked})}/>Visa startsidemeddelandet</label>
        <label className="homepage-notice-checkbox"><input type="checkbox" checked={notice.scrolling} onChange={event => change({scrolling:event.target.checked})}/>Rulla bilden</label>
        <label className="homepage-notice-checkbox"><input type="checkbox" checked={notice.allPages} onChange={event => change({allPages:event.target.checked})}/>Visa även på övriga sidor i beställningsportalen</label>
      </fieldset>
      {(notice.imageSrc || notice.message) && <div className="homepage-notice-preview"><p>Förhandsvisning</p><HomepageNotice notice={notice}/></div>}
      {uploading && <p role="status">Läser in bilden…</p>}
      <button className="homepage-notice-save" type="submit" disabled={busy || (!notice.imageSrc && !notice.message)}>{saving ? 'Sparar…' : 'Spara meddelande'}</button>
      {saved && <p role="status">Meddelandet har sparats.</p>}
    </form>}
  </section>;
}
