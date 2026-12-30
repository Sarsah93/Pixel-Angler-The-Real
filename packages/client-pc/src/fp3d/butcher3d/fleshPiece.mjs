/**
 * @file fleshPiece.mjs
 * @description 415(6) 손질 3D — 도마 위 살 조각 하나(등살 · 뱃살 · 지아이 줄 · 껍질 · 회 한 점). 여섯 면짜리 덩이를 (길이 · 폭 · 높이) 0 ~ 1로 나눠 그린다.
 * 색은 몸속 색 함수(GLSL_FLESH)를 쉬는 자리로 물어 칠한다 — 어디를 어떻게 잘라도 그 자리의 결 · 혈합육 · 지아이뼈가 단면에 나온다.
 * 자리: 생선 자리(x 주둥이 → 꼬리 · y 등 쪽 +) + 도마에서 잰 높이 h. up = −1이면 살이 위(껍질이 도마), +1이면 껍질 쪽이 위.
 */
import { GLSL_SHAPE, GLSL_FLESH, F, RX, RY, v3, onFish, fishKey, surfZ, cavZ, spineY, spineR, at, clamp, lerp, smooth } from './fishAnatomy.mjs';
import { FISH, REF } from './fishSpec.mjs';
import { GLSL_SKIN } from './fishSkin.mjs';

/** 기준 생선의 조각 치수 — 원점(생선 자리) · 껍질 두께 · 껍질 밑 붉은 띠(껍질 쪽 · 속) · 껍질을 벗긴 겉의 붉은빛(짙은 · 옅은). fishSpec에 piece 묶음이 들어오면 그것을 쓴다 */
const REF_PIECE = FISH[REF].piece;
/** 조각 자리의 원점(생선 자리) · 껍질 두께 — 생선이 바뀌면 다시 읽는다 */
export let CX, CY, HIDE;
let FRAG;
onFish(() => { const p = F.piece ?? {}; CX = p.cx ?? RX(REF_PIECE.cx); CY = p.cy ?? RY(REF_PIECE.cx, REF_PIECE.cy); HIDE = p.hide ?? REF_PIECE.hide; FRAG = frag(p.rim ?? REF_PIECE.rim, p.peel ?? REF_PIECE.peel); });
/** 뱃속 깊이 — 살 조각에서는 가장자리를 둥글려 읽는다(곧추선 벽은 그물눈 사이로 톱니가 진다) */
const hollow = (x, y) => { const c = cavZ(x, y), h = at('cH', x); return c > 0 ? c * smooth(0, 0.16, 1 - Math.abs(y - at('cC', x)) / h) : 0; };
/** 살의 두께 — 겉면에서 뼈가 있던 자리까지(갈빗대는 발라 낸 뒤) */
export function thick(x, y) {
  const dy = y - spineY(x), r = spineR(x) * 1.12, c = hollow(x, y);
  return Math.max(0.02, surfZ(x, y) - Math.max(c + 0.15 * smooth(0, 0.4, c), 0.11, Math.sqrt(Math.max(0, r * r - dy * dy))));
}
/** 갈빗대와 막까지 붙은 두께 — 갓 떠낸 필렛 */
export function wall(x, y) { const dy = y - spineY(x), r = spineR(x) * 1.12; return Math.max(thick(x, y), surfZ(x, y) - Math.max(hollow(x, y), 0.11, Math.sqrt(Math.max(0, r * r - dy * dy)))); }

