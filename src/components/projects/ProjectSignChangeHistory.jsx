import {useEffect,useState} from 'react';
import './ProjectSignChangeHistory.css';

const dateFormat=new Intl.DateTimeFormat('sv-SE',{
  dateStyle:'short',timeStyle:'short',timeZone:'Europe/Stockholm'
});

export default function ProjectSignChangeHistory({projectId,signKey,lastEditedAt,headers}) {
  const [open,setOpen]=useState(false);
  const [result,setResult]=useState(null);
  const [error,setError]=useState('');
  const credential=headers['x-admin-password'];

  useEffect(()=>{
    if(!open)return;
    const controller=new AbortController();
    const url=`/api/projects/${encodeURIComponent(projectId)}/signs/${encodeURIComponent(signKey)}/changes`;
    setResult(null);
    setError('');
    fetch(url,{headers:{'x-admin-password':credential},signal:controller.signal,cache:'no-store'})
      .then(response=>{
        if(!response.ok)throw new Error('Kunde inte hämta ändringshistoriken.');
        return response.json();
      })
      .then(data=>{if(!controller.signal.aborted)setResult(data);})
      .catch(()=>{if(!controller.signal.aborted)setError('Kunde inte hämta ändringshistoriken. Öppna den igen för att försöka på nytt.');});
    return()=>controller.abort();
  },[open,projectId,signKey,credential,lastEditedAt]);

  return <details className="project-sign-change-history" onToggle={event=>setOpen(event.currentTarget.open)}>
    <summary>Ändringshistorik</summary>
    {open&&<>
      {error?<p role="alert">{error}</p>:!result?<p role="status">Hämtar ändringshistorik …</p>:<>
        {result.entries.length===0
          ? <p>{result.lastEditedAt
            ? <>Ändrad av beställare <time dateTime={result.lastEditedAt}>{dateFormat.format(new Date(result.lastEditedAt))}</time>. Den sparningen saknar fältvis historik.</>
            : 'Inga sparade beställarändringar.'}</p>
          : <ol className="project-sign-change-events">{result.entries.map(entry=><li key={entry.at}>
            <div className="project-sign-change-meta">
              <strong>{entry.author?.name||'Beställare utan sparat namn'}</strong>
              <time dateTime={entry.at}>{dateFormat.format(new Date(entry.at))}</time>
            </div>
            {entry.changes.length===0?<p>Den sparningen saknar fältvis historik.</p>:<ul>{entry.changes.map((change,index)=><li key={index}>
              <strong>{change.label}</strong>
              {change.before!==undefined&&<dl>
                <div><dt>Före</dt><dd>{change.before}</dd></div>
                <div><dt>Efter</dt><dd>{change.after}</dd></div>
              </dl>}
            </li>)}</ul>}
          </li>)}</ol>}
      </>}
    </>}
  </details>;
}
