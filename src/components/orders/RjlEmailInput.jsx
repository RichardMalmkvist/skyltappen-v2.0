import { RJL_EMAIL_SUFFIX } from '../../data/portalOrderEmail';

export default function RjlEmailInput({ value = '', onChange, style, ...props }) {
  const hasRjlSuffix = value.toLowerCase().endsWith(RJL_EMAIL_SUFFIX);
  const localPart = hasRjlSuffix ? value.slice(0, -RJL_EMAIL_SUFFIX.length) : value;

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
      <input
        {...props}
        type="text"
        inputMode="email"
        autoComplete="email"
        autoCapitalize="none"
        spellCheck={false}
        value={localPart}
        onChange={event => {
          const entered = event.target.value.trim();
          onChange(entered && !entered.includes('@') ? entered + RJL_EMAIL_SUFFIX : entered);
        }}
        style={{ ...style, minWidth: 0, flex: 1 }}
      />
      {!localPart.includes('@') && <span style={{ fontSize: 13 }}>{RJL_EMAIL_SUFFIX}</span>}
    </div>
  );
}
