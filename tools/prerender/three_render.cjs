// 348 시안 — 같은 모형(tree_broadleaf.py가 내보낸 <variant>_mesh.json)을 three.js로 렌더한다(② 방식).
// 카메라 · 빛 · 그림 크기는 Blender 렌더와 같다(<variant>.json). 결과 <variant>_lit3.png → pixelize.py --lit … --tag _three
// 실행: node three_render.cjs <폴더> <variant> <three.min.js 경로>
const fs = require('fs'), path = require('path');
let chromium; try { ({ chromium } = require('playwright')); } catch { ({ chromium } = require('/opt/node-tools/node_modules/playwright')); }
const [dir, variant, threePath] = process.argv.slice(2);
const meta = JSON.parse(fs.readFileSync(path.join(dir, variant + '.json'), 'utf8'));
const mesh = fs.readFileSync(path.join(dir, variant + '_mesh.json'), 'utf8');
(async () => {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await browser.newPage();
  const errs = []; page.on('pageerror', (e) => errs.push(String(e))); page.on('console', (m) => { if (m.type() === 'error') errs.push(m.text()); });
  await page.setContent('<html><body style="margin:0;background:transparent"></body></html>');
  await page.addScriptTag({ path: threePath });
  const url = await page.evaluate(({ meta, mesh }) => {
    const T = window.THREE, M = JSON.parse(mesh);
    const [RW, RH] = meta.res;
    const r = new T.WebGLRenderer({ alpha: true, antialias: true, preserveDrawingBuffer: true });
    r.setSize(RW, RH); r.setClearColor(0x000000, 0); r.outputEncoding = T.sRGBEncoding;
    r.shadowMap.enabled = true; r.shadowMap.type = T.PCFSoftShadowMap;
    document.body.appendChild(r.domElement);
    const sc = new T.Scene();
    const lin = (hex) => new T.Color(hex).convertSRGBToLinear();
    const MATS = {
      Leaf: new T.MeshLambertMaterial({ color: lin(0x4a8a34), vertexColors: true, side: T.DoubleSide }),
      LeafInner: new T.MeshLambertMaterial({ color: lin(0x1d3b16), side: T.DoubleSide }),
      Bark: new T.MeshLambertMaterial({ color: lin(0x6a5644), vertexColors: true }),
      Cut: new T.MeshLambertMaterial({ color: lin(0xc9a26a) }),
    };
    // 소품(props_block.py)은 재질 색 · 양면 여부를 meta.mats로 넘긴다 — 면마다 색조(tint)는 정점 색
    for (const [k, m] of Object.entries(meta.mats || {})) if (!MATS[k]) MATS[k] = new T.MeshLambertMaterial({ color: lin(parseInt(m.hex.slice(1), 16)), vertexColors: true, side: m.double ? T.DoubleSide : T.FrontSide });
    const f32 = (b64) => { const s = atob(b64), u = new Uint8Array(s.length); for (let i = 0; i < s.length; i++) u[i] = s.charCodeAt(i); return new Float32Array(u.buffer); };
    for (const [name, d] of Object.entries(M)) {
      const g = new T.BufferGeometry();
      const P = f32(d.p), Cc = f32(d.c);
      if (name.startsWith('Bark')) for (let i = 0; i < P.length; i += 3) {             // 나무껍질 — 세로 골(가로 자리마다 밝기 다르게)
        const h = Math.sin(Math.floor((P[i] * 1.6 + P[i + 2] * 1.2)) * 12.9898) * 43758.5453, t = 0.78 + 0.34 * (h - Math.floor(h));
        Cc[i] = t; Cc[i + 1] = t; Cc[i + 2] = t;
      }
      g.setAttribute('position', new T.BufferAttribute(P, 3)); g.setAttribute('normal', new T.BufferAttribute(f32(d.n), 3)); g.setAttribute('color', new T.BufferAttribute(Cc, 3));
      const mm = MATS[name] || (name.startsWith('Bark') ? MATS.Bark : MATS.Leaf); mm.shadowSide = T.DoubleSide; const m = new T.Mesh(g, mm); m.castShadow = true; m.receiveShadow = true; sc.add(m);
    }
    if (!meta.ground) { const ground = new T.Mesh(new T.PlaneGeometry(900, 900), new T.ShadowMaterial({ opacity: 0.5 })); ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; sc.add(ground); }
    const cenT = () => new T.Vector3(meta.cam_center[0], 0, -meta.cam_center[1]);
    const L = meta.light, Ld = new T.Vector3(L[0], L[2], -L[1]).normalize();
    const sun = new T.DirectionalLight(0xffffff, 1.05); sun.position.copy(cenT().add(Ld.clone().multiplyScalar(600))); sun.target.position.copy(cenT()); sun.castShadow = true;
    Object.assign(sun.shadow.camera, { left: -360, right: 360, top: 360, bottom: -360, near: 1, far: 1600 }); sun.shadow.mapSize.set(4096, 4096); sun.shadow.bias = -0.0005;
    sc.add(sun); sc.add(sun.target);
    sc.add(new T.HemisphereLight(0xa8c0e0, 0x4f6a36, 0.55));
    const e = meta.elev, C = meta.cam_center, cen = new T.Vector3(C[0], C[2], -C[1]);
    const fwd = new T.Vector3(0, -Math.sin(e), -Math.cos(e)), up = new T.Vector3(0, Math.cos(e), -Math.sin(e));
    const cam = new T.OrthographicCamera(-meta.W / 2, meta.W / 2, meta.Hv / 2, -meta.Hv / 2, 1, 2000);
    cam.position.copy(cen.clone().addScaledVector(fwd, -900)); cam.up.copy(up); cam.lookAt(cen); cam.far = 3000; cam.updateProjectionMatrix();
    r.render(sc, cam);
    return r.domElement.toDataURL('image/png');
  }, { meta, mesh });
  fs.writeFileSync(path.join(dir, variant + '_lit3.png'), Buffer.from(url.split(',')[1], 'base64'));
  console.log('ok', variant, 'errs', errs.slice(0, 3));
  await browser.close();
})();
