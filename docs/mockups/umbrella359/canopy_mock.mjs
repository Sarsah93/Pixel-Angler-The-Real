// 해석적 우산 갓 래스터 — 매끈한 수학 곡면을 픽셀 중심에서 직접 쏘아(복셀 없이) 깨끗한 한 장으로 그린다
//  D = 지름(px) · pitch = 그리는 각도(위에서 내려다보는 각) · H = 돔 높이(지름의 1/3) · 살 8 · 살 끝 뾰족 · 사이 오목
export function drawCanopy({ D, pitchDeg, ramp4, clear = false, ribOff = 0 }) {
  const R = D / 2, Hd = D / 3, p = (pitchDeg * Math.PI) / 180, cp = Math.cos(p), sp = Math.sin(p);
  const NOTCH = 0.10, LIFT = 0.07 * R;
  const ribA = (th) => { let a = ((th - ribOff) % (Math.PI / 4) + Math.PI / 4) % (Math.PI / 4); return Math.min(a, Math.PI / 4 - a); };   // 가장 가까운 살까지 각
  const rimRf = (phi) => R * (1 - NOTCH * Math.sin(phi * 4));     // phi 0 → R(살 끝) · π/8 → (1−NOTCH)R(사이 오목)
  const surf = (x, y) => { const r = Math.hypot(x, y), phi = ribA(Math.atan2(y, x)); const rho = r / rimRf(phi); return { rho, z: Hd * (1 - rho * rho) + LIFT * Math.sin(phi * 4) * rho * rho * rho }; };
  const proj = (x, y, z) => [x, y * sp - z * cp];   // 화면(x, 아래로 y) — 갓 가장자리 가운데가 원점 · y는 보는 사람 쪽
  // 화면 칸 범위
  const W = Math.ceil(D) + 6, top = Math.floor(proj(0, -R, Hd)[1] - R * sp - 4), bot = Math.ceil(R * sp + 4);
  const Ht = bot - top, ox = Math.floor(W / 2);
  const tone = new Int8Array(W * Ht).fill(-1);   // -1 비었음 · 0 테 · 1 그늘 · 2 기본 · 3 밝음 · 4 안쪽(밑면)
  const dep = new Float32Array(W * Ht).fill(1e9);
  const L = (() => { const v = [-0.55, 0.35, 0.76]; const n = Math.hypot(...v); return v.map((a) => a / n); })();
  const nrmAt = (x, y) => { const e = 0.05; const zx = (surf(x + e, y).z - surf(x - e, y).z) / (2 * e), zy = (surf(x, y + e).z - surf(x, y - e).z) / (2 * e); const n = [-zx, -zy, 1], l = Math.hypot(...n); return n.map((a) => a / l); };
  const SS = 4;
  for (let py = 0; py < Ht; py++) for (let px = 0; px < W; px++) {
    let cover = 0, sumL = 0, under = 0, dmin = 1e9;
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const X = px - ox + (sx + 0.5) / SS, Y = py + top + (sy + 0.5) / SS;
      // 시선: 점 P0 = (X, Y·sp, −Y·cp) 에서 (0, −cp, −sp) 방향 — 카메라 쪽에서 출발
      let prev = null;
      for (let t = -2 * D; t < 2 * D; t += 0.15) {
        const x = X, y = Y * sp - t * cp, z = -Y * cp - t * sp;
        const s = surf(x, y);
        if (s.rho > 1) { prev = null; continue; }
        const f = z - s.z;
        if (prev !== null && Math.sign(f) !== Math.sign(prev)) {
          cover++; dmin = Math.min(dmin, t);
          if (prev > 0) {   // 위에서 닿음 = 겉면 — 살 사이 판(가운데 각)의 법선으로 판마다 평평하게
            const th = Math.atan2(y, x), k = Math.floor((th - ribOff) / (Math.PI / 4)), thc = ribOff + (k + 0.5) * (Math.PI / 4), r = Math.hypot(x, y);
            const n = nrmAt(r * Math.cos(thc), r * Math.sin(thc));
            sumL += Math.max(0, n[0] * L[0] + n[1] * L[1] + n[2] * L[2]);
          } else under++;
          break;
        }
        prev = f;
      }
    }
    if (cover * 2 < SS * SS) continue;   // 절반 넘게 덮인 칸만(매끈한 윤곽)
    const i = py * W + px; dep[i] = dmin;
    if (under * 2 > cover) { tone[i] = 4; continue; }
    const l = sumL / (cover - under);
    tone[i] = l > 0.86 ? 3 : l > 0.62 ? 2 : 1;
  }
  // 살 8 — 꼭지에서 살 끝까지 곡선을 촘촘히 찍어(보이는 겉면만) 한 칸 짙게
  const rib = new Uint8Array(W * Ht);
  for (let k = 0; k < 8; k++) {
    const th = ribOff + k * Math.PI / 4;
    for (let r = 0.6; r <= R; r += 0.05) {
      const x = r * Math.cos(th), y = r * Math.sin(th), z = surf(x, y).z + 0.01;
      const [sx, sy] = proj(x, y, z); const px = Math.floor(sx + ox), py = Math.floor(sy - top);
      if (px < 0 || py < 0 || px >= W || py >= Ht) continue;
      const i = py * W + px; if (tone[i] < 0 || tone[i] === 4) continue;
      const t = -(y * cp + z * sp);   // 이 점의 깊이(시선 매개)
      if (t <= dep[i] + 0.6) rib[i] = 1;
    }
  }
  // 그리기: 색 · 테(바깥 1칸) · 살 · 꼭지
  const out = new Uint8ClampedArray(W * Ht * 4);
  const put = (i, c, a = 255) => { out[i * 4] = (c >> 16) & 255; out[i * 4 + 1] = (c >> 8) & 255; out[i * 4 + 2] = c & 255; out[i * 4 + 3] = a; };
  const [cO, cS, cB, cL] = ramp4;
  const filled = (x, y) => x >= 0 && y >= 0 && x < W && y < Ht && tone[y * W + x] >= 0;
  for (let y = 0; y < Ht; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x, t = tone[i]; if (t < 0) continue;
    const edge = !filled(x - 1, y) || !filled(x + 1, y) || !filled(x, y - 1) || !filled(x, y + 1);
    if (edge) { put(i, cO); continue; }
    if (t === 4) { put(i, cO, clear ? 150 : 255); continue; }
    if (rib[i]) { put(i, t === 3 ? cB : t === 2 ? cS : cO, clear ? 230 : 255); continue; }
    const c = t === 3 ? cL : t === 2 ? cB : cS;
    put(i, c, clear ? 110 : 255);
  }
  // 꼭지(물미) — 꼭대기 위로 1 ~ 2칸
  const [ax, ay] = proj(0, 0, Hd); const apx = Math.round(ax + ox - 0.5), apy = Math.round(ay - top);
  for (let d = 1; d <= 2; d++) { const yy = apy - d; if (yy >= 0) put(yy * W + apx, cO); }
  return { w: W, h: Ht, data: out, ox, oy: -top };   // (ox, oy) = 갓 가장자리 가운데(대가 꽂히는 자리)가 놓일 칸 안 점
}
