/**
 * @file trapPeek3d.mjs
 * @description 408(2) 걷어 올린 통발을 작은 창에서 돌려 본다(three r128 — 1인칭 엔진과 같은 판).
 *
 * 그물 통발(게 · 새우 · 장어 · 물고기)은 그물눈 사이로 안이 보이고, 문어 단지 · 관은 입 쪽을 들여다봐야 보인다.
 * 안에 든 것은 사진 도트 판 그림(위에서 본 그림)을 바닥에 눕힌 판 두 장(등 · 배)으로 세운다 —
 * 게는 옆으로 기고 새우는 튀고 문어는 입구로 기어 나가며 고둥은 가만히 있다.
 * 하나를 집으면 그것만 눈앞에 띄워 돌려 본다(뒤집으면 배딱지 · 알).
 *
 * 렌더만 한다 — 판정(물림 · 빠져나가는 시간 · 단지 흔들기 몫)은 core `TrapHandling`이 한다.
 * 그린 캔버스는 게임(`ui/TrapPeekPanel`)이 매 프레임 Phaser 텍스처로 옮긴다(1px — 늘리지 않는다).
 */

/**
 * @param {object} env
 * @param {any} env.THREE
 * @param {number} env.w
 * @param {number} env.h
 * @param {'crab'|'shrimp'|'eel'|'fish'|'pot'|'pvc'} env.trap
 * @param {{ id: string, kind: string, top: HTMLCanvasElement, under: HTMLCanvasElement, lenM: number, escapeSec?: number }[]} env.items
 * @param {() => number} [env.rng]
 */
