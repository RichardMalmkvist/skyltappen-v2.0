import OptionSwitch from '../forms/OptionSwitch';

export default function DoorSideTextFields({ Field, productForm, updateFormValue, inputStyle }) {
  const enabled = productForm.doorUseSideText ?? Boolean(productForm.doorSideText?.trim());
  return <>
    <OptionSwitch label="Text bredvid siffran" checked={enabled} onChange={checked => {
      updateFormValue('doorUseSideText', checked);
      if (!checked) updateFormValue('doorSideText', '');
    }} />
    {enabled && <>
      <Field label="Sidotext" htmlFor="doorSideText">
        <input id="doorSideText" type="text" maxLength={80} style={inputStyle}
          value={productForm.doorSideText || ''}
          onChange={event => updateFormValue('doorSideText', event.target.value)} />
      </Field>
      <Field label="Textens placering" htmlFor="doorSideTextSide">
        <select id="doorSideTextSide" style={inputStyle} value={productForm.doorSideTextSide || 'right'}
          onChange={event => updateFormValue('doorSideTextSide', event.target.value)}>
          <option value="left">Vänster</option>
          <option value="right">Höger</option>
        </select>
      </Field>
    </>}
  </>;
}
