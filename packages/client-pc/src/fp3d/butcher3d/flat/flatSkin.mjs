/**
 * @file flatSkin.mjs
 * @description 납작 생선의 껍질 두 장 — 눈 있는 면(모래빛 바탕 · 얼룩 · 흰 점)과 눈 없는 면(흰 배). 색은 rgb, 잔 높낮이는 a에 담는다.
 */
import { lerp, clamp, smooth } from './flatAnatomy.mjs';

const hash = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };
const noise = (a, b) => { const i = Math.floor(a), j = Math.floor(b), f = a - i, g = b - j, u = f * f * (3 - 2 * f), w = g * g * (3 - 2 * g); return lerp(lerp(hash(i, j), hash(i + 1, j), u), lerp(hash(i, j + 1), hash(i + 1, j + 1), u), w); };
const fbm = (a, b) => noise(a, b) * 0.55 + noise(a * 2.1 + 5, b * 2.1) * 0.3 + noise(a * 4.3, b * 4.3 + 9) * 0.15;
const seg = (L, x, y) => { let m = 99; for (let i = 0; i < L.length - 1; i++) { const [ax, ay] = L[i], bx = L[i + 1][0] - ax, by = L[i + 1][1] - ay, t = clamp(((x - ax) * bx + (y - ay) * by) / (bx * bx + by * by)); m = Math.min(m, Math.hypot(x - ax - bx * t, y - ay - by * t)); } return m; };
/** 흩어진 둥근 점 — 가장 가까운 점의 짙기 */
const dots = (x, y, gap, r, keep, off) => { const gx = Math.floor(x / gap), gy = Math.floor(y / gap); let d = 0; for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) { const i = gx + a, j = gy + b; if (hash(i + off, j) > keep) continue; const R = r * (0.55 + 0.9 * hash(i + 2 + off, j + 5)), q = Math.hypot(x - (i + 0.15 + 0.7 * hash(i + 7 + off, j)) * gap, y - (j + 0.15 + 0.7 * hash(i, j + 3 + off)) * gap) / R; d = Math.max(d, smooth(1.15, 0.6, q)); } return d; };

