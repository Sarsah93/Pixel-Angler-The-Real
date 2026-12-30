/**
 * @file flatView.mjs
 * @description 납작 생선 몸을 도마에 올려 보는 자리 — 손 · 칼을 붙이기 전에 모형만 본다. 도마와 빛은 둥근 생선과 같은 것(scene.mjs)을 쓴다.
 */
import { createStage } from '../scene.mjs';
import { createFlatBody } from './flatBody.mjs';
import { FLAT } from './flatSpec.mjs';

export { FLAT };
export function createFlatView({ THREE, canvas, fish = 'gwangeo', pixelRatio = 1 }) {
  const R = new THREE.WebGLRenderer({ canvas, antialias: true, preserveDrawingBuffer: true }); R.setPixelRatio(pixelRatio); R.outputEncoding = THREE.sRGBEncoding; R.toneMapping = THREE.ACESFilmicToneMapping; R.toneMappingExposure = 0.95; R.shadowMap.enabled = true; R.shadowMap.type = THREE.PCFSoftShadowMap;
  const st = createStage(THREE, R), cam = new THREE.PerspectiveCamera(30, 1, 0.5, 300), body = createFlatBody(THREE, FLAT[fish]); st.scene.add(body.group);
  const size = () => { const w = canvas.clientWidth, h = canvas.clientHeight; R.setSize(w, h, false); cam.aspect = w / h; cam.updateProjectionMatrix(); }; size();
  return { body, cam, st, R, size, look: (p, t, fov = 30) => { cam.position.set(...p); cam.fov = fov; cam.updateProjectionMatrix(); cam.lookAt(...t); }, render: () => R.render(st.scene, cam) };
}
