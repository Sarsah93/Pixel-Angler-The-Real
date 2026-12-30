/**
 * @file fishSkin.mjs
 * @description 415 손질 3D — 껍질과 지느러미(색 · 무늬 · 지느러미 줄기는 fishSpec의 생선 표에서). 껍질은 새로 그린다(도감 도트 그림은 비율과 색만 참고 — 아이템 사진용).
 */
import { FISH, REF } from './fishSpec.mjs';
import { yTop, yBot, clamp, lerp, smooth, RX, RY, KD, F, XMAX, onFish, fl } from './fishAnatomy.mjs';

const R0 = FISH[REF], sk = (k) => (F.skin && k in F.skin ? F.skin[k] : R0.skin[k]), /** 얼굴 선 — 그 생선 줄에 없으면 기준 생선 것을 제 머리에 맞춰 옮긴다 */ face = (k) => F.skin?.[k] ?? R0.skin[k].map(([x, y]) => [RX(x), RY(x, y)]);

/** SKIN = 껍질 그림의 자리(x 0 ~ 몸 끝 · y = 생선 표의 grid) · FINS = 지느러미 — 줄기마다 [뿌리x, 뿌리y, 끝x, 끝y, 가시인가] */
export let SKIN, GLSL_SKIN, FINS;
const fan = (n, f) => Array.from({ length: n }, (_, i) => f(i / (n - 1), i));
const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
const noise = (a, b) => { const i = Math.floor(a), j = Math.floor(b), f = a - i, g = b - j, u = f * f * (3 - 2 * f), w = g * g * (3 - 2 * g); return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), w); };
/** 무늬 — 그 점이 어두워지는 몫(0 ~ 1). x · y = 몸 자리 · t = 배 0 ~ 등 1 · head = 머리인 몫 */
const PATTERN = {
  /** 세로 띠 */ bars: (p, x, y, t, head) => { let bar = 0; for (let q = 0; q < p.n; q++) { const cx = p.x0 + q * p.dx + (t - 0.7) * p.lean; bar += Math.exp(-(((x - cx) / p.w) ** 2)); } return bar * smooth(p.t[0], p.t[1], t) * (1 - head) * p.k; },
  /** 흩어진 잔 점 */ dots: (p, x, y, t, head) => { const gx = Math.floor(x / p.gap), gy = Math.floor(y / p.gap); let d = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const i = gx + a, j = gy + b; if (hash(i, j) < 0.45) continue; const cx = (i + 0.2 + 0.6 * hash(i + 7, j)) * p.gap, cy = (j + 0.2 + 0.6 * hash(i, j + 3)) * p.gap, r = p.size * (0.6 + 0.6 * hash(i + 2, j + 5)); d = Math.max(d, Math.exp(-(((x - cx) ** 2 + (y - cy) ** 2) / (r * r)))); } return d * smooth(p.t[0], p.t[1], t) * (1 - head) * p.k; },
  /** 길이 쪽 줄 */ stripes: (p, x, y, t, head) => { const v = (t - p.t[0]) / (p.t[1] - p.t[0]) * p.n; if (v < 0 || v > p.n) return 0; return Math.exp(-(((v - Math.floor(v) - 0.5) / p.w) ** 2)) * (1 - head * 0.6) * p.k; },
  /** 얼룩 */ mottle: (p, x, y, t) => smooth(0.5, 0.7, noise(x / p.size, y / p.size) * 0.6 + noise(x / p.size * 2.3 + 9, y / p.size * 2.3) * 0.4) * smooth(p.t[0], p.t[1], t) * p.k,
};
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/** 색 한 장 · 높낮이 한 장(r = 높이) */
export function skinTextures(THREE) {
  const { w, h, x1, y0, y1 } = SKIN, side = sk('side'), bk = sk('back'), bl = sk('belly'), bT = sk('backT'), lT = sk('bellyT'), hd = sk('head'), pat = sk('pattern'), eye = F.eye ?? R0.eye, col = canvas(w, h), hgt = canvas(w, h), g = col.getContext('2d'), b = hgt.getContext('2d');
  const X = (x) => x / x1 * w, Y = (y) => (y1 - y) / (y1 - y0) * h, S = w / x1;
  // 등 · 옆 · 배의 색을 등선 · 배선에서 잰 비율로 물들인다
  const im = g.createImageData(w, h), d = im.data;
  for (let i = 0; i < w; i++) {
    const x = i / w * x1, T = yTop(x), B = yBot(x);
    for (let j = 0; j < h; j++) {
      const y = y1 - j / h * (y1 - y0), t = clamp((y - B) / (T - B)), k = (j * w + i) * 4;
      const back = smooth(bT[0], bT[1], t), bel = smooth(lT[0], lT[1], t), head = smooth(hd[0], hd[1], x);
      const bar = PATTERN[pat.kind](pat, x, y, t, head);
      let r = lerp(side[0], bk[0], back), gg = lerp(side[1], bk[1], back), bb = lerp(side[2], bk[2], back);
      r = lerp(r, bl[0], bel); gg = lerp(gg, bl[1], bel); bb = lerp(bb, bl[2], bel);
      const dk = 1 - bar - head * hd[2]; d[k] = r * dk; d[k + 1] = gg * dk; d[k + 2] = bb * dk; d[k + 3] = 255;
    }
  }
  g.putImageData(im, 0, 0); b.fillStyle = '#808080'; b.fillRect(0, 0, w, h);
  for (const c of [g, b]) { c.lineCap = c.lineJoin = 'round'; }
  const line = (c, pts, wd, st, bl = 0) => {
    c.save(); c.filter = bl ? `blur(${bl}px)` : 'none'; c.strokeStyle = st; c.lineWidth = wd * S; c.beginPath(); c.moveTo(X(pts[0][0]), Y(pts[0][1]));
    for (let i = 1; i < pts.length - 1; i++) { const m = [(pts[i][0] + pts[i + 1][0]) / 2, (pts[i][1] + pts[i + 1][1]) / 2]; c.quadraticCurveTo(X(pts[i][0]), Y(pts[i][1]), X(m[0]), Y(m[1])); }
    const e = pts[pts.length - 1]; c.lineTo(X(e[0]), Y(e[1])); c.stroke(); c.restore();
  };
  const blob = (c, x, y, rx, ry, st, bl) => { c.save(); c.filter = `blur(${bl}px)`; c.fillStyle = st; c.beginPath(); c.ellipse(X(x), Y(y), rx * S, ry * S, 0, 0, 7); c.fill(); c.restore(); };
  // 아가미 덮개 — 뒤 테는 단이 진다
  const gill = face('gill');
  line(g, gill.map(([x, y]) => [x + 0.13, y]), 0.22, 'rgba(24,26,30,.6)', 5); line(g, gill, 0.09, 'rgba(20,22,26,.85)', 1); line(g, gill.map(([x, y]) => [x - 0.22, y]), 0.2, 'rgba(236,240,240,.4)', 5);
  line(b, gill.map(([x, y]) => [x + 0.2, y]), 0.42, '#3c3c3c', 6); line(b, gill.map(([x, y]) => [x - 0.2, y]), 0.35, '#b4b4b4', 7);
  const pre = face('pre'); line(g, pre, 0.12, 'rgba(40,44,50,.45)', 3); line(b, pre, 0.2, '#5c5c5c', 5);
  { const [bx, by] = F.skin?.blot ?? [RX(R0.skin.blot[0]), RY(...R0.skin.blot)]; blob(g, bx, by, 0.55, 0.75, 'rgba(18,20,24,.5)', 9); }
  // 주둥이 · 입
  const mouth = sk('mouth'), nos = sk('nostril');
  line(g, mouth.map(([x, y]) => [x, y + 0.24]), 0.36, 'rgba(120,122,126,.75)', 4); line(g, mouth.map(([x, y]) => [x, y - 0.26]), 0.34, 'rgba(208,200,194,.7)', 4); line(g, mouth, 0.12, 'rgba(26,18,20,.95)', 1);
  line(b, mouth, 0.24, '#2c2c2c', 3); line(b, mouth.map(([x, y]) => [x, y + 0.3]), 0.3, '#a6a6a6', 5);
  blob(g, nos[0][0], nos[0][1], 0.13, 0.09, 'rgba(14,16,20,.9)', 1); blob(g, nos[1][0], nos[1][1], 0.17, 0.11, 'rgba(14,16,20,.9)', 1); blob(b, nos[1][0], nos[1][1], 0.18, 0.13, '#303030', 2);
  // 눈 둘레
  blob(g, eye.x, eye.y, eye.ring, eye.ring - 0.05, 'rgba(48,52,58,.55)', 8); blob(b, eye.x, eye.y, eye.ring - 0.13, eye.ring - 0.15, '#9a9a9a', 8);
  // 옆줄
  const L = sk('lateral'); if (L) { const [l0, l1, drop, yEnd] = F.skin?.lateral ?? [RX(L[0]), RX(L[1]), L[2] * KD, RY(L[1], L[3])], lat = []; for (let x = l0; x < l1; x += 0.5) { const k = (x - l0) / (l1 - l0 + 0.1); lat.push([x, lerp(yTop(x) - drop, yEnd, smooth(0.35, 1, k))]); }
    line(g, lat, 0.07, 'rgba(38,42,48,.55)', 1); line(b, lat, 0.1, '#666', 2); }
  const T = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.anisotropy = 8; if (srgb) t.encoding = THREE.sRGBEncoding; return t; };
  return { col: T(col, 1), hgt: T(hgt, 0) };
}
/** 껍질 셰이더 — 비늘을 친 자리의 비늘집 무늬가 줄지어 남는다 */
const glslSkin = () => { const sc = sk('scale'), sd = F.skin?.scaled ?? R0.skin.scaled.map(RX); return /* glsl */`
uniform sampler2D uSkin, uSkinH;
vec4 skinCol(vec3 q, out float hgt){
  vec2 uv = vec2(q.x / ${fl(SKIN.x1)}, (q.y - (${fl(SKIN.y0)})) / ${fl(SKIN.y1 - SKIN.y0)}); vec3 c = texture2D(uSkin, uv).rgb; c = pow(c, vec3(2.2)); hgt = (texture2D(uSkinH, uv).r - .5) * .16;
  float body = smoothstep(${fl(sd[0])}, ${fl(sd[1])}, q.x + q.y * .12) * smoothstep(${fl(sd[2])}, ${fl(sd[3])}, q.x), z = surfZ(q.x, q.y), arc = q.y + z * .35 * q.y / sqrt(q.y * q.y + 1.2);
  vec2 g = vec2(q.x / ${fl(sc[0])}, arc / ${fl(sc[1])}); float row = floor(g.y); g.x += mod(row, 2.) * .5; vec2 f = fract(g) - vec2(.5, .5); f.x += .12;
  float e = length(f * vec2(1., .92)); float rim = smoothstep(.36, .50, e) * step(-.35, f.x + abs(f.y) * .4);
  c *= 1. - rim * .20 * body; c *= 1. + (h21(floor(g)) - .5) * .13 * body; hgt += (smoothstep(.55, .1, e) * .022) * body;
  c *= .95 + .1 * fbm(q * 1.3); hgt += fbm(q * 7.) * .008;
  return vec4(c, 1.);
}`; };

