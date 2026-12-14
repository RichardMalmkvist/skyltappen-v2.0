import { MOUSE } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

export function createProductOrbitControls(camera, canvas) {
  const controls = new OrbitControls(camera, canvas);
  controls.mouseButtons.MIDDLE = MOUSE.PAN;
  controls.mouseButtons.RIGHT = null;
  controls.zoomToCursor = true;

  // Prevent browser autoscroll when the wheel is pressed over the 3D view.
  canvas.addEventListener('mousedown', event => {
    if (event.button === 1) event.preventDefault();
  });

  return controls;
}
