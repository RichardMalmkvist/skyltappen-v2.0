export default function DoorHeadingFields({Field, productForm:form, updateFormValue:set, inputStyle, panel, placeholder}) {
  const extra = form.doorUseLine2 ? form.doorExtra : form.customTextLine2;
  const first = form.doorHeading || form.customText || form.customTextLine1 || '';
  const id = panel === 'middle' ? 'doorExtra' : 'doorHeading';
  const label = panel === 'middle' ? 'Text i mittdelen' : panel ? 'Text i överdelen' : 'Text';
  const value = panel === 'middle' ? form.doorExtra || '' : [first,...(!panel&&(form.doorUseLine2||extra) ? [extra || ''] : [])].join('\n');
  function change(value) {
    const next = value.replace(/\r\n?/g,'\n').split('\n').slice(0,3);
    if (panel === 'middle') {
      const text = next.join('\n');
      set('doorExtra',text);
      set('doorUseLine2',Boolean(text));
      set('customTextLine2','');
      return;
    }
    set('doorHeading',panel ? next.join('\n') : next[0]);
    set('customText','');
    set('customTextLine1','');
    if (!panel) {
      set('doorExtra',next.slice(1).join('\n'));
      set('doorUseLine2',next.length>1);
      set('customTextLine2','');
    }
  }
  return <Field label={label} htmlFor={id}>
    <textarea id={id} rows={3} style={inputStyle} placeholder={placeholder} value={value}
      onKeyDown={event=>{
        const {value,selectionStart,selectionEnd}=event.currentTarget;
        if(event.key==='Enter'&&value.split('\n').length>=3&&!value.slice(selectionStart,selectionEnd).includes('\n'))event.preventDefault();
      }} onChange={event=>change(event.target.value)}/>
  </Field>;
}
