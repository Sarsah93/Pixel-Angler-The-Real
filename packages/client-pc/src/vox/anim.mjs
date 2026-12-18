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
    case 3: return crank(0);   // 371(2) 감기 — 대 쥔 손 고정 · 반대 손이 핸들(마을 사람은 이 두 장 · 주인공은 감기 넉 장 `crank`)
    default: return crank(2);
  }
}

/**
 * 371 — 던지기(사용자 사진 · 설명 — 오른손이 손잡이와 릴 다리를 쥐고 왼손은 손잡이 끝). 게임 `CAST_POSE_THETA` 차례 = 대 기울기에 맞춰 고른다.
 * 371(2) 자세마다 6장(채찍처럼 끊김 없이 — 사용자 「쫀득하게」) · 그 사람 기준으로 쓴다(armR = 대를 쥔 손 · legL = 왼발 — 굽기가 거울 · 왼손잡이를 처리).
 *  0 ~ 5 오버헤드(왼발 앞 · 정면): 젖힘(대가 거의 수평으로 머리 뒤) · 끌어오기 시작 · 머리 위 · 놓음(오른 주먹이 머리 위 앞) · 뻗음 · 45°에서 멈춤
 *  6 ~ 11 쓰리쿼터(몸 3시 · 체중 오른발 70~80% → 왼발 · 허리 → 어깨 → 팔): 젖힘(대 끝이 뒤 땅 가까이 · 왼손 가슴 앞) · 허리 돌림 · 어깨 ·
 *          머리 위에서 놓음 · 뻗음 · 마무리(왼무릎 굽힘 · 체중 왼발 · 왼손 허리와 가슴 사이 · 대 45° 아래로 안 내림)
 */
export function cast(i) {
  const fs = { fishing: true };
  const oh = (lean, twist, armR, armL, legs = {}) => ({ ...fs, lean, twist, armR, armL,
    legL: { swing: 14, knee: 6, foot: 0, ...legs.L }, legR: { swing: -12, knee: 4, foot: 0, ...legs.R } });
  switch (i) {
    case 0: return oh(-6, -10, { swing: 165, abduct: 22, elbow: 70 }, { swing: 118, abduct: -6, elbow: 72 });
    case 1: return oh(-3, -6, { swing: 160, abduct: 18, elbow: 54 }, { swing: 112, abduct: -6, elbow: 66 });
    case 2: return oh(2, -2, { swing: 150, abduct: 12, elbow: 30 }, { swing: 100, abduct: -4, elbow: 70 });
    case 3: return oh(7, 3, { swing: 132, abduct: 8, elbow: 12 }, { swing: 78, abduct: -4, elbow: 82 });
    case 4: return oh(10, 5, { swing: 112, abduct: 6, elbow: 10 }, { swing: 58, abduct: -3, elbow: 90 }, { R: { foot: 8 } });
    case 5: return oh(12, 6, { swing: 100, abduct: 6, elbow: 10 }, { swing: 44, abduct: -2, elbow: 96 }, { L: { knee: 10 }, R: { swing: -14, foot: 12 } });
    case 6: return { ...fs, legL: { swing: -14, knee: 4, foot: 0 }, legR: { swing: 8, knee: 20, foot: 0 }, bob: -0.6, lean: -4, twist: -75, headYaw: 62,
      armR: { swing: -30, abduct: 48, elbow: 18 }, armL: { swing: 72, abduct: -24, elbow: 96 } };
    case 7: return { ...fs, legL: { swing: -10, knee: 6, foot: 0 }, legR: { swing: 6, knee: 16, foot: 0 }, bob: -0.5, lean: -2, twist: -58, headYaw: 48,
      armR: { swing: 10, abduct: 58, elbow: 24 }, armL: { swing: 78, abduct: -22, elbow: 94 } };
    case 8: return { ...fs, legL: { swing: -4, knee: 8, foot: 0 }, legR: { swing: 2, knee: 12, foot: 0 }, bob: -0.3, lean: 1, twist: -38, headYaw: 32,
      armR: { swing: 70, abduct: 58, elbow: 30 }, armL: { swing: 82, abduct: -18, elbow: 90 } };
    case 9: return { ...fs, legL: { swing: 6, knee: 10, foot: 0 }, legR: { swing: -10, knee: 6, foot: 6 }, lean: 6, twist: -8, headYaw: 6,
      armR: { swing: 140, abduct: 16, elbow: 14 }, armL: { swing: 66, abduct: -8, elbow: 92 } };
    case 10: return { ...fs, legL: { swing: 10, knee: 16, foot: 0 }, legR: { swing: -16, knee: 8, foot: 18 }, lean: 9, twist: 6,
      armR: { swing: 110, abduct: 8, elbow: 10 }, armL: { swing: 46, abduct: -6, elbow: 98 } };
    default: return { ...fs, legL: { swing: 14, knee: 18, foot: 0 }, legR: { swing: -20, knee: 8, foot: 26 }, bob: -0.5, lean: 10, twist: 14,
      armR: { swing: 98, abduct: 6, elbow: 10 }, armL: { swing: 34, abduct: -6, elbow: 100 } };
  }
}

