// The SVG handles sit above the canvas and normally receive its pointer events.
export function forwardSignEditorGestures(canvas, signal) {
  const stage = canvas.parentElement.parentElement;
  const forwardWheel = event => {
    if (!event.target.closest('.jsf-bent-direct-editor')) return;
    if (!canvas.dispatchEvent(new WheelEvent('wheel', event))) event.preventDefault();
  };
  const forwardPan = event => {
    if (event.button !== 1 || !event.target.closest('.jsf-bent-direct-editor')) return;
    event.preventDefault();
    event.stopPropagation();
    canvas.dispatchEvent(new PointerEvent('pointerdown', event));
  };
  stage.addEventListener('wheel', forwardWheel, { passive: false, signal });
  stage.addEventListener('pointerdown', forwardPan, { capture: true, signal });
}
