import { useId, useState } from 'react';
import { getAreaGeometry, isAreaPriced } from '../../data/areaPricing';
import { isFoldedAluminium } from '../../data/aluminiumArticles';
import { dibondCornerRadius } from '../../data/dibondHelpers';
import { hangingStackFormat } from '../../data/hangingStack';
import { proofFormat } from '../../data/projectProof';
import { roadSignModel } from '../../data/roadSignModels';
import { isRoadSupplement } from '../../data/roadSupplement';

const tabs = [['content', 'Innehåll'], ['dimensions', 'Mått & utförande']];
const millimetres = value => value == null || value === '' || !Number.isFinite(Number(value))
  ? '' : `${Number(value).toLocaleString('sv-SE', { maximumFractionDigits: 3 })} mm`;

export default function ProjectSignReadOnlyFields({ product, form, marker, articles, children }) {
  const [view, setView] = useState('content');
  const id = useId();
  const sign = form.dibondSign;
  const board = form.otBoard || form.elevatorBoard;
  const area = isAreaPriced(product) ? getAreaGeometry(form) : null;
  const size = sign || board || marker || {};
  const width = millimetres(size.widthMm ?? product.widthMm);
  const height = millimetres(size.heightMm ?? product.heightMm);
  const stack = Boolean(form.hangingStack?.items?.length);
  const format = stack ? hangingStackFormat(product, form, articles) : proofFormat(product, form);
  const sides = sign?.outdoorSign?.doubleSided ?? (product.hangingSignSides ? Number(product.hangingSignSides) === 2 : null);
  const showFinish = sign && !isFoldedAluminium(product) && !roadSignModel(product) && !isRoadSupplement(product);
  const rows = [
    ['Format', area?.format || ((stack || sign?.outdoorSign || form.elevatorOrderMode === 'complete' || !width || !height) && format)],
    ['Bredd', !area && !stack && width],
    ['Höjd', !area && !stack && height],
    ['Material', marker?.material || product.material],
    ['Utförande', sides == null ? '' : sides ? 'Dubbelsidig' : 'Enkelsidig'],
    ['Hörnradie', showFinish && millimetres(dibondCornerRadius(product, sign))],
    ['Ram', showFinish && (sign.frameEnabled === false ? 'Ingen ram' : 'Svart ram (4 mm)')],
  ].filter(([, value]) => value);

  return <div className="jsf-editor-calm jsf-project-sign-readonly">
    <div className="jsf-editor-tabs" role="tablist" aria-label="Produktuppgifter">
      {tabs.map(([key, label]) => <button key={key} type="button" role="tab" id={`${id}-${key}-tab`}
        aria-selected={view === key} aria-controls={`${id}-${key}`} tabIndex={view === key ? 0 : -1}
        onClick={() => setView(key)} onKeyDown={event => {
          if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
          event.preventDefault();
          const next = event.key === 'Home' ? 'content' : event.key === 'End' ? 'dimensions' : key === 'content' ? 'dimensions' : 'content';
          setView(next);
          document.getElementById(`${id}-${next}-tab`)?.focus();
        }}>{label}</button>)}
    </div>
    <div role="tabpanel" id={`${id}-content`} aria-labelledby={`${id}-content-tab`} hidden={view !== 'content'}>
      <fieldset disabled>{children}</fieldset>
    </div>
    <div role="tabpanel" id={`${id}-dimensions`} aria-labelledby={`${id}-dimensions-tab`} hidden={view !== 'dimensions'} tabIndex={0}>
      {rows.length ? <dl>{rows.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
        : <p>Det finns inga sparade mått eller utförandeuppgifter för skylten.</p>}
    </div>
  </div>;
}