export function flatSkin(THREE, A) {
  const { F } = A, S = F.skin, W = 900, H = 420, y0 = Math.min(...F.body.map((r) => r[2])) - 0.2, y1 = Math.max(...F.body.map((r) => r[1])) + 0.2, k = F.total / 44, hx = A.headX(0);
  const paint = (eyed) => {
    const d = new Uint8Array(W * H * 4);
    for (let j = 0, o = 0; j < H; j++) { const y = lerp(y0, y1, (j + 0.5) / H); for (let i = 0; i < W; i++, o += 4) {
      const x = (i + 0.5) / W * F.xmax, X = x / k, Y = y / k, t = A.edgeT(x, y); let c, h = 128;
      if (eyed) {
        const big = fbm(X * 0.33 + 3, Y * 0.33), mid = fbm(X * 0.95, Y * 0.95 + 7), m = clamp((big - 0.5) * 2.6 + (mid - 0.5) * 1.5, -1, 1);
        c = S.base.map((v, q) => (m > 0 ? lerp(v, S.light[q], m * 0.75) : lerp(v, S.dark[q], -m * S.blotch)));
        const dk = dots(X, Y, 2.9, 0.62 + 0.4 * S.blotch, 0.42, 11) * (0.3 + 0.4 * S.blotch); c = c.map((v, q) => lerp(v, S.dark[q], dk));
        const sp = Math.max(dots(X, Y, 1.35, 0.17, 0.5, 0), dots(X, Y, 3.4, 0.3, 0.55, 23)) * S.spotK * smooth(0, 3, X); c = c.map((v, q) => lerp(v, S.spot[q], sp * 0.85));
        const edge = smooth(0.82, 1, t); c = c.map((v, q) => lerp(v, S.fin[q], edge * 0.55));
      } else {
        const n = fbm(X * 0.6, Y * 0.6 + 31); c = S.blind.map((v, q) => v - (q === 0 ? 5 : q === 1 ? 12 : 14) * n - 16 * smooth(0.75, 1, t));
      }
      // 옆줄 — 가슴지느러미 위에서 등 쪽으로 활처럼 휜다
      const L = F.lateral, ly = A.spineY(Math.max(x, L.x[1])) + L.arch * smooth(L.x[1] + 1.5, L.x[0] + (L.x[1] - L.x[0]) * 0.35, x) + (x < L.x[1] ? 0.1 : 0), ll = smooth(0.13 * k + 0.02, 0.03, Math.abs(y - ly)) * smooth(L.x[0] - 0.4, L.x[0] + 0.3, x); c = c.map((v, q) => (eyed ? lerp(v, S.light[q], ll * 0.55) : v - 14 * ll)); h += 26 * ll;
      if (x < hx + 2) {
        const gl = seg(F.gill, x, y), pr = seg(F.pre, x, y), mo = seg(F.mouth, x, y), dark = (v, a) => { c = c.map((q) => q * (1 - v * a)); };
        dark(smooth(0.16 * k + 0.03, 0.02, gl), eyed ? 0.75 : 0.35); h -= 70 * smooth(0.3 * k, 0.02, gl); dark(smooth(0.3 * k, 0, pr), eyed ? 0.35 : 0.12); h -= 26 * smooth(0.35 * k, 0, pr);
        dark(smooth(F.jawW + 0.04, F.jawW * 0.4, mo), eyed ? 0.92 : 0.6); h -= 80 * smooth(0.22, 0.02, mo);
        if (eyed) for (const e of F.eyes) { const r = Math.hypot(x - e.x, y - e.y) / e.r; const ring = smooth(1.55, 1.18, r) * smooth(0.8, 1.0, r); c = c.map((v, q) => lerp(v, S.light[q], ring * 0.45)); dark(smooth(0.86, 0.72, r), 0.5); }
        if (eyed) for (const [nx, ny] of [[F.eyes[1].x * 0.55, F.eyes[1].y * 0.6 + 0.35 * k], [F.eyes[1].x * 0.72, F.eyes[1].y * 0.6 + 0.55 * k]]) { const r = smooth(0.16 * k, 0.05 * k, Math.hypot(x - nx, y - ny)); dark(r, 0.8); h -= 50 * r; }
      }
      d[o] = clamp(c[0], 0, 255); d[o + 1] = clamp(c[1], 0, 255); d[o + 2] = clamp(c[2], 0, 255); d[o + 3] = clamp(h, 0, 255);
    } }
    const T = new THREE.DataTexture(d, W, H, THREE.RGBAFormat); T.minFilter = THREE.LinearMipmapLinearFilter; T.magFilter = THREE.LinearFilter; T.generateMipmaps = true; T.anisotropy = 8; T.needsUpdate = true; return T;
  };
  const f = (v) => v.toFixed(4);
  return { eyed: paint(true), blind: paint(false), glsl: /* glsl */`
uniform sampler2D uSkinE, uSkinB;
vec4 skinCol(vec3 q, out float hgt){
  vec2 uv = vec2(q.x / ${f(F.xmax)}, (q.y - (${f(y0)})) / ${f(y1 - y0)}); vec4 t = q.z > 0. ? texture2D(uSkinE, uv) : texture2D(uSkinB, uv);
  // 잔 비늘 — 뒤로 겹친 비늘 끝이 살짝 솟는다. 멀어지면 지운다
  vec2 g = q.xy / ${f(0.15 * k)}; g.y += .5 * mod(floor(g.x), 2.); vec2 c_ = fract(g) - vec2(.35, .5); float s_ = smoothstep(.62, .3, length(c_ * vec2(1.1, 1.))), fade = (1. - smoothstep(.25, .8, fwidth(g.x) + fwidth(g.y))) * smoothstep(${f(F.gill[2][0] - 1.2 * k)}, ${f(F.gill[2][0] + 0.6 * k)}, q.x);
  hgt = (t.a - .5) * .35 + s_ * .008 * fade; return vec4(pow(t.rgb * (1. - .10 * (1. - s_) * fade), vec3(2.2)), 1.);
}` };
}