/**
 * 371(2) 감기 넉 장 — 대를 쥔 손(armR)은 허리 앞에 고정하고, 반대 손(armL)이 릴 핸들을 한 바퀴(12 · 3 · 6 · 9시) 돌린다.
 * 사용자 리포트 「로드를 든 오른손이 흔들리는 · 릴링을 하는 것처럼 보임」 — 옛 감기 두 장은 대를 쥔 팔을 흔들었다.
 */
const CRANK = [
  { swing: 46, abduct: -6, elbow: 72 },
  { swing: 54, abduct: -11, elbow: 58 },
  { swing: 46, abduct: -7, elbow: 46 },
  { swing: 38, abduct: -2, elbow: 60 },
];
export function crank(i) {
  return { fishing: true, lean: 5, legL: { swing: 6, knee: 6, foot: 0 }, legR: { swing: -6, knee: 6, foot: 0 },
    armR: { swing: 36, abduct: 8, elbow: 76 }, armL: { ...CRANK[i % 4] }, crankPhase: i % 4 };   // 371(3) 대를 들었으면 감는 팔은 `model.mjs`가 핸들 손잡이에 붙인다(위 표는 대 없을 때)
}

/**
 * 405 — 밑밥 주걱 던지기 세 장(그 사람 기준 — armR = 대를 쥔 손 · armL = 빈 손). 대 쥔 손은 감기 자세 그대로.
 *  0 뜨기(허리를 숙이고 빈 손이 발치 밑밥통으로) · 1 휘두르기(팔이 아래에서 앞으로) · 2 놓기(팔이 앞 위로 뻗고 몸이 펴짐)
 */
export function chum(i) {
  const base = { fishing: true, legL: { swing: 8, knee: 10, foot: 0 }, legR: { swing: -8, knee: 10, foot: 0 }, armR: { swing: 36, abduct: 8, elbow: 76 } };
  switch (i % 3) {
    case 0: return { ...base, lean: 20, bob: -0.8, legL: { swing: 10, knee: 22, foot: 0 }, legR: { swing: -6, knee: 22, foot: 0 }, armL: { swing: -18, abduct: 14, elbow: 18 } };
    case 1: return { ...base, lean: 8, twist: 6, armL: { swing: 55, abduct: 8, elbow: 26 } };
    default: return { ...base, lean: -2, twist: -6, armL: { swing: 112, abduct: 6, elbow: 8 } };
  }
}

/**
 * 408(2) — 통발 줄 걷기 두 장(손 번갈아). 무릎을 굽혀 앉듯 숙이고, 한 손은 물 쪽으로 뻗어 줄을 잡고 다른 손은 허리로 끌어당긴다.
 *  0 = 오른손 뻗음 · 왼손 당김 / 1 = 그 반대(그 사람 기준 — 대를 쥔 손 바꿈은 `model.mjs`가 한다)
 */
export function haul(i) {
  const reach = { swing: 64, abduct: 6, elbow: 12 }, pull = { swing: 2, abduct: 12, elbow: 96 };
  const a = i % 2 === 0;
  return { fishing: true, lean: 28, bob: -1.1, twist: a ? 7 : -7,
    legL: { swing: 16, knee: 28, foot: 0 }, legR: { swing: -6, knee: 28, foot: 0 },
    armR: a ? reach : pull, armL: a ? pull : reach };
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
  cast: { n: 12, ms: 0, pose: (i) => cast(i) },   // 371 던지기 자세 · 371(2) 오버헤드 6 · 쓰리쿼터 6
  crank: { n: 4, ms: 100, pose: (i) => crank(i) },   // 371(2) 감기 넉 장(반대 손이 핸들을 돈다)
  chum: { n: 3, ms: 0, pose: (i) => chum(i) },   // 405 밑밥 주걱 던지기 세 장
  haul: { n: 2, ms: 0, pose: (i) => haul(i) },   // 408(2) 통발 줄 손 번갈아 걷기 두 장
};