/** 생선 표의 지느러미 → 줄기들 */
function buildFins() {
  const f = F.fins ?? R0.fins, spiny = ({ x, n, spines, soft }, top) => fan(n, (t, i) => { const X = lerp(x[0], x[1], t), ns = spines.length, sp = i < ns, h = sp ? spines[i] : lerp(soft[0], soft[1], (i - ns) / (n - ns - 1)); return top ? [X, yTop(X) - 0.12, X + h * (sp ? 0.42 : 0.75), yTop(X) + h * 0.88, sp] : [X, yBot(X) + 0.12, X + h * 0.72, yBot(X) - h * 0.8, sp]; });
  const c = f.caudal, p = f.pectoral, v = f.pelvic, out = { anal: spiny(f.anal, false),
    caudal: fan(c.n, (t) => { const a = Math.abs(t - 0.5) * 2, s = t < 0.5 ? 1 : -1; return [lerp(c.root[0], c.root[1], a * a), lerp(c.y[0], c.y[1], t), lerp(c.tip[0], c.tip[1], a ** 1.25), s * lerp(0.0, c.spread, a ** 1.05) - 0.06, false]; }),
    pectoral: fan(p.n, (t) => [p.x + t * 0.35, lerp(p.y[0], p.y[1], t), lerp(p.tipX[0], p.tipX[1], t ** 0.75), lerp(p.tipY[0], p.tipY[1], t ** 0.8), false]),
    pelvic: fan(v.n, (t, i) => [lerp(v.x[0], v.x[1], t), yBot(v.at) + 0.15, lerp(v.tipX[0], v.tipX[1], t), lerp(v.tipY[0], v.tipY[1], t), i === 0]) };
  f.dorsal.forEach((d, i) => { out[i ? `dorsal${i + 1}` : 'dorsal'] = spiny(d, true); }); return out;
}
/** 몸통에 남는 지느러미(등 · 뒷 · 꼬리)의 이름들 */
export const bodyFins = () => Object.keys(FINS).filter((k) => k !== 'pectoral' && k !== 'pelvic');
onFish(() => { const g = F.grid ?? R0.grid; SKIN = { w: 2048, h: 888, x1: XMAX, y0: g.y0, y1: g.y1 }; GLSL_SKIN = glslSkin(); FINS = buildFins(); });
/** 머리에 붙은 지느러미를 젖힌다 — 줄기를 부채 접듯 모아 뿌리에서 주둥이 쪽(to rad)으로 눕힌다. 실제로 이렇게 젖혀 눌러 두고 그 뒤를 자른다 */
export const foldRays = (rays, to, spread) => rays.map((r, i) => { const t = i / (rays.length - 1), l = Math.hypot(r[2] - r[0], r[3] - r[1]), a = to + (0.5 - t) * spread, x = r[0] + 0.45 * (1 - (t * 2 - 1) ** 2), y = lerp(r[1], (rays[0][1] + rays[rays.length - 1][1]) / 2, 0.3); return [x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, r[4]]; });
const FK = 4, FV = 10;
/** 지느러미 격자의 점 자리(줄기 사이 FK칸 · 높이 FV칸) */
function finPoints(rays, put, out) {
  const n = (rays.length - 1) * FK + 1;
  for (let i = 0, o = 0; i < n; i++) {
    const u = i / FK, a = Math.min(rays.length - 2, Math.floor(u)), t = u - a, r = [0, 1, 2, 3].map((q) => lerp(rays[a][q], rays[a + 1][q], t));
    for (let j = 0; j <= FV; j++, o += 3) { const s = j / FV, bow = Math.sin(s * Math.PI) * 0.06, p = put(lerp(r[0], r[2], s) + bow * (r[3] - r[1]), lerp(r[1], r[3], s) - bow * (r[2] - r[0]), s, u); out[o] = p[0]; out[o + 1] = p[1]; out[o + 2] = p[2]; }
  }
  return out;
}
/** 지느러미 한 장 — fuv.x = 줄기 번호 · fuv.y = 뿌리 0 ~ 끝 1 · fuv.z = 여린 줄기인가(0이면 가시) */
export function finGeometry(THREE, rays, put) {
  const n = (rays.length - 1) * FK + 1, uv = [], idx = [];
  for (let i = 0; i < n; i++) { const u = i / FK, a = Math.min(rays.length - 2, Math.floor(u)); for (let j = 0; j <= FV; j++) uv.push(u, j / FV, lerp(+!rays[a][4], +!rays[a + 1][4], u - a)); }
  for (let i = 0; i < n - 1; i++) for (let j = 0; j < FV; j++) { const p = i * (FV + 1) + j; idx.push(p, p + FV + 1, p + 1, p + 1, p + FV + 1, p + FV + 2); }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(finPoints(rays, put, new Float32Array(n * (FV + 1) * 3)), 3)); g.setAttribute('fuv', new THREE.Float32BufferAttribute(uv, 3)); g.setIndex(idx); g.computeVertexNormals(); return g;
}