/** 조각의 색 — rim = 껍질 밑 붉은 띠 · peel = 껍질을 벗긴 겉에 비치는 붉은빛(생선마다) */
function frag(rim, peel) { return /* glsl */`
  float gH = 0.; vec4 c; float sk = surfZ(vQ.x, vQ.y) - abs(vQ.z);
  if (vS > 4.5) { float n = fbm(vec3(vQ.xy * 2.4, 2.)); c = vec4(pow(mix(vec3(.80, .70, .68), vec3(.90, .87, .85), n), vec3(2.2)), 1.); gH = n * .02; } // 배 쪽 막
  else if (vS > 3.5) { float cv = cavZ(vQ.x, vQ.y), h3; vec4 f_ = flesh(vQ, h3); c = mix(f_, lining(vQ.xy, 0., gH), smoothstep(.0, .2, cv)); } // 뱃속 벽 — 갈빗대가 비친다
  else if (vS > 1.5) { // 껍질 안쪽 — 은빛 막에 덜 떨어진 살이 얼룩으로 남는다
    float n = fbm(vQ * vec3(1.6, 1.6, 1.)), left = smoothstep(1. - (vS - 2.) * 1.15, 1.12 - (vS - 2.) * 1.15, fbm(vQ * vec3(2.6, 1.9, 1.) + 4.));
    c = vec4(mix(mix(vec3(.55, .58, .60), vec3(.76, .74, .73), n), vec3(.80, .52, .46), left * step(2.001, vS)), 1.); gH = n * .02 + left * .05;
  } else if (vS > .5) c = skinCol(vQ, gH);
  else { c = flesh(vQ, gH);
    // 껍질 밑 붉은 살 — 회의 가장자리에 도는 붉은 띠. 옆줄 가까이는 두껍고 등 · 배 끝으로 얇아진다. 껍질 쪽이 짙고 속으로 옅어진다
    { float dm = abs(vQ.y - prof(vQ.x, 1.).x), rd = mix(.30, .62, exp(-dm * dm * .45)) * (.8 + .4 * fbm(vQ * vec3(1.6, 1.6, 1.))), t = clamp((sk - .08) / rd, 0., 1.), on = step(.075, sk) * smoothstep(1., .35, t), fr = abs(fract(wPhase(vQ, prof(vQ.x, 0.), prof(vQ.x, 1.))) - .5) * 2.;
      vec3 r_ = pow(mix(${v3(rim[0])}, ${v3(rim[1])}, smoothstep(.12, 1., t)), vec3(2.2)); c.rgb = mix(c.rgb, r_, on * mix(.9, .45, smoothstep(.86, 1., fr))); }
    // 껍질을 벗긴 겉 — 살 마디마다 붉은빛이 비치고 막이 희게 가른다
    float o = smoothstep(.17, .10, sk), dy = abs(vQ.y - prof(vQ.x, 1.).x), ph = wPhase(vQ, prof(vQ.x, 0.), prof(vQ.x, 1.)), fr = abs(fract(ph) - .5) * 2.;
    c.rgb = mix(c.rgb, mix(${v3(peel[0])}, ${v3(peel[1])}, clamp(dy * .24 + fbm(vQ * 1.4) * .5, 0., 1.)), o * smoothstep(1., .62, fr) * .8); c.rgb = mix(c.rgb, vec3(.90, .84, .76), o * smoothstep(.72, .98, fr) * .6);
    float mb = o * smoothstep(.50, .62, fbm(vQ * vec3(1.1, 1.5, 1.) + 6.) + .18 * exp(-dy * dy * .8)); c.rgb = mix(c.rgb, vec3(.62, .60, .64), mb * .75); } // 껍질이 떨어진 자리에 남은 은백색 막
`; }
/** 살 조각들이 함께 쓰는 재질 — U = 몸의 유니폼(치수 · 껍질 그림). 셰이더 글은 만들 때의 생선 것이고, 열쇠에 생선을 넣어 다른 생선의 프로그램을 다시 쓰지 않는다 */
export function createFleshMaterial(THREE, bodyU) {
  const m = new THREE.MeshPhysicalMaterial({ roughness: 0.42, clearcoat: 0.4, clearcoatRoughness: 0.28, envMapIntensity: 0.6, side: THREE.DoubleSide });
  const head = `${GLSL_SHAPE}${GLSL_FLESH}${GLSL_SKIN}`, body = FRAG, key = `flesh:${fishKey()}`; m.customProgramCacheKey = () => key;
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, { uProf: bodyU.uProf, uSkin: bodyU.uSkin, uSkinH: bodyU.uSkinH, uBlood: { value: 0.25 } });
    sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aQ; attribute float aS; varying vec3 vQ; varying float vS;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvQ = aQ; vS = aS;');
    sh.fragmentShader = sh.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vQ; varying float vS;\n${head}`).replace('#include <map_fragment>', `${body} diffuseColor.rgb = c.rgb;`)
      .replace('#include <normal_fragment_maps>', '{ vec3 sp = -vViewPosition, sx = dFdx(sp), sy = dFdy(sp), a = cross(sy, normal), b = cross(normal, sx); float det = dot(sx, a) * (gl_FrontFacing ? 1. : -1.); normal = normalize(abs(det) * normal - sign(det) * (dFdx(gH) * a + dFdy(gH) * b)); }')
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance += diffuseColor.rgb * .06;');
  };
  return m;
}

/**
 * 조각 하나. rest(u, v, w) = 쉬는 자리 [x, y, h](w 0 도마 쪽 ~ 1 위) · bend(p, u, v, w) = 지금 휘고 벌어진 자리로 옮긴다([x, y, h]를 바꾼다)
 * lo = 도마 쪽 면의 h=0이 살의 어디인가(껍질을 벗긴 살은 HIDE) · tag(면) = 0 살 · 1 껍질 겉 · 2 ~ 3 껍질 안쪽(소수 = 남은 살 몫)
 * real(y) = 쉬는 자리의 y가 몸의 어느 y인가 — 거울로 비춰 다루는 살(뱃살)은 색 · 두께를 제 자리에서 읽는다
 */
export function createPiece(THREE, mat, { nu = 48, nv = 12, up = -1, rest, lo = 0, tag = () => 0, real = null }) {
  const F = [['top', nu, nv, (a, b) => [a, b, 1]], ['bot', nu, nv, (a, b) => [a, b, 0]], ['near', nu, 3, (a, b) => [a, 0, b]], ['far', nu, 3, (a, b) => [a, 1, b]], ['head', nv, 3, (a, b) => [0, a, b]], ['tail', nv, 3, (a, b) => [1, a, b]]];
  const n = F.reduce((s, f) => s + (f[1] + 1) * (f[2] + 1), 0), R = new Float32Array(n * 3), pos = new Float32Array(n * 3), q = new Float32Array(n * 3), tg = new Float32Array(n), idx = [], uvw = new Float32Array(n * 3);
  { let o = 0; for (const [name, a, b, f] of F) { const w = b + 1; for (let i = 0; i <= a; i++) for (let j = 0; j <= b; j++) { uvw.set(f(i / a, j / b), o * 3); if (i < a && j < b) idx.push(o, o + w, o + 1, o + 1, o + w, o + w + 1); o++; } F[F.findIndex((k) => k[0] === name)].push(o); } }
  const g = new THREE.BufferGeometry(), attr = (k, a, s) => { const t = new THREE.BufferAttribute(a, s); t.setUsage(THREE.DynamicDrawUsage); g.setAttribute(k, t); return t; }, P = attr('position', pos, 3), Q = attr('aQ', q, 3), G = attr('aS', tg, 1); g.setIndex(idx);
  const mesh = new THREE.Mesh(g, mat), group = new THREE.Group(); group.add(mesh); mesh.castShadow = mesh.receiveShadow = true; mesh.frustumCulled = false;
  const o = {
    group, mesh, up, rest, bend: null, solid: true,
    /** 쉬는 자리를 다시 읽는다(자른 면이 바뀌었을 때) */
    shape() {
      let k = 0; for (const [name, , , , end] of F) for (; k < end; k++) {
        const p = o.rest(uvw[k * 3], uvw[k * 3 + 1], uvw[k * 3 + 2]), y = real ? real(p[1]) : p[1], T = thick(p[0], y); R.set(p, k * 3); const s = surfZ(p[0], y), dy = y - spineY(p[0]), rr = spineR(p[0]) * 1.12;
        const depth = o.up < 0 ? p[2] + lo : T - p[2]; q[k * 3] = p[0]; q[k * 3 + 1] = y; q[k * 3 + 2] = Math.max(s - Math.max(depth, lo ? HIDE + 0.01 : 0), Math.min(s, Math.sqrt(Math.max(0, rr * rr - dy * dy)))); tg[k] = tag(name, p[0], p[1]);
      }
      Q.needsUpdate = G.needsUpdate = true; o.place();
    },
    /** 휜 자리로 옮겨 그린다 */
    place() { const p = [0, 0, 0]; for (let k = 0; k < n; k++) { p[0] = R[k * 3]; p[1] = R[k * 3 + 1]; p[2] = R[k * 3 + 2]; if (o.bend) o.bend(p, uvw[k * 3], uvw[k * 3 + 1], uvw[k * 3 + 2]); pos[k * 3] = p[0] - CX; pos[k * 3 + 1] = p[1] - CY; pos[k * 3 + 2] = o.up * p[2]; } P.needsUpdate = true; g.computeVertexNormals(); },
    /** 생선 자리(x, y, h) → 세상. bent = 휨까지 */
    world(x, y, h, out, bent = true) { const p = [x, y, h]; if (bent && o.bend) o.bend(p); return group.localToWorld(out.set(p[0] - CX, p[1] - CY, o.up * p[2])); },
  };
  return o;
}

/** 길이 쪽으로 말아 올리기 — xf에서 dir 쪽(±1)이 반지름 r로 a만큼 휘어 선다 */
export function curl(p, xf, dir, a, r) {
  const d = dir * (p[0] - xf); if (d <= 0 || a < 1e-3) return; const t = Math.min(d / r, a), e = d - r * t, h = p[2], c = Math.cos(t), s = Math.sin(t);
  p[0] = xf + dir * ((r - h) * s + e * c); p[2] = r - (r - h) * c + e * s;
}
