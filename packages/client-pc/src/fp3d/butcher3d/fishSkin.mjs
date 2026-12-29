/**
 * @file fishSkin.mjs
 * @description 415 손질 3D — 감성돔 껍질과 지느러미. 껍질은 새로 그린다(도감 도트 그림은 비율과 색만 참고 — 아이템 사진용).
 */
import { yTop, yBot, clamp, lerp, smooth } from './fishAnatomy.mjs';

/** 껍질 그림의 자리 — x 0 ~ 30 · y −6 ~ 7 */
export const SKIN = { w: 2048, h: 888, x1: 30, y0: -6, y1: 7 };
const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; };

/** 색 한 장 · 높낮이 한 장(r = 높이) */
export function skinTextures(THREE) {
  const { w, h, x1, y0, y1 } = SKIN, col = canvas(w, h), hgt = canvas(w, h), g = col.getContext('2d'), b = hgt.getContext('2d');
  const X = (x) => x / x1 * w, Y = (y) => (y1 - y) / (y1 - y0) * h, S = w / x1;
  // 등은 짙은 쥐색, 옆은 은빛, 배는 흰빛 — 등선 · 배선에서 잰 비율로 물들인다
  const im = g.createImageData(w, h), d = im.data;
  for (let i = 0; i < w; i++) {
    const x = i / w * x1, T = yTop(x), B = yBot(x);
    for (let j = 0; j < h; j++) {
      const y = y1 - j / h * (y1 - y0), t = clamp((y - B) / (T - B)), k = (j * w + i) * 4;
      const back = smooth(0.58, 1, t), bel = smooth(0.34, 0.04, t), head = smooth(9, 5.5, x);
      // 옅은 세로 띠 여섯 — 감성돔의 표
      let bar = 0; for (let q = 0; q < 6; q++) { const cx = 10.6 + q * 2.75 + (t - 0.7) * -0.5; bar += Math.exp(-(((x - cx) / 0.62) ** 2)); }
      bar *= smooth(0.22, 0.55, t) * (1 - head) * 0.42;
      let r = lerp(118, 38, back), gg = lerp(126, 43, back), bb = lerp(133, 50, back);
      r = lerp(r, 188, bel); gg = lerp(gg, 190, bel); bb = lerp(bb, 188, bel);
      const dk = 1 - bar - head * 0.12; d[k] = r * dk; d[k + 1] = gg * dk; d[k + 2] = bb * dk; d[k + 3] = 255;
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
  const gill = [[7.0, 4.3], [8.0, 3.6], [8.7, 2.4], [9.15, 1.0], [8.95, -0.4], [8.3, -1.9], [7.4, -3.2], [6.3, -4.0], [5.2, -4.1]];
  line(g, gill.map(([x, y]) => [x + 0.13, y]), 0.22, 'rgba(24,26,30,.6)', 5); line(g, gill, 0.09, 'rgba(20,22,26,.85)', 1); line(g, gill.map(([x, y]) => [x - 0.22, y]), 0.2, 'rgba(236,240,240,.4)', 5);
  line(b, gill.map(([x, y]) => [x + 0.2, y]), 0.42, '#3c3c3c', 6); line(b, gill.map(([x, y]) => [x - 0.2, y]), 0.35, '#b4b4b4', 7);
  const pre = [[5.9, 2.9], [6.7, 2.0], [6.9, 0.5], [6.7, -1.2], [6.0, -2.4], [4.9, -2.9]]; line(g, pre, 0.12, 'rgba(40,44,50,.45)', 3); line(b, pre, 0.2, '#5c5c5c', 5);
  blob(g, 8.75, 2.7, 0.55, 0.75, 'rgba(18,20,24,.5)', 9);
  // 주둥이 · 입
  const mouth = [[0.0, -1.0], [1.0, -1.15], [2.0, -1.5], [2.75, -2.05]];
  line(g, mouth.map(([x, y]) => [x, y + 0.24]), 0.36, 'rgba(120,122,126,.75)', 4); line(g, mouth.map(([x, y]) => [x, y - 0.26]), 0.34, 'rgba(208,200,194,.7)', 4); line(g, mouth, 0.12, 'rgba(26,18,20,.95)', 1);
  line(b, mouth, 0.24, '#2c2c2c', 3); line(b, mouth.map(([x, y]) => [x, y + 0.3]), 0.3, '#a6a6a6', 5);
  blob(g, 2.35, 1.35, 0.13, 0.09, 'rgba(14,16,20,.9)', 1); blob(g, 2.75, 1.45, 0.17, 0.11, 'rgba(14,16,20,.9)', 1); blob(b, 2.75, 1.45, 0.18, 0.13, '#303030', 2);
  // 눈 둘레
  blob(g, 4.4, 1.6, 1.25, 1.2, 'rgba(48,52,58,.55)', 8); blob(b, 4.4, 1.6, 1.12, 1.1, '#9a9a9a', 8);
  // 옆줄
  const lat = []; for (let x = 8.9; x < 28.8; x += 0.5) { const k = (x - 8.9) / 20; lat.push([x, lerp(yTop(x) - 2.05, -0.05, smooth(0.35, 1, k))]); }
  line(g, lat, 0.07, 'rgba(38,42,48,.55)', 1); line(b, lat, 0.1, '#666', 2);
  const T = (c, srgb) => { const t = new THREE.CanvasTexture(c); t.anisotropy = 8; if (srgb) t.encoding = THREE.sRGBEncoding; return t; };
  return { col: T(col, 1), hgt: T(hgt, 0) };
}
/** 껍질 셰이더 — 비늘을 친 자리의 비늘집 무늬가 줄지어 남는다 */
export const GLSL_SKIN = /* glsl */`
uniform sampler2D uSkin, uSkinH;
vec4 skinCol(vec3 q, out float hgt){
  vec2 uv = vec2(q.x / ${SKIN.x1}., (q.y - (${SKIN.y0}.)) / ${SKIN.y1 - SKIN.y0}.); vec3 c = texture2D(uSkin, uv).rgb; c = pow(c, vec3(2.2)); hgt = (texture2D(uSkinH, uv).r - .5) * .16;
  float body = smoothstep(8.6, 9.6, q.x + q.y * .12) * smoothstep(29.4, 28.6, q.x), z = surfZ(q.x, q.y), arc = q.y + z * .35 * q.y / sqrt(q.y * q.y + 1.2);
  vec2 g = vec2(q.x / .46, arc / .40); float row = floor(g.y); g.x += mod(row, 2.) * .5; vec2 f = fract(g) - vec2(.5, .5); f.x += .12;
  float e = length(f * vec2(1., .92)); float rim = smoothstep(.36, .50, e) * step(-.35, f.x + abs(f.y) * .4);
  c *= 1. - rim * .20 * body; c *= 1. + (h21(floor(g)) - .5) * .13 * body; hgt += (smoothstep(.55, .1, e) * .022) * body;
  c *= .95 + .1 * fbm(q * 1.3); hgt += fbm(q * 7.) * .008;
  return vec4(c, 1.);
}`;

/** 지느러미 — 줄기마다 뿌리와 끝. [뿌리x, 뿌리y, 끝x, 끝y, 가시인가] */
const fan = (n, f) => Array.from({ length: n }, (_, i) => f(i / (n - 1), i));
export const FINS = {
  dorsal: fan(22, (t, i) => { const x = lerp(9.7, 24.9, t), sp = i < 11, h = sp ? [1.5, 2.5, 3.1, 3.2, 3.0, 2.75, 2.5, 2.25, 2.05, 1.9, 1.8][i] : lerp(1.95, 1.15, (i - 11) / 10); return [x, yTop(x) - 0.12, x + h * (sp ? 0.42 : 0.75), yTop(x) + h * 0.88, sp]; }),
  anal: fan(11, (t, i) => { const x = lerp(19.7, 24.9, t), sp = i < 3, h = sp ? [0.9, 2.2, 2.0][i] : lerp(1.95, 0.95, (i - 3) / 7); return [x, yBot(x) + 0.12, x + h * 0.72, yBot(x) - h * 0.8, sp]; }),
  caudal: fan(19, (t) => { const a = Math.abs(t - 0.5) * 2, s = t < 0.5 ? 1 : -1; return [lerp(29.0, 28.7, a * a), lerp(1.45, -1.62, t), lerp(32.4, 34.9, a ** 1.25), s * lerp(0.0, 4.5, a ** 1.05) - 0.06, false]; }),
  pectoral: fan(14, (t) => [10.35 + t * 0.35, lerp(0.35, -1.1, t), lerp(18.6, 12.4, t ** 0.75), lerp(0.55, -2.9, t ** 0.8), false]),
  pelvic: fan(7, (t, i) => [lerp(10.7, 11.5, t), yBot(11) + 0.15, lerp(14.2, 12.6, t), lerp(-7.2, -6.2, t), i === 0]),
};
/** 머리에 붙은 지느러미를 접는다(k 0 쉼 ~ 1 접힘) — 줄기를 부채 접듯 모아 뿌리에서 주둥이 쪽(to rad)으로 젖힌다. 실제로 이렇게 젖혀 눌러 두고 그 뒤를 자른다 */
export const foldRays = (rays, k, to, spread) => rays.map((r, i) => { const dx = r[2] - r[0], dy = r[3] - r[1], l = Math.hypot(dx, dy), a = lerp(Math.atan2(dy, dx), to + (0.5 - i / (rays.length - 1)) * spread, k); const m = (rays[0][1] + rays[rays.length - 1][1]) / 2, t = i / (rays.length - 1) * 2 - 1, x = r[0] + 0.45 * k * (1 - t * t), y = lerp(r[1], m, 0.3 * k); return [x, y, x + Math.cos(a) * l, y + Math.sin(a) * l, r[4]]; });
const FK = 4, FV = 10;
/** 지느러미 격자의 점 자리(줄기 사이 FK칸 · 높이 FV칸) */
export function finPoints(rays, put, out) {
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
