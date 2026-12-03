// 352 — 카메라 떨림 시뮬(60fps 고정 · 일정 속도) — 옛 따라가기와 새 따라가기를 견준다. 실행: node tools/cam_jitter_sim.mjs
// 60fps 고정 · 플레이어 일정 속도 — 옛(Phaser 따라가기 lerp 0.14 + 내림) vs 새(정수 칸 + 반올림한 지연)
for (const v of [2.33, 3.27, -2.33]) {   // 걷기 140px/s · 달리기 196px/s · 반대 방향
  const run = (mode) => {
    let px = 1000.3, sx = px - 640, cf = px; const scr = [], bgStep = [];
    let prevSx = null;
    for (let f = 0; f < 240; f++) {
      px += v;
      let s;
      if (mode === 'old') { sx = sx + (px - 640 - sx) * 0.14; sx = Math.floor(sx); s = sx; scr.push(Math.round(px - s)); }
      else { const pi = Math.round(px); cf += (px - cf) * 0.14; const ax = pi - Math.round(px - cf); s = Math.floor(ax - 640); scr.push(pi - s); }
      if (prevSx !== null) bgStep.push(s - prevSx); prevSx = s;
    }
    const t = scr.slice(120), st = bgStep.slice(120);
    let rev = 0; for (let i = 2; i < t.length; i++) { const a = t[i - 1] - t[i - 2], b = t[i] - t[i - 1]; if (a * b < 0) rev++; }
    return `화면x ${Math.min(...t)}~${Math.max(...t)} 되돌림 ${rev} 배경 한 장 이동 {${[...new Set(st)].join(',')}}`;
  };
  console.log(`속도 ${v}px/장 | 옛: ${run('old')} | 새: ${run('new')}`);
}
