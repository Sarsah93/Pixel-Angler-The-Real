/**
 * @file scene.mjs
 * @description 415 손질 3D — 도마 · 빛 · 비치는 둘레. 도마에는 물기와 핏기가 번지고 씻긴다.
 */
export function createStage(THREE, renderer) {
  const scene = new THREE.Scene(); scene.background = new THREE.Color(0x0b0f12); scene.fog = new THREE.Fog(0x0b0f12, 62, 150);
  // 비치는 둘레 — 길쭉한 등 둘, 창, 어두운 방
  const env = new THREE.Scene(), lamp = (w, h, x, y, z, i, c = 0xffffff) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(i), side: THREE.DoubleSide })); m.position.set(x, y, z); m.lookAt(0, 0, 0); env.add(m); };
  const room = new THREE.Mesh(new THREE.SphereGeometry(60, 24, 16), new THREE.ShaderMaterial({ side: THREE.BackSide, vertexShader: 'varying vec3 p; void main(){ p = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.); }', fragmentShader: 'varying vec3 p; void main(){ gl_FragColor = vec4(mix(vec3(.05, .046, .042), vec3(.15, .17, .19), smoothstep(-.3, .9, p.y)), 1.);\n#include <encodings_fragment>\n}' })); env.add(room);
  lamp(34, 5, -6, 26, -12, 4.6, 0xfff4e4); lamp(30, 4, 14, 24, 16, 2.2, 0xf2f6ff); lamp(10, 20, -34, 12, 8, 1.5, 0xcfe2f4);
  const pm = new THREE.PMREMGenerator(renderer); scene.environment = pm.fromScene(env, 0.035).texture; pm.dispose();
  const key = new THREE.DirectionalLight(0xfff1e0, 1.45); key.position.set(-14, 46, -20); key.castShadow = true; key.shadow.mapSize.set(2048, 2048); key.shadow.bias = -0.0006; key.shadow.normalBias = 0.05; key.shadow.radius = 5;
  Object.assign(key.shadow.camera, { left: -34, right: 34, top: 30, bottom: -30, near: 8, far: 100 }); scene.add(key, key.target);
  const fill = new THREE.DirectionalLight(0xdbe8f4, 0.35); fill.position.set(20, 22, 30); scene.add(fill);
  // 도마 — 편백 결 · 칼자국 · 물기. 번지는 자국은 따로 한 장
  const W = 2048, H = 1024, BW = 66, BH = 36, cv = document.createElement('canvas'); cv.width = W; cv.height = H; const g = cv.getContext('2d'); g.fillStyle = '#b8976c'; g.fillRect(0, 0, W, H);
  let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 900; i++) { const y = rnd() * H, a = rnd(); g.strokeStyle = `rgba(${a > 0.6 ? '246,226,190' : '120,86,48'},${0.03 + rnd() * 0.09})`; g.lineWidth = 0.6 + rnd() * 3.4; g.beginPath(); g.moveTo(0, y); let q = y; for (let x = 0; x <= W; x += 128) { q += (rnd() - 0.5) * 5; g.lineTo(x, q); } g.stroke(); }
  for (let i = 0; i < 420; i++) { const x = W * (0.2 + rnd() * 0.6), y = H * (0.2 + rnd() * 0.65), l = 60 + rnd() * 330, a = (rnd() - 0.5) * 0.9 + (rnd() > 0.6 ? 1.4 : 0); g.strokeStyle = `rgba(${rnd() > 0.5 ? '92,64,36' : '248,234,206'},${0.08 + rnd() * 0.16})`; g.lineWidth = 0.8 + rnd() * 0.9; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l); g.stroke(); }
  const wood = new THREE.CanvasTexture(cv); wood.encoding = THREE.sRGBEncoding; wood.anisotropy = 8;
  const st = document.createElement('canvas'); st.width = 1024; st.height = 512; const sg = st.getContext('2d'); sg.fillStyle = '#000'; sg.fillRect(0, 0, 1024, 512); const stain = new THREE.CanvasTexture(st);
  const board = new THREE.Mesh(new THREE.BoxGeometry(BW, 3.4, BH), new THREE.MeshPhysicalMaterial({ map: wood, roughness: 0.62, clearcoat: 0.25, clearcoatRoughness: 0.35 })); board.position.y = -1.7; board.receiveShadow = true;
  board.material.onBeforeCompile = (sh) => { sh.uniforms.uStain = { value: stain }; sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vB; varying float vTop;').replace('#include <begin_vertex>', `#include <begin_vertex>\nvB = vec2(position.x / ${BW}. + .5, position.z / ${BH}. + .5); vTop = normal.y;`);
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec2 vB; varying float vTop; uniform sampler2D uStain;').replace('#include <map_fragment>', `#include <map_fragment>\nvec3 s_ = texture2D(uStain, vec2(vB.x, 1. - vB.y)).rgb * step(.5, vTop); diffuseColor.rgb = mix(diffuseColor.rgb * mix(1., .72, s_.b), vec3(.26, .018, .02), clamp(s_.r, 0., 1.) * .82);`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(roughness, .16, clamp(s_.b + s_.r, 0., 1.));'); };
  scene.add(board);
  const table = new THREE.Mesh(new THREE.PlaneGeometry(400, 300), new THREE.MeshStandardMaterial({ color: 0x1c2226, metalness: 0.4, roughness: 0.6, envMapIntensity: 0.22 })); table.rotation.x = -Math.PI / 2; table.position.y = -3.4; table.receiveShadow = true; scene.add(table);
  const px = (x, z) => [(x / BW + 0.5) * 1024, (z / BH + 0.5) * 512];
  const dab = (x, z, r, c) => { const [u, v] = px(x, z), R = r / BW * 1024, q = sg.createRadialGradient(u, v, 0, u, v, R); q.addColorStop(0, c); q.addColorStop(1, c.replace(/[\d.]+\)$/, '0)')); sg.fillStyle = q; sg.beginPath(); sg.arc(u, v, R, 0, 7); sg.fill(); stain.needsUpdate = true; };
  sg.globalCompositeOperation = 'lighter';
  return { scene, key, fill, board,
    blood: (x, z, r = 1.2, a = 0.12) => dab(x, z, r, `rgba(255,0,0,${a})`), water: (x, z, r = 2, a = 0.1) => dab(x, z, r, `rgba(0,0,255,${a})`),
    rinse: (k) => { sg.globalCompositeOperation = 'multiply'; const v = Math.round(255 * (1 - k)); sg.fillStyle = `rgb(${v},${v},255)`; sg.fillRect(0, 0, 1024, 512); sg.globalCompositeOperation = 'lighter'; stain.needsUpdate = true; },
    clear: () => { sg.globalCompositeOperation = 'source-over'; sg.fillStyle = '#000'; sg.fillRect(0, 0, 1024, 512); sg.globalCompositeOperation = 'lighter'; stain.needsUpdate = true; } };
}
