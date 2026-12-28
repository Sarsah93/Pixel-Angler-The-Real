/**
 * @file trapSea3d.mjs
 * @description 바닷속에 놓인 통발 — 모래 바닥에 앉은 통발 · 위로 뻗은 줄 · 물낯 · 헤엄치는 물고기(사용자 「바다 안에 들어있는 통발 형태도 보여줘」).
 *
 * 통발과 그 안의 게 · 문어 · 장어 · 고둥은 통발 창(`trapPeek3d.mjs`)의 것 그대로다. 여기서는 둘레의 바다와, 물에서만 하는 헤엄(`swimBodies.mjs`)을 맡는다.
 * 걷어 올릴 때는 통발이 아니라 바다가 내려간다 — 통발 안 물리는 통발 좌표에서 그대로 돈다.
 */
import { SEA_LIGHT, createSeaKit } from './seaKit.mjs';
import { createSwimBodies } from './swimBodies.mjs';

const HZ = 12, SKY = 1.15, HAUL_SEC = 1.7;
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
/** 물에서 헤엄치는 갈래(나머지는 바닥 · 벽에 붙어 지낸다) */
export const swimsInTrap = (kind) => kind === 'fish' || kind === 'cuttle';

/**
 * @param {object} env
 * @param {any} env.space 통발 안쪽 빈 공간(`trapSpace.mjs`)
 * @param {string} env.trap 통발 모양
 * @param {Map<string, any>} env.crit 통발 안 생물 — 헤엄치는 것은 `swims`
 */
