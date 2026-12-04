// Shared by the browser and project-to-order conversion.
const {HANGING_TARGET_KEYS,hangingTargetFields,hangingTargetError,hangingTextLine,isDoubleLineHangingSign,missingHangingTextRow}=require('./hangingTargetLayout');
const BACK_SELECTION_KEYS = {arrowPlacement:"backArrowPlacement", arrowDirection:"backArrowDirection", leftArrowDirection:"backLeftArrowDirection", rightArrowDirection:"backRightArrowDirection", hangingSignSymbol:"backHangingSignSymbol", hangingSignSymbols:"backHangingSignSymbols", hangingUseSymbols:"backHangingUseSymbols", hangingUseTargets:"backHangingUseTargets"};
Object.assign(BACK_SELECTION_KEYS,{hangingSymbolPosition:'backHangingSymbolPosition',hangingSymbolRowAssignments:'backHangingSymbolRowAssignments',hangingTargetPosition:'backHangingTargetPosition',hangingTargetRows:'backHangingTargetRows',hangingTargetRowAssignments:'backHangingTargetRowAssignments',hangingSignWithoutText:'backHangingSignWithoutText'});
function customizeHangingBack(form,checked,defaultText=''){
  if(!checked||form.hangingBackInitialized||form.hangingSignDifferentBackText)return {...form,hangingSignDifferentBackText:checked};
  const placement=({left:'right',right:'left'})[form.arrowPlacement]||'none';
  const direction=({left:'right',right:'left'})[form.arrowDirection]||form.arrowDirection||'';
  return {...form,hangingSignDifferentBackText:true,hangingBackInitialized:true,
    backTextLine1:defaultText||form.customTextLine1||form.customText||'',backTextLine2:form.customTextLine2||'',
    backArrowPlacement:placement,backArrowDirection:direction,
    backLeftArrowDirection:placement==='left'?direction||'none':'none',
    backRightArrowDirection:placement==='right'?direction||'none':'none',
    ...Object.fromEntries(HANGING_TARGET_KEYS.map(key=>[BACK_SELECTION_KEYS[key],hangingTargetFields(form)[key]])),
    backHangingSignSymbols:form.hangingSignSymbols||(form.hangingSignSymbol&&form.hangingSignSymbol!=='none'?[form.hangingSignSymbol]:[]),
    backHangingSignSymbol:form.hangingSignSymbol||'none',backHangingUseSymbols:form.hangingUseSymbols,backHangingUseTargets:form.hangingUseTargets};
}
function isDoubleSidedHangingSign(product = {}) {
  const hanging = product.productType === "pendlad_skylt" || product.previewType === "hanging_sign" || Boolean(product.hangingSignPreset);
  if (!hanging) return false;
  if (product.hangingSignSides != null) return Number(product.hangingSignSides) === 2;
  return [302, 304, 306, 308].includes(Number(product.badgeId || product.id));
}
function getHangingBackTextFields(product, form = {}) {
  const hangingSignDifferentBackText = isDoubleSidedHangingSign(product) && Boolean(form.hangingSignDifferentBackText);
  return {
    ...Object.fromEntries(Object.values(BACK_SELECTION_KEYS).map(key=>[key, hangingSignDifferentBackText ? form[key] : undefined])),
    hangingSignDifferentBackText,
    backTextLine1: hangingSignDifferentBackText&&!form.backHangingSignWithoutText ? hangingTextLine(form.backTextLine1) : "",
    backTextLine2: hangingSignDifferentBackText&&!form.backHangingSignWithoutText && isDoubleLineHangingSign(product, form) ? hangingTextLine(form.backTextLine2) : "",
  };
}
function hangingBackTextError(product, form = {}) {
  const fields = getHangingBackTextFields(product, form);
  if (!fields.hangingSignDifferentBackText) return null;
  const back=getHangingBackForm(form),targetError=hangingTargetError(product,back,form.hangingSignSymbolAssets||[]);
  if(targetError)return targetError;
  if (!back.hangingSignWithoutText) {
   const missing=isDoubleLineHangingSign(product,form)?missingHangingTextRow(product,back,form.hangingSignSymbolAssets||[]):fields.backTextLine1?0:1;
   if(missing)return `Fyll i baksidans text rad ${missing}.`;
  }
  if (form.backArrowPlacement && form.backArrowPlacement !== "none" && !form.backArrowDirection) return "Välj pilriktning för baksidan.";
  return null;
}
function getHangingBackForm(form = {},product=form) {
  if (!form.hangingSignDifferentBackText||(form.hangingSplit&&form.hangingSplit.back!==false&&product.hangingSignBackDefaultText)) return product.hangingSignBackDefaultText?{...form,customText:product.hangingSignBackDefaultText,customTextLine1:product.hangingSignBackDefaultText,customTextLine2:'',hangingSignWithoutText:false,hangingSignSymbols:[],hangingSignSymbol:'none',hangingUseSymbols:false,hangingUseTargets:false}:form;
  return {...form, extraFields: undefined, ...Object.fromEntries(Object.entries(BACK_SELECTION_KEYS).map(([key, backKey])=>[key,form[backKey]])), customText: form.backTextLine1 || "", customTextLine1: form.backTextLine1 || "", customTextLine2: form.backTextLine2 || ""};
}
module.exports = {BACK_SELECTION_KEYS, customizeHangingBack, isDoubleSidedHangingSign, isDoubleLineHangingSign, getHangingBackTextFields, hangingBackTextError, getHangingBackForm};
