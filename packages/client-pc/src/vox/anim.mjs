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

/** 351 — 앉기: 허벅지가 앞으로 수평 · 무릎 직각 · 골반이 의자 높이로 내려온다(게임 `CHAR_SEAT_Y`) */
export function sit() {
  return { bob: -5.2, lean: -2, legL: { swing: 88, knee: 92, foot: 0 }, legR: { swing: 88, knee: 92, foot: 0 },
    armL: { swing: 22, abduct: 9, elbow: 52 }, armR: { swing: 22, abduct: 9, elbow: 52 } };
}

/** 351 — 낚시 다섯(게임 `CHAR_FISH` 차례): 0 쥐기 · 1 젖힘(힘 모으기) · 2 놓기(던짐) · 3 · 4 감기 */
export function fish(i) {
  const stand = { fishing: true, legL: { swing: 6, knee: 6, foot: 0 }, legR: { swing: -6, knee: 6, foot: 0 } };   // 360 fishing = 낚시 자세(든 낚싯대를 세우지 않는다)
  switch (i) {
    case 0: return { ...stand, lean: 4, armL: { swing: 38, abduct: 4, elbow: 58 }, armR: { swing: 30, abduct: 6, elbow: 70 } };
    case 1: return { ...stand, lean: -6, twist: -14, armL: { swing: -10, abduct: 8, elbow: 40 }, armR: { swing: 150, abduct: 12, elbow: 40 } };
    case 2: return { ...stand, lean: 10, twist: 8, armL: { swing: 70, abduct: 4, elbow: 20 }, armR: { swing: 95, abduct: 6, elbow: 14 } };
    case 3: return { ...stand, lean: 5, armL: { swing: 40, abduct: 4, elbow: 60 }, armR: { swing: 34, abduct: 14, elbow: 88 } };
    default: return { ...stand, lean: 5, armL: { swing: 40, abduct: 4, elbow: 60 }, armR: { swing: 48, abduct: 8, elbow: 62 } };
  }
}

/**
 * 371 — 던지기 여덟(사용자 사진 · 설명 — 오른손이 손잡이와 릴 다리를 쥐고 왼손은 손잡이 끝). 게임 `CAST_POSE_THETA` 차례 = 대 기울기에 맞춰 고른다.
 *  0 ~ 3 오버헤드(왼발 앞 · 정면): 0 젖힘(대가 거의 수평으로 머리 위 뒤) · 1 머리 위로 끌어옴 · 2 놓음(오른 주먹이 머리 위 앞) · 3 45°에서 멈춤
 *  4 ~ 7 쓰리쿼터(몸 3시 · 체중 오른발 70~80% → 왼발 · 허리 → 어깨 → 팔): 4 젖힘(대 끝이 뒤 땅 가까이 · 왼손 가슴 앞)
 *        5 허리가 돌며 끌어옴 · 6 머리 위에서 놓음 · 7 마무리(왼무릎 굽힘 · 왼손 허리와 가슴 사이 · 대 45°)
 * 오른팔(armR) = 낚싯대를 쥔 손(낚시 자세 `fishing` — 굽기가 두 팔을 바꾼다)
 */
export function cast(i) {
  const fs = { fishing: true };
  const ohLegs = { legL: { swing: 14, knee: 6, foot: 0 }, legR: { swing: -12, knee: 4, foot: 0 } };
  switch (i) {
    case 0: return { ...fs, ...ohLegs, lean: -6, twist: -10, headYaw: 6, armR: { swing: 165, abduct: 22, elbow: 70 }, armL: { swing: 118, abduct: -6, elbow: 72 } };
    case 1: return { ...fs, ...ohLegs, lean: 0, twist: -4, armR: { swing: 158, abduct: 14, elbow: 38 }, armL: { swing: 112, abduct: -4, elbow: 62 } };
    case 2: return { ...fs, ...ohLegs, lean: 8, twist: 4, armR: { swing: 132, abduct: 8, elbow: 12 }, armL: { swing: 78, abduct: -4, elbow: 80 } };
    case 3: return { ...fs, legL: { swing: 16, knee: 10, foot: 0 }, legR: { swing: -14, knee: 6, foot: 12 }, lean: 12, twist: 6, armR: { swing: 100, abduct: 6, elbow: 10 }, armL: { swing: 48, abduct: -2, elbow: 92 } };
    case 4: return { ...fs, legL: { swing: -16, knee: 4, foot: 0 }, legR: { swing: 10, knee: 20, foot: 0 }, bob: -0.6, lean: -4, twist: -70, headYaw: 62, armR: { swing: -30, abduct: 48, elbow: 18 }, armL: { swing: 72, abduct: -24, elbow: 96 } };
    case 5: return { ...fs, legL: { swing: -8, knee: 8, foot: 0 }, legR: { swing: 6, knee: 14, foot: 0 }, bob: -0.4, lean: 0, twist: -40, headYaw: 34, armR: { swing: 70, abduct: 60, elbow: 30 }, armL: { swing: 80, abduct: -18, elbow: 90 } };
    case 6: return { ...fs, legL: { swing: 6, knee: 10, foot: 0 }, legR: { swing: -10, knee: 8, foot: 8 }, lean: 6, twist: -4, headYaw: 4, armR: { swing: 140, abduct: 14, elbow: 14 }, armL: { swing: 62, abduct: -8, elbow: 92 } };
    default: return { ...fs, legL: { swing: 14, knee: 18, foot: 0 }, legR: { swing: -20, knee: 8, foot: 26 }, bob: -0.5, lean: 10, twist: 14, armR: { swing: 98, abduct: 6, elbow: 10 }, armL: { swing: 34, abduct: -6, elbow: 100 } };
  }
}

export const ANIMS = {
  idle: { n: 4, ms: 260, pose: (i) => idle(i) },
  walk6: { n: 6, ms: 115, pose: (i) => walk(i, 6) },
  walk8: { n: 8, ms: 88, pose: (i) => walk(i, 8) },
  run6: { n: 6, ms: 80, pose: (i) => run(i, 6) },
  // 351 — 부드럽게(사용자 결정 12장): 같은 걸음을 두 배로 잘게 — 한 바퀴 시간은 그대로
  walk12: { n: 12, ms: 58, pose: (i) => walk(i, 12) },
  run12: { n: 12, ms: 40, pose: (i) => run(i, 12) },
  sit: { n: 1, ms: 0, pose: () => sit() },
  fish: { n: 5, ms: 0, pose: (i) => fish(i) },
  cast: { n: 8, ms: 0, pose: (i) => cast(i) },   // 371 던지기 자세(오버헤드 4 · 쓰리쿼터 4)
};