export function createTrapPeek(env) {
  const THREE = env.THREE, W = env.w, H = env.h, rng = env.rng ?? Math.random;
  const canvas = document.createElement('canvas');
  canvas.width = W; canvas.height = H;
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, alpha: false, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(W, H, false);
  renderer.setClearColor(0x1b2328, 1);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, W / H, 0.02, 20);
  scene.add(new THREE.HemisphereLight(0xdfe8ee, 0x3a3428, 0.85));
  const sun = new THREE.DirectionalLight(0xfff2dc, 0.7);
  sun.position.set(0.6, 1.4, 0.8);
  scene.add(sun);

  const nearest = (tex) => { tex.magFilter = THREE.NearestFilter; tex.minFilter = THREE.NearestFilter; tex.generateMipmaps = false; return tex; };
  const canvasTex = (cv) => nearest(new THREE.CanvasTexture(cv));

  // ── 바닥(물가 콘크리트 · 물기) ──
  const deckCv = document.createElement('canvas'); deckCv.width = 64; deckCv.height = 64;
  {
    const c = deckCv.getContext('2d'), img = c.createImageData(64, 64);
    for (let i = 0; i < 64 * 64; i++) {
      const n = (Math.sin(i * 12.9898) * 43758.5453) % 1, v = 150 + Math.floor(Math.abs(n) * 18);
      const wet = ((i % 64) - 30) ** 2 + ((i >> 6) - 34) ** 2 < 500 ? -26 : 0;
      img.data[i * 4] = v + wet; img.data[i * 4 + 1] = v + 2 + wet; img.data[i * 4 + 2] = v + 6 + wet; img.data[i * 4 + 3] = 255;
    }
    c.putImageData(img, 0, 0);
  }
  const deckTex = canvasTex(deckCv); deckTex.wrapS = deckTex.wrapT = THREE.RepeatWrapping; deckTex.repeat.set(3, 3);
  const deck = new THREE.Mesh(new THREE.PlaneGeometry(3, 3), new THREE.MeshLambertMaterial({ map: deckTex }));
  deck.rotation.x = -Math.PI / 2;
  scene.add(deck);

  // ── 그물눈 텍스처 ──
  const netTex = (col, step, holeAlpha = 0) => {
    const cv = document.createElement('canvas'); cv.width = 32; cv.height = 32;
    const c = cv.getContext('2d');
    if (holeAlpha > 0) { c.fillStyle = `rgba(20,22,24,${holeAlpha})`; c.fillRect(0, 0, 32, 32); }
    c.fillStyle = col;
    for (let i = 0; i < 32; i += step) { c.fillRect(i, 0, 1, 32); c.fillRect(0, i, 32, 1); }
    const t = canvasTex(cv); t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return t;
  };
  const netMat = (col, step, rx, ry, holeAlpha = 0) => {
    const map = netTex(col, step, holeAlpha); map.repeat.set(rx, ry);
    return new THREE.MeshLambertMaterial({ map, transparent: true, alphaTest: holeAlpha > 0 ? 0 : 0.4, side: THREE.DoubleSide, depthWrite: holeAlpha === 0, opacity: 1 });
  };
  const solid = (c) => new THREE.MeshLambertMaterial({ color: c });

  // ── 통발 ──
  const trapG = new THREE.Group();
  scene.add(trapG);
  /** 안쪽 걸음 경계 · 입구 자리(통발 좌표) · 입(단지) */
  let bounds = { x: 0.2, z: 0.1 }, floorY = 0.012, maxDim = 0.6;
  /** @type {{x:number, z:number}[]} */
  let mouths = [];
  let isPot = false;
  let baitCage = null;
  const bar = (x, y, z, sx, sy, sz, mat) => { const m = new THREE.Mesh(new THREE.BoxGeometry(sx, sy, sz), mat); m.position.set(x, y, z); trapG.add(m); return m; };
  const tr = env.trap;
  if (tr === 'crab') {
    const Wd = 0.62, D = 0.44, Ht = 0.24, frame = solid(0x6c7a64);
    const t = 0.012;
    for (const y of [t / 2, Ht]) { bar(0, y, -D / 2, Wd, t, t, frame); bar(0, y, D / 2, Wd, t, t, frame); bar(-Wd / 2, y, 0, t, t, D, frame); bar(Wd / 2, y, 0, t, t, D, frame); }
    for (const x of [-Wd / 2, Wd / 2]) for (const z of [-D / 2, D / 2]) bar(x, Ht / 2, z, t, Ht, t, frame);
    const nm = netMat('#3f8a54', 4, 4, 2);
    const side = (w, h2, x, y, z, ry, rx = 0) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h2), nm); m.position.set(x, y, z); m.rotation.set(rx, ry, 0); trapG.add(m); };
    side(Wd, Ht, 0, Ht / 2, -D / 2, 0); side(Wd, Ht, 0, Ht / 2, D / 2, 0);
    side(D, Ht, -Wd / 2, Ht / 2, 0, Math.PI / 2); side(D, Ht, Wd / 2, Ht / 2, 0, Math.PI / 2);
    // 뚜껑 그물은 성기게(안이 보이게)
    { const m = new THREE.Mesh(new THREE.PlaneGeometry(Wd, D), netMat('#4c9a60', 7, 3, 2)); m.position.set(0, Ht, 0); m.rotation.x = -Math.PI / 2; trapG.add(m); }
    // 입구 깔때기 — 긴 두 옆면
    for (const s of [-1, 1]) {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(0.08, 0.13, 10, 1, true), netMat('#2f6e42', 3, 3, 1));
      cone.rotation.x = s * Math.PI / 2; cone.position.set(0, 0.09, s * (D / 2 - 0.06));
      trapG.add(cone);
      mouths.push({ x: 0, z: s * (D / 2) });
    }
    baitCage = bar(0, Ht - 0.06, 0, 0.07, 0.07, 0.07, solid(0xd8a040));
    bounds = { x: Wd / 2 - 0.07, z: D / 2 - 0.08 }; maxDim = Wd;
  } else if (tr === 'pot' || tr === 'pvc') {
    isPot = true;
    const L = tr === 'pot' ? 0.34 : 0.4, R = tr === 'pot' ? 0.14 : 0.09;
    let geo;
    if (tr === 'pot') {
      const prof = [];
      for (let i = 0; i <= 12; i++) {
        const u = i / 12, r = u < 0.08 ? 0.02 + u * 1.2 : u > 0.86 ? 0.075 + (1 - u) * 0.1 : R * Math.sin(Math.PI * (0.2 + u * 0.75));
        prof.push(new THREE.Vector2(Math.max(0.02, r), u * L - L / 2));
      }
      geo = new THREE.LatheGeometry(prof, 14);
    } else {
      geo = new THREE.CylinderGeometry(R, R, L, 14, 1, true);
    }
    const body = new THREE.Mesh(geo, new THREE.MeshLambertMaterial({ color: tr === 'pot' ? 0xa65a34 : 0x8c9296, side: THREE.DoubleSide }));
    body.rotation.z = -Math.PI / 2;   // 입이 +x
    body.position.y = R;
    trapG.add(body);
    if (tr === 'pvc') {
      const cap = new THREE.Mesh(new THREE.CircleGeometry(R, 14), solid(0x6c7276));
      cap.rotation.y = Math.PI / 2; cap.position.set(-L / 2, R, 0);
      trapG.add(cap);
    }
    // 안쪽 그늘(속이 어둡다)
    const inner = new THREE.Mesh(new THREE.CircleGeometry(R * 0.7, 12), new THREE.MeshBasicMaterial({ color: 0x0c0806 }));
    inner.rotation.y = -Math.PI / 2; inner.position.set(-L * 0.35, R, 0);
    trapG.add(inner);
    mouths.push({ x: L / 2, z: 0 });
    floorY = 0.03; bounds = { x: L / 2 - 0.06, z: 0.02 }; maxDim = L + 0.2;
  } else {
    const L = tr === 'eel' ? 0.75 : tr === 'fish' ? 0.6 : 0.42, R = tr === 'eel' ? 0.075 : tr === 'fish' ? 0.2 : 0.14;
    const col = tr === 'eel' ? '#202326' : tr === 'fish' ? '#3c6a58' : '#3a5a8a';
    const mat = tr === 'eel' ? netMat('#3a3e42', 3, 8, 2, 0.72) : netMat(col, 4, 6, 2);
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(R, R, L, 16, 1, true), mat);
    tube.rotation.z = Math.PI / 2; tube.position.y = R;
    trapG.add(tube);
    for (const s of [-1, 1]) {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(R, 0.008, 4, 16), solid(tr === 'eel' ? 0x2a2d30 : 0xa8c0b0));
      ring.rotation.y = Math.PI / 2; ring.position.set(s * L / 2, R, 0);
      trapG.add(ring);
      const cone = new THREE.Mesh(new THREE.ConeGeometry(R * 0.85, L * 0.22, 12, 1, true), mat);
      cone.rotation.z = s * Math.PI / 2; cone.position.set(s * (L / 2 - L * 0.11), R, 0);
      trapG.add(cone);
      mouths.push({ x: s * L / 2, z: 0 });
    }
    floorY = 0.02; bounds = { x: L / 2 - L * 0.24, z: R * 0.45 }; maxDim = L + 0.1;
  }

  // ── 든 것 ──
  /** @type {Map<string, any>} */
  const crit = new Map();
  for (const it of env.items) {
    const g = new THREE.Group();
    const ar = it.top.height / it.top.width;
    // 판 크기 — 긴 변이 몸길이(통발 안에 들어가게 줄인다)
    let w = it.lenM, h2 = it.lenM * ar;
    if (ar > 1) { h2 = it.lenM; w = it.lenM / ar; }
    const fit = Math.min(1, (bounds.x * 2 + 0.05) / Math.max(w, h2), isPot ? 1 : 1);
    w *= fit; h2 *= fit;
    const mk = (cv, up) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h2), new THREE.MeshBasicMaterial({ map: canvasTex(cv), transparent: true, alphaTest: 0.5, side: THREE.FrontSide }));
      m.rotation.x = up ? -Math.PI / 2 : Math.PI / 2;
      if (!up) m.rotation.z = Math.PI;   // 뒤집으면 좌우가 바뀐다(배를 보는 그림)
      m.position.y = up ? 0.002 : -0.002;
      g.add(m);
      return m;
    };
    const top = mk(it.top, true), under = mk(it.under, false);
    const x = (rng() * 2 - 1) * bounds.x * 0.8, z = (rng() * 2 - 1) * bounds.z * 0.8;
    g.position.set(isPot ? -0.04 : x, floorY, isPot ? 0 : z);
    g.rotation.y = rng() * Math.PI * 2;
    trapG.add(g);
    crit.set(it.id, { it, g, top, under, w, h: h2, t: rng() * 3, vx: 0, vz: 0, flick: 0, esc: 0, escSec: it.escapeSec ?? 0,
      inPot: isPot, out: false, gone: false, alpha: imgAlpha(it.top) });
  }

  function imgAlpha(cv) {
    const c = cv.getContext('2d'), d = c.getImageData(0, 0, cv.width, cv.height).data, a = new Uint8Array(cv.width * cv.height);
    for (let i = 0; i < a.length; i++) a[i] = d[i * 4 + 3];
    return { w: cv.width, h: cv.height, a };
  }

  // ── 보기(끌어 돌림) ──
  const view = { yaw: 0.7, pitch: 1.0 };
  const hold = { id: null, rx: 0, ry: 0 };
  let potShake = 0, potWob = 0;
  const target = new THREE.Vector3(0, 0.08, 0);
  function placeCam() {
    if (hold.id) {
      const c = crit.get(hold.id);
      const d = Math.max(c.w, c.h) * 2.1 + 0.05;
      camera.position.set(0, 0.6 + d * 0.15, d);
      camera.lookAt(0, 0.6, 0);
      return;
    }
    const d = maxDim * 1.45;
    camera.position.set(Math.sin(view.yaw) * Math.cos(view.pitch) * d, Math.sin(view.pitch) * d + 0.04, Math.cos(view.yaw) * Math.cos(view.pitch) * d);
    camera.lookAt(target);
  }

  function rotate(dx, dy) {
    if (hold.id) { hold.ry += dx * 0.018; hold.rx += dy * 0.018; return; }
    view.yaw -= dx * 0.012;
    view.pitch = Math.max(0.22, Math.min(1.42, view.pitch + dy * 0.009));
  }

  /** 게 등 뒤에서 본 어긋남(도) — 0 = 바로 뒤(손이 등 쪽으로 간다) · 180 = 집게 정면 */
  function behindDeg(id) {
    const c = crit.get(id);
    if (!c) return 180;
    // 판 그림 위쪽(-z)이 앞 — 몸이 돈 만큼 돌린 앞 방향
    const fwd = new THREE.Vector3(0, 0, -1).applyQuaternion(c.g.getWorldQuaternion(new THREE.Quaternion()));
    const wp = c.g.getWorldPosition(new THREE.Vector3());
    const toCam = new THREE.Vector3(camera.position.x - wp.x, 0, camera.position.z - wp.z).normalize();
    const back = new THREE.Vector3(-fwd.x, 0, -fwd.z).normalize();
    return Math.acos(Math.max(-1, Math.min(1, back.dot(toCam)))) * 180 / Math.PI;
  }

  const ray = new THREE.Raycaster();
  /** 창 안 점(px)에 있는 것 — 투명한 곳은 빼고 맨 앞 */
  function pick(sx, sy) {
    if (hold.id) return null;
    placeCam();
    camera.updateMatrixWorld();
    ray.setFromCamera(new THREE.Vector2((sx / W) * 2 - 1, -(sy / H) * 2 + 1), camera);
    const list = [...crit.values()].filter((c) => !c.gone && (!c.inPot || c.out));
    const hits = ray.intersectObjects(list.map((c) => c.top), false);
    for (const h of hits) {
      const c = list.find((q) => q.top === h.object);
      if (!c || !h.uv) continue;
      const px = Math.min(c.alpha.w - 1, Math.floor(h.uv.x * c.alpha.w)), py = Math.min(c.alpha.h - 1, Math.floor((1 - h.uv.y) * c.alpha.h));
      if (c.alpha.a[py * c.alpha.w + px] > 60) return c.it.id;
    }
    return null;
  }

  /** 집어 든다 — 통발을 감추고 그것만 눈앞에 */
  function holdItem(id) {
    if (hold.id) { const o = crit.get(hold.id); if (o) o.g.visible = false; }
    hold.id = id; hold.rx = 0.5; hold.ry = 0;
    trapG.visible = !id;
    deck.visible = !id;
    if (id) {
      const c = crit.get(id);
      scene.add(c.g);
      c.g.position.set(0, 0.6, 0);
      c.g.rotation.set(0, 0, 0);
    }
  }

  /** 든 것을 통발에 도로 넣는다(고르지 않고) */
  function putBack() {
    if (!hold.id) return;
    const c = crit.get(hold.id);
    hold.id = null; trapG.visible = true; deck.visible = true;
    if (!c) return;
    trapG.add(c.g);
    c.g.rotation.set(0, rng() * Math.PI * 2, 0);
    c.g.position.set((rng() * 2 - 1) * bounds.x * 0.6, floorY, (rng() * 2 - 1) * bounds.z * 0.6);
    if (c.inPot) { c.out = true; c.slide = 1; c.g.position.set(0.3, 0.004, 0.04); }
  }

  /** 든 것을 내려놓는다(담기 · 놓아주기 뒤) */
  function remove(id) {
    const c = crit.get(id);
    if (!c) return;
    c.gone = true;
    c.g.parent?.remove(c.g);
    if (hold.id === id) { hold.id = null; trapG.visible = true; deck.visible = true; }
  }

  /** 든 것의 배가 보이는가 */
  function showingUnder() {
    if (!hold.id) return false;
    const c = crit.get(hold.id);
    const n = new THREE.Vector3(0, 1, 0).applyQuaternion(c.g.quaternion);
    const toCam = camera.position.clone().sub(c.g.position).normalize();
    return n.dot(toCam) < -0.15;
  }

  /** 단지를 흔든다 — 쌓인 몫(0~1)을 게임이 core로 셈해 넘긴다. 1이면 안의 문어가 미끄러져 나온다 */
  function shakePot(gain01) {
    if (!isPot) return false;
    potWob = Math.min(0.35, potWob + gain01 * 1.4);
    potShake += gain01;
    if (potShake < 1) return false;
    potShake = 0;
    let out = false;
    for (const c of crit.values()) {
      if (!c.inPot || c.out || c.gone) continue;
      c.out = true; out = true;
      c.slide = 0;
    }
    return out;
  }
  const potHasInside = () => [...crit.values()].some((c) => c.inPot && !c.out && !c.gone);

  /** @returns {{type:'escape'|'out', id:string}[]} */
  function step(dt) {
    const ev = [];
    for (const c of crit.values()) {
      if (c.gone || hold.id === c.it.id) continue;
      c.t += dt;
      const g = c.g;
      if (c.inPot && !c.out) { g.visible = true; continue; }
      if (c.inPot && c.out && c.slide < 1) {
        // 단지 입에서 미끄러져 나와 바닥으로
        c.slide = Math.min(1, c.slide + dt * 1.6);
        g.position.set(-0.04 + (0.26 + 0.05) * c.slide, floorY * (1 - c.slide) + 0.004, 0.04 * c.slide);
        if (c.slide >= 1) ev.push({ type: 'out', id: c.it.id });
        continue;
      }
      const k = c.it.kind;
      if (k === 'crab') {
        // 옆으로 긴다 — 몸의 좌우(판 그림 x)로 · 가끔 멈추고 돈다
        if (c.t > 1.2 + (c.it.id.charCodeAt(0) % 5) * 0.2) { c.t = 0; const s = rng() < 0.5 ? -1 : 1; c.vx = s * (0.04 + rng() * 0.04); if (rng() < 0.3) c.vx = 0; if (rng() < 0.4) g.rotation.y += (rng() - 0.5) * 1.2; }
        const side = new THREE.Vector3(1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), g.rotation.y);
        g.position.x += side.x * c.vx * dt; g.position.z += side.z * c.vx * dt;
      } else if (k === 'shrimp') {
        // 가만히 있다가 꼬리로 튄다
        if (c.flick > 0) { c.flick -= dt; const b = new THREE.Vector3(-1, 0, 0).applyAxisAngle(new THREE.Vector3(0, 1, 0), g.rotation.y); g.position.x += b.x * 0.5 * dt; g.position.z += b.z * 0.5 * dt; }
        else if (c.t > 1.5 + rng() * 2.5) { c.t = 0; c.flick = 0.14; g.rotation.y += (rng() - 0.5) * 1.4; }
      } else if (k === 'octopus') {
        // 입구로 기어 나간다(빠져나가는 시간 — core)
        if (c.escSec > 0) {
          c.esc += dt / c.escSec;
          // 단지에서 나온 문어는 단지로 도로 들어가지 않고 바닥 끝으로(바다 쪽) 기어간다
          let m = c.inPot ? { x: 0.85, z: 0.5 } : mouths[0] ?? { x: bounds.x, z: 0 }, best = 1e9;
          if (!c.inPot) for (const q of mouths) { const d = Math.hypot(q.x - g.position.x, q.z - g.position.z); if (d < best) { best = d; m = q; } }
          const sp = 0.03 + c.esc * 0.06;
          const dx = m.x - g.position.x, dz = m.z - g.position.z, d = Math.hypot(dx, dz);
          if (d > 0.005) { g.position.x += (dx / d) * sp * dt; g.position.z += (dz / d) * sp * dt; }
          g.rotation.y += Math.sin(c.t * 3) * 0.6 * dt;
          if (c.esc >= 1 || d < 0.02) {
            c.gone = true;
            g.parent?.remove(g);
            ev.push({ type: 'escape', id: c.it.id });
            continue;
          }
        }
        const s = 1 + Math.sin(c.t * 4) * 0.05; g.scale.set(s, 1, 2 - s);
      } else if (k === 'fish' || k === 'eel') {
        g.rotation.y += Math.sin(c.t * 6) * 0.9 * dt;
      }
      if (!c.inPot) {
        g.position.x = Math.max(-bounds.x, Math.min(bounds.x, g.position.x));
        g.position.z = Math.max(-bounds.z, Math.min(bounds.z, g.position.z));
      }
    }
    // 든 것 — 끄는 만큼 돌린다 · 살아 있으면 조금 버둥댄다
    if (hold.id) {
      const c = crit.get(hold.id);
      c.t += dt;
      c.g.rotation.set(hold.rx, hold.ry + Math.sin(c.t * 7) * 0.05, 0);
    }
    if (potWob > 0) { potWob = Math.max(0, potWob - dt * 0.8); trapG.rotation.z = Math.sin(performance.now() / 40) * potWob * 0.4; }
    else trapG.rotation.z = 0;
    if (baitCage) baitCage.rotation.y += dt * 0.6;
    return ev;
  }

  function render(dt) {
    const ev = step(dt);
    placeCam();
    renderer.render(scene, camera);
    return ev;
  }

  /** 창 안 점(px) ↔ 세상 — 든 것의 화면 자리(가이드가 가리킨다) */
  function screenOf(id) {
    const c = crit.get(id);
    if (!c || c.gone) return null;
    placeCam(); camera.updateMatrixWorld();
    const p = c.g.getWorldPosition(new THREE.Vector3()).project(camera);
    return { x: (p.x + 1) / 2 * W, y: (1 - p.y) / 2 * H };
  }

  function dispose() {
    renderer.dispose();
    try { renderer.forceContextLoss(); } catch { /* 이미 잃었다 */ }
    scene.traverse((o) => { if (o.geometry) o.geometry.dispose(); if (o.material) { if (o.material.map) o.material.map.dispose(); o.material.dispose(); } });
  }

  return {
    canvas, render, rotate, pick, holdItem, putBack, remove, showingUnder, behindDeg, shakePot, potHasInside, screenOf, dispose,
    get isPot() { return isPot; },
    get holding() { return hold.id; },
  };
}
