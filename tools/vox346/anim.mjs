// 346 시안 — 자세 묶음(대기 숨쉬기 4 · 걷기 6 / 8 · 달리기 6)
const S = Math.sin, C = Math.cos;

export function idle(i) {
  const br = [0, 0.5, 1, 0.5][i % 4];
  return { breath: br, armL: { swing: 0, abduct: 7 + br * 1.5, elbow: 8 }, armR: { swing: 0, abduct: 7 + br * 1.5, elbow: 8 } };
}

/** 걷기 — n프레임 한 바퀴. 0 = 왼발이 앞으로 가장 나간 순간(디딤) */
export function walk(i, n) {
  const ph = (2 * Math.PI * i) / n;
  const A = 26;
  const sw = S(ph + Math.PI / 2);                   // 왼다리 앞(+1) ~ 뒤(-1)
  // 앞으로 넘어가는 다리(스윙)만 무릎을 굽힌다 — 왼다리는 sw가 줄어드는 반 바퀴가 아니라 늘어나는 반 바퀴
  const kneeL = 6 + 34 * Math.max(0, S(ph + Math.PI)) ** 1.4;
  const kneeR = 6 + 34 * Math.max(0, -S(ph + Math.PI)) ** 1.4;
  const bob = -0.9 * Math.abs(sw) + 0.3;            // 두 다리가 벌어진 순간이 가장 낮다
  return {
    bob, lean: 3,
    legL: { swing: A * sw, knee: kneeL, foot: 0 }, legR: { swing: -A * sw, knee: kneeR, foot: 0 },
    armL: { swing: -22 * sw, abduct: 6, elbow: 14 + 10 * Math.max(0, -sw) }, armR: { swing: 22 * sw, abduct: 6, elbow: 14 + 10 * Math.max(0, sw) },
  };
}

export function run(i, n = 6) {
  const ph = (2 * Math.PI * i) / n;
  const sw = S(ph + Math.PI / 2);
  const kneeL = 14 + 70 * Math.max(0, S(ph + Math.PI)) ** 1.2;
  const kneeR = 14 + 70 * Math.max(0, -S(ph + Math.PI)) ** 1.2;
  return {
    bob: 0.6 - 1.4 * Math.abs(sw) + 0.8, lean: 12,
    legL: { swing: 38 * sw, knee: kneeL, foot: 0 }, legR: { swing: -38 * sw, knee: kneeR, foot: 0 },
    armL: { swing: -40 * sw, abduct: 8, elbow: 80 }, armR: { swing: 40 * sw, abduct: 8, elbow: 80 },
  };
}

export const ANIMS = {
  idle: { n: 4, ms: 260, pose: (i) => idle(i) },
  walk6: { n: 6, ms: 115, pose: (i) => walk(i, 6) },
  walk8: { n: 8, ms: 88, pose: (i) => walk(i, 8) },
  run6: { n: 6, ms: 80, pose: (i) => run(i, 6) },
};