export function createTrapSea({ THREE, scene, trapBody, space, trap, crit, rng }) {
  const S = space.spec, set = new THREE.Group(); scene.add(set);
  scene.background = new THREE.Color(SEA_LIGHT.clear); scene.fog = new THREE.Fog(SEA_LIGHT.fog, 1.8, 4.4);
  const kit = createSeaKit(THREE, set), surfW = kit.waves(64, 2), floorW = kit.waves(64, 2);
  const bg = kit.backdrop(), { surface, sky } = kit.seaTop(surfW); kit.seabed(floorW);
  bg.position.y = SKY - 1.2; sky.position.y = SKY + 0.8;
  const motes = kit.motes(46, rng);
  // 통발 그늘 — 모래에 앉아 있게
  { const tube = S.type === 'tube' || S.type === 'pot', hx = S.hx ?? (S.L ? S.L / 2 : S.R ?? S.Rb), hz = S.hz ?? (S.type === 'pot' ? S.Rmax * 0.7 : tube ? S.R * 0.7 : hx);
    const m = kit.add(new THREE.Mesh(S.type === 'box' || tube ? new THREE.PlaneGeometry(hx * 2.06, hz * 2.1) : new THREE.CircleGeometry(hx * 1.05, 24), new THREE.MeshBasicMaterial({ color: 0x1a2a2a, transparent: true, opacity: 0.38, depthWrite: false })), 0.02, -0.007, -0.02); m.rotation.x = -Math.PI / 2; m.renderOrder = 2; }
  const line = tieLine();

  /** 통발에 묶은 줄 — 매듭 가지와, 물낯 위로 느슨하게 뻗은 줄 하나. 통발에 딸려 있어 걷어 올려도 함께 남는다 */
  function tieLine() {
    const rope = kit.solid(0xd8b448), g = new THREE.Group(); trapBody.add(g);
    let ends, apex;
    if (S.type === 'box') { ends = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => [a * S.hx, S.y1 + 0.008, b * S.hz]); apex = [0, S.y1 + 0.17, 0]; }
    else if (S.type === 'tube') { ends = [-1, 1].map((s) => [s * S.hx, S.cy + S.R + 0.006, 0]); apex = [0, S.cy + S.R + 0.17, 0]; }
    else if (S.type === 'pot') {   // 목(입 바로 뒤)에 한 바퀴 감아 묶는다
      const u = 0.9, r = (trap === 'pot' ? S.profile(u) + 0.012 : S.R ?? S.Rmax) + 0.004, x = (u - 0.5) * S.L, k = kit.add(new THREE.Mesh(new THREE.TorusGeometry(r, 0.005, 4, 20), rope), x, S.cy, 0, g); k.rotation.y = Math.PI / 2; ends = []; apex = [x, S.cy + r, 0];
    } else if (trap === 'drum') { ends = []; apex = [0, S.y1 + 0.068, 0]; }   // 위 그물의 줄 고리
    else { const r = S.R ?? S.Rt; ends = [0, 1, 2].map((q) => { const a = q * Math.PI * 2 / 3 + 0.5; return [Math.cos(a) * r, S.y1 + 0.01, Math.sin(a) * r]; }); apex = [0, S.y1 + 0.17, 0]; }
    for (const e of ends) kit.rod(e, apex, 0.004, rope, g);
    const sway = new THREE.Group(); sway.position.set(...apex); g.add(sway);
    const V = (x, y, z) => new THREE.Vector3(x, y, z), up = 2.3 - apex[1], curve = new THREE.CatmullRomCurve3([V(0, 0, 0), V(-0.05, up * 0.16, 0.03), V(-0.16, up * 0.36, -0.03), V(-0.24, up * 0.62, -0.2), V(-0.4, up, -0.5)]);
    sway.add(new THREE.Mesh(new THREE.TubeGeometry(curve, 26, 0.005, 5), rope));
    return sway;
  }

  // ── 헤엄 ──
  const swimmers = [...crit.values()].filter((c) => c.swims), trough = S.type === 'tube';
  const top = S.type === 'tube' ? S.cy + S.R * 0.85 : S.type === 'pot' ? S.cy + S.Rmax * 0.8 : S.y1;
  const box = S.type === 'box' ? [S.hx, S.hz] : S.type === 'tube' ? [S.hx, S.R] : [S.R ?? S.Rb ?? S.L / 2, S.R ?? S.Rb ?? S.Rmax];
  const SP = { sdf: (x, y, z) => space.sdf(x, y, z, false), normal: (x, y, z, _o, o) => space.normal(x, y, z, false, o), box, waterY: 9 };
  const others = () => [...crit.values()].filter((c) => !c.swims && !c.gone);
  const swim = createSwimBodies({
    THREE, SP, rng, bodies: crit, trough, ceil: () => top, roof: trough || S.type === 'pot' ? 9 : S.y1,
    floorAt: (_x, z) => (trough ? Math.max(0.006, S.cy - Math.sqrt(Math.max(0, S.R ** 2 - z * z))) : S.y0 ?? 0.01),
    ground: function* (me) {
      for (const c of others()) yield { x: c.node.position.x, z: c.node.position.z, r: c.rad * 0.6 };
      for (const c of swimmers) if (c !== me && c.low) yield { x: c.node.position.x, z: c.node.position.z, r: c.r };
    },
  });
  /** 게 · 문어 · 장어 · 고둥의 몸 — 물고기가 비켜 가는 공 */
  const ball = new THREE.Vector3();
  function balls() {
    const out = [];
    for (const c of others()) if (c.chain) for (let i = 0; i < c.chain.n; i++) { c.chain.point(i, ball); out.push({ p: ball.clone(), r: c.chain.R[i] }); } else if (c.rig) out.push(...c.rig.bodyWorld([]));
    return out;
  }
  const water = { tempC: 16 };
  function swimTick(dt) {
    for (const c of swimmers) { c.t += dt; swim.step(c, dt, water); }
    if (swimmers.length) swim.separate(swimmers, balls());
  }
  /** 물고기를 통발 안에 풀어놓는다 — 서로 · 벽 · 다른 생물에서 비켜 자리를 잡을 때까지 미리 헤엄친다 */
  function start() {
    for (const c of swimmers) {
      Object.assign(c, { f: { cm: c.it.lenM * 100, vigor: 90 }, T: { o2: 0, bladder: !c.it.benthic }, root: c.vox.root, len: c.it.lenM, h: rng() * Math.PI * 2, dist: 0 });
      c.node.rotation.order = 'YXZ'; swim.init(c, !!c.it.flat);
      swim.settle(c, Math.max(c.hd, 0.03), Math.max(c.hd, top - c.hd));
    }
    for (let k = 0; k < 40; k++) swimTick(1 / HZ);
  }

  let clock = 0, acc = 0, haulT = -1;
  function draw(dt) {
    clock += dt;
    surface.position.y = SKY + Math.sin(clock * 1.1) * 0.012;
    surfW.draw(clock, 'rgba(150,205,205,0.42)', 'rgba(236,250,252,0.62)', 0.12, 1.25);
    floorW.draw(clock * 0.8 + 9, null, 'rgba(240,255,250,0.55)', 0.14);
    motes(clock, dt, 0.028, 0.8);
    const slack = haulT < 0 ? 1 : 0.2; line.rotation.set(Math.sin(clock * 0.7) * 0.03 * slack, 0, Math.sin(clock * 0.55 + 1) * 0.04 * slack);
  }
  draw(0);
  return {
    start,
    /** @returns {boolean} 물 밖으로 다 올라왔나 */
    step(dt) {
      acc = Math.min(acc + dt, 0.4);
      while (acc >= 1 / HZ) { acc -= 1 / HZ; swimTick(1 / HZ); draw(1 / HZ); }
      if (haulT < 0) return false;
      haulT = Math.min(1, haulT + dt / HAUL_SEC); set.position.y = -(SKY + 0.12) * haulT * haulT * (3 - 2 * haulT);
      for (const c of swimmers) c.startle = Math.max(c.startle, 0.35);
      return haulT >= 1;
    },
    haul() { if (haulT < 0) haulT = 0; },
  };
}
