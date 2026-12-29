/**
 * @file tuning.ts
 * @description 전 시스템 튜닝값 단일 소스 (core). feel=눈/dev패널, balance=시뮬.
 *
 * 규칙: 매직넘버를 코드에 흩지 말고 여기서만 관리. core 시뮬·client 렌더 공유.
 * TUNING은 dev 튜닝 패널(F8)이 실시간 수정할 수 있게 **가변 객체**(as const 아님).
 * 슬라이더 대상 스칼라는 TUNING_META에 등록. 확정값은 스펙에 스냅샷으로 기록.
 *
 * 분류: feel(눈 — dev 패널 라이브 조정) vs balance(수치 시뮬로 분포 확정).
 * ⚠ fight/rod/yield 테이블은 선언만 이전된 상태 — 기존 시뮬(FightPhysics2D/
 * ButcheryProcess 등)의 소비 전환은 차기 단계에서 점진 진행.
 */

import type { DishVariantEffectTuning } from '../types/Cooking.js';

// ────────────────────────────────────────────────────────────
// 타입
// ────────────────────────────────────────────────────────────
/** 단속 위반 종류 — 실제 법의 벌칙 등급(`TUNING.law.fines`) */
export type ViolationKind = 'ordinance' | 'sizeSeason' | 'unlicensed' | 'restricted';
/** 벌금 규칙 한 줄 — 벌금 = min(capWon, max(baseWon, 가진 돈 × ratio)) */
export interface FineRule {
  /** 기본 금액(원) — 가진 돈이 적어도 이만큼은 문다 */
  baseWon: number;
  /** 가진 돈에 곱하는 비율(0~1) — 0이면 정액 */
  ratio: number;
  /** 한도(원) — 아무리 많이 가져도 이보다 많이 물지 않는다 */
  capWon: number;
}

/** 밑밥 종류별 물리 특성 (침강/확산/조류 친화) */
export interface ChumTypeSpec {
  /** 침강 속도 (m/s) */
  sinkRate: number;
  /** 확산 성장 계수 (m/s — spreadM = 0.3 + spreadGrow·age) */
  spreadGrow: number;
  /** 조류 타는 정도 0~1 */
  driftAffinity: number;
}
/** 밑밥 종류 — powder(크릴/미세 파우더) / grain(압맥·보리) / ball(무거운 경단) */
export type ChumTypeKey = 'powder' | 'grain' | 'ball';

/**
 * 어종 체형 키 — 도메인 설명은 `FishSpawningOracle.FishBodyForm`(같은 유니온을 alias).
 * 여기(leaf 모듈)에 두는 이유: 오라클이 TUNING을 소비하므로 반대 방향 import는 순환이 된다.
 */
export type BodyFormKey =
  | 'deepBody' | 'fusiform' | 'elongated' | 'flat' | 'globular' | 'cephalopod' | 'roundish';

/** 체형별 파이트 물리 배수 (133차) — 같은 체중이라도 힘·압력이 다르다 */
export interface BodyFormFight {
  /** 순간 가속(burst) 배수 — 직선 추력. 장어·리본형은 단면이 작아 낮다 */
  burst: number;
  /** 정적 하중 배수 — 물살을 받는 면적. 납작한 광어가 옆으로 누우면 판자처럼 버틴다 */
  staticMult: number;
  /** 거리 저항 배수 — 줄을 끌고 나가는 힘(파이트 거리 물리) */
  resist: number;
  /** 요동(thrash) 주파수 Hz — 몸을 비트는 어종은 텐션이 주기적으로 출렁인다 */
  thrashHz: number;
  /** 요동 진폭 (요구 장력 대비 비율) */
  thrashAmp: number;
  /** 입 연약도 배수 — 몸을 비틀면 바늘구멍이 넓어진다 */
  hookOff: number;
}

/** 침강 형상 바디 타입 — 드래그/종단속도 프로파일 (루어 kind·봉돌에서 매핑) */
export type SinkBodyType = 'metalJig' | 'minnow' | 'egi' | 'softPlastic' | 'sinker';

export interface TuningConfig {
  // ── 회수·랜딩 접근 연출 (feel — FP_CAST_RETRIEVE_SPEC) ──
  retrieve: {
    /** 도달 세로위치(화면높이 비) — 70% 지점 */
    anchorYRatio: number;
    /** 착수 최소 크기 대비 최대 배율 (70% 도달 시) */
    growFactor: number;
    /** 착수 시 최소 스케일 (구 BASE_RIG_SCALE) */
    castScaleMin: number;
    /** 접근 트윈 힌트(실제는 distM 구동) */
    durationHintMs: number;
    /** 원줄 굵기 (px — 스케일과 무관하게 고정) */
    mainLineWidth: number;
    /** 원줄 투명도 = 채비α × 이 계수 (0.5 = 물고기보다 2배 투명) */
    mainLineAlphaFactor: number;
    /** 물고기 그림자 α — 원거리/70% 도달 */
    shadowAlphaFar: number;
    shadowAlphaNear: number;
    /** 착수 침강 카메오 지속(ms) — 무입력·무조류일 때만, 릴링 시 취소 */
    sinkCameoMs: number;
    /** 카메오 중 살짝 하강하는 픽셀량 */
    sinkCameoDescentPx: number;
    /** (선택) 전방 조류 성분의 크기 가산 계수 — 0 = distM 감소로만 반영 */
    forwardCurrentScaleK: number;
  };
  // ── 해저 지형 관통 방지 (balance — FP_FLOAT_RIG_DEPTH_SPEC §2) ──
  seabed: {
    /** 채비-바닥 최소 여유 (m) — 채비는 항상 바닥 위 이 간격을 유지 */
    rigClearanceM: number;
    /** 여밭 융기 시 채비가 바닥을 타고 오르는 속도 (m/s) */
    followRiseMps: number;
  };
  // ── 조류 존 (balance) ──
  zone: {
    /** 조경지대 침강 가속(sinkMult) 상한 — 급수직강하 인상 완화 */
    sinkMultCap: number;
  };
  // ── 구멍찌 입질 잠김 (feel) ──
  float: {
    /** 입질 단계별 찌 잠김 목표 (m) — core 기본 진폭을 데이터로 재매핑 */
    biteDipS1M: number;
    biteDipS2M: number;
    biteDipS3M: number;
    /** 잠김 px → α 페이드 구간 (잠길수록 연속으로 옅어짐) */
    biteFadeSpanPx: number;
  };
  // ── 수중찌 (feel) ──
  subfloat: {
    /** 드리프트 중 수중찌 잠김 깊이 (m — 추후 호수 연동) */
    buoyancyDepthM: number;
    /** 수중찌/구멍찌 재등장 시작 approach (등장 앵커 [appearFrom→0, 0.95→0.10, 1→1]) */
    appearFrom: number;
  };
  // ── 밑밥 확산 rev2 (feel + balance — CHUM_DIFFUSION_SPEC) ──
  chum: {
    /** parcel 총 수명 (ms) — 초과 시 완전 제거 */
    lifetimeMs: number;
    /** 농도 페이드 시작 α + 곡률 (α = alphaStart·(1−t01^pow) — 연속) */
    alphaStart: number;
    alphaCurvePow: number;
    /** 침강 하한 (m/s) — 조류 감쇠 후에도 이 밑으로는 안 느려짐 */
    minSinkMps: number;
    /** 조류 침강 감쇠 계수 — sink = typeSink·(1−damp·cur01) */
    currentSinkDamp: number;
    /** 조류 세기 정규화 기준 (m/s → cur01 = speed/ref 클램프) */
    currentRefMps: number;
    /** 타원 초기 반경/확산 속도 (m) — 장축(속도방향)/단축(수직) */
    rMajor0: number;
    rMinor0: number;
    spreadMajorMps: number;
    spreadMinorMps: number;
    /** 단축 상한 (m) — 무한 원 방지 */
    rMinorMaxM: number;
    /** 속도 기반 장축 신장 계수 */
    elongK: number;
    /** 수직에서 최대 눕힘 각 (도) — 완전 수평 과회전 방지 */
    tiltMaxDeg: number;
    /** 지형 접촉 코팅 지속 (ms) + 바닥 여유 (m) */
    coatMs: number;
    coatClearanceM: number;
    /** 바닥 코팅 중 바닥층 미끼 동조 가산 */
    bottomSyncBonus: number;
  };
  /** 정면뷰 표면 착수 확산 (침강 구름 대신 스며듦) */
  frontSplash: {
    /** 표면 확산 페이드 (ms) */
    seepFadeMs: number;
    /** 조류 쪽으로 기우는 정도 */
    leanK: number;
  };
  // ── 밑밥 투척 (feel + balance) ──
  chumThrow: {
    /** 투척점 수(중앙1+좌우) — 홀수 권장 */
    pointCount: number;
    /** 예측 드리프트 고스트 표시 */
    predictGhost: boolean;
    /** 밑밥 구름 초기 반경(px) */
    cloudBaseR: number;
  };
  // ── 밑밥 동조 (balance) ──
  chumSync: {
    /** 수심 일치 가우시안 시그마(m) */
    depthSigmaM: number;
    /** 수평 근접 가우시안 시그마(m) */
    horizSigmaM: number;
    /** 조류 원근(D) 성분 비중 */
    currentDWeight: number;
    /** 동조율→입질 배율 스케일 */
    syncToBiteMul: number;
  };
  chumTypes: Record<ChumTypeKey, ChumTypeSpec>;
  // ── 파이트 2D (balance) ──
  fight: {
    sideLoadCoef: number; steerRate: number; maxLeanRad: number;
    turnRate: number; swimSpeed: number;
    baseFatigue: number; dragFatigue: number; lateralFatigue: number;
    lowStaminaRoll: number; burstProbPerSec: number;
    /** 피로 페이즈 임계 (잔여 스태미나 비율) */
    phaseRun: number; phaseLull: number; phaseSurge: number;
    /** 슬랙 시 회복 */
    recoverRatePerSec: number;
  };
  // ── 파이팅 텐션 물리 (116차 — 요구 장력 kgf ÷ 라인 인장강도 = 게이지 %) (balance) ──
  /**
   * 133차 — **체장-체중 관계(LWR) 비만도**. 표준 무게 W = a·L^b에 곱해지는 계수로,
   * "같은 길이라도 계절·산란 상태·개체에 따라 무게가 다르다"(사용자 지적)를 담당한다.
   */
  lwr: {
    /** 저수온기(비만도 최고) 월 */
    winterMonths: number[];
    /** 저수온기 가산 (영양 상태) */
    winterGain: number;
    /** 산란기(금어기 = 산란 보호기로 간주) 가산 — 알·정소 */
    roeGain: number;
    /** 산란 직후 한 달 감산 — 홀쭉해진다 */
    postSpawnLoss: number;
    /** 개체 편차 표준편차 (정규분포) */
    varianceSd: number;
    /** 비만도 하한·상한 */
    minFactor: number; maxFactor: number;
  };
  fightPhys: {
    /** 물속 정적 하중 = 체중 × 이 값 (부력 차감 — 25cm 감성돔 300g → ≈100g) */
    staticFrac: number;
    /** 어종군별 순간 가속 배수 (체중 대비 — 돔류 여 박기 3~5배 실측 문헌) */
    burst: Record<'seabream' | 'amberjack' | 'tuna' | 'billfish' | 'mackerel' | 'rockfish' | 'flatfish' | 'seabass' | 'cephalopod' | 'other', number>;
    /**
     * 324 — **체급 보정 기준 체장(cm)**. 순간 가속 배수(`burst`)는 그 군의 평균 개체에 맞춘 값이다(참치류 5.0 = 110cm · 25kg).
     * 근력은 단면적(L²), 체중은 부피(L³)에 비례하므로 큰 개체일수록 체중 대비 순간 힘은 준다 —
     * 기준보다 큰 개체의 배수 = `burst × (기준 / 체장)^burstSizeExp`. 기준 이하 개체와 여기 없는 군은 그대로다.
     * (방어류 120cm — 평균 95cm 개체는 그대로이고, 1.2m를 넘는 대부시리 · 대잿방어만 준다)
     */
    burstRefCm: Partial<Record<'seabream' | 'amberjack' | 'tuna' | 'billfish' | 'mackerel' | 'rockfish' | 'flatfish' | 'seabass' | 'cephalopod' | 'other', number>>;
    /** 324 — 체급 보정 지수(1 = 근력 ∝ L² · 체중 ∝ L³ 그대로 · 1.5 = 큰 개체가 그보다 더 무디다 — 실제 채비 급에 맞춘 값) */
    burstSizeExp: number;
    /**
     * 324 — 탈출 확률의 체급 보정 기준(스태미나 풀). 큰 고기는 지치는 데 오래 걸려 싸움이 길다 — 초당 탈출 확률을 그대로 두면
     * 「큰 고기 = 탈출 폭증」이 된다(180cm 참다랑어 루어 채비 랜딩 4% — 대응을 다 맞춰도). 지치는 시간은 √풀에 비례하므로
     * 풀이 이 값보다 큰 고기의 초당 탈출 확률 = 기본 × √(기준 ÷ 풀). 이 값 이하(부시리 · 잿방어 95cm급까지)는 그대로다.
     */
    escapeRefStamina: number;
    /** 324차 — 대응만으로 채울 수 있는 제압도 상한의 기준 스태미나 풀. 이보다 큰 고기는 상한이 √(기준 ÷ 풀)로 낮아져 나머지를 「지치게 해서」 채워야 한다 */
    subdueRefStamina: number;
    /** 324 — 안전대 하한의 드랙 보정: 릴 드랙이 허락하는 장력(드랙 ÷ 줄 세기)의 이 비율을 넘으면 안전대로 본다 */
    safeDragFrac: number;
    /**
     * 324차 — 되살아남: 큰 고기는 제압된 뒤 끌려오다 다시 힘을 써 여로 박거나 옆으로 짼다(사용자 「실제로도 그럼」).
     * 스태미나 풀이 `minStamina`를 넘는 체급만 — 그 아래 고기(참다랑어 25kg급 · 방어 · 돔)는 되살아나지 않는다.
     */
    secondWind: {
      /** 되살아나는 체급의 하한(스태미나 풀) */
      minStamina: number;
      /** 풀이 이만큼 늘 때마다 횟수가 하나씩 는다 · 횟수 상한 */
      perStamina: number; maxCount: number;
      /** 회차별 일어날 확률(첫 번째 · 두 번째 · 세 번째) */
      chance: [number, number, number];
      /** 되살아나는 자리 — 제압된 거리의 이 비율까지 끌려왔을 때(하한 ~ 상한에서 뽑는다) */
      atFracMin: number; atFracMax: number;
      /** 발앞 이 거리(m) 안에서는 되살아나지 않는다 */
      minDistM: number;
      /** 되찾는 스태미나(풀 대비) · 덜어 내는 대응 몫 — 회차마다 `decay`배로 약해진다 */
      recoverFrac: number; bonusDrop: number; decay: number;
      /** 예고 시간(초 — 초릿대가 다시 처박히는 낌새) · 되살아나며 바로 일으키는 패턴의 길이(초) */
      warnSec: number; patternSecMin: number; patternSecMax: number;
    };
    /** 패턴별 힘 배수 — none(유영) / dive / lateral / jump(줄이 느슨) */
    pullIdle: number; pullDive: number; pullLateral: number; pullJump: number;
    /** 패턴에 **맞게 대응**하면 요구 장력 감쇠 (로드·드랙이 흡수) / 틀리면 증폭 */
    goodResponseMult: number; badResponseMult: number;
    /** 374(2) 옆 달림에 맞받아 눕힐 때(사이드 프레셔) 몸부림 몫 배율 — 머리를 돌리는 값 */
    counterSteerMult: number;
    /** 374(2) 대를 곧게 겨눠 완충이 0일 때 몸부림 몫이 더 커지는 몫(1 + 이 값 × (1 − 완충)) */
    straightShockMult: number;
    /** 릴링 부하 (배수 + 상수 kg) · 버티기(↑) 강성 배수 · 슬랙(무입력) 배수 */
    reelLoadMult: number; reelLoadKg: number; holdStiffMult: number; slackMult: number;
    /** 무입력(버티기) 시 드랙이 미끄러지는 상한 (라인 강도 대비 비율) */
    dragCapFrac: number;
    /**
     * 133차 — **릴링 중 드랙 상한**. 구 모델은 릴을 감는 동안 상한이 아예 없어,
     * 스풀이 역회전하며 미끄러지는 실제 드랙과 달랐다(= 표준 채비 + 표준 어종이 전멸).
     * 100%를 살짝 밑도는 값 — 감는 것만으로는 안 터지고, 한계 텐션에서 **강행**해야 터진다.
     */
    reelDragCapFrac: number;
    /**
     * 133차 — **충격 하중 파단 임계**(라인 강도 대비 배수). 요구 장력이 이 배수를 넘으면
     * 드랙이 풀리는 속도로도 못 따라가 그대로 터진다 — "라이트 채비로 대물"(116차 4.1)과
     * "패턴 오대응 = 파단"이 여기서 성립한다.
     */
    shockBreakFrac: number;
    /** 324차 — 릴 드랙이 줄 쪽 드랙 상한보다 약할 때 충격 임계가 (줄 쪽 상한 ÷ 릴 드랙)^이 값 배로 는다(0 = 옛 규칙) */
    shockDragRelief: number;
    /**
     * 133차 — **체급 보정 안전대 하한**. 안전대(30~80)는 절대값이라, 3kg 원줄에 최대 2%를
     * 거는 24g 복섬은 영영 "느슨함"으로 판정돼 탈출 배수가 2배였다. 그 체급이 걸 수 있는
     * 최대 장력의 이 비율을 하한으로 삼아, **못 거는 장력을 못 걸었다고 벌하지 않는다.**
     */
    safeFloorFrac: number;
    /** 게이지 추종 속도 (1/s — 상승/하강) */
    tensionRiseRate: number; tensionFallRate: number;
    /** 이 게이지 아래가 이 시간(초) 이상 지속되면 바늘 빠짐 */
    slackHookOffBelow: number; slackHookOffSec: number;
    /** 줄 주기(R)로 의도적으로 내주는 동안 슬랙 타이머 누적 배수 (1 미만 = 유예) */
    slackOpenGraceMult: number;
    /** 랜딩 후 끌어오기(dragIn) 시간 배율 — 연출을 따라올 수 있게 느리게 (피드백 1) */
    dragInTimeScale: number;
    // ── 132차 제압도(subdue) — 랜딩(거리)과 분리된 "굴복" 축 ──
    /** 안전대 릴링 시 제압도 상승 (초당) */
    subdueReelRate: number;
    /** 패턴 정대응 / 오대응 초당 가감 */
    subdueGoodRate: number; subdueBadRate: number;
    /** 무입력(슬랙) 시 초당 감소 — 쉬게 두면 고기가 되살아난다 */
    subdueDecay: number;
    /** 여 박기 중 버티지 않으면 초당 급락 */
    subdueDiveLoss: number;
    /** 피로 잔여 → 제압도 기저 가중 (1이면 지침만으로 100) */
    subdueFatigueWeight: number;
    /** 챔질 직후 첫 패턴까지 (초, ×0.6~1.4 난수) — 훅셋 버스트 */
    firstPatternSec: number;
    /** 탈출 확률의 피로 하한 배수 — 지친 고기(잔여 0)는 이 배수까지만 바늘을 턴다 */
    escapeFatigueFloor: number;
    /** 133차 — 체형별 배수 (어종군 burst와 **직교**: 군 = 힘의 크기 / 체형 = 힘의 성질) */
    form: Record<BodyFormKey, BodyFormFight>;
  };
  /**
   * 132차 — **파이트 거리 물리** (사용자 리포트: "발앞인데 진행도가 뒤쳐진다").
   * 랜딩 진행도 = 거리 진행도이므로, 이 값들이 곧 **파이트 소요 시간**을 결정한다.
   * 설계 목표: 소형어 기준 `총시간 ≈ 패턴 대응(2~5초) + 착수거리 ÷ 실효 회수속도(≈2.0m/s)`
   * → 10m ≈ 10초 / 20m ≈ 15초 (사용자 시나리오).
   */
  fightDist: {
    /** 랜딩 판정 거리 (m) — 이 안으로 들어오면 낚아올린다 */
    landRangeM: number;
    /** 무게 0 기준 릴링 회수 속도 (m/s) */
    reelBaseMps: number;
    /** 무게(kg)당 회수 감쇠 — reel = base / (1 + kg × k) */
    reelWeightK: number;
    /** 회수 속도 하한 (m/s) — 대물이라도 아주 조금씩은 감긴다 */
    reelMinMps: number;
    /** 완전 제압(subdue 100) 시 회수 속도 배수 */
    subduedReelMult: number;
    /**
     * **저항 세기 = 회수 속도 대비 비율** (절대 m/s가 아니다).
     * 물고기의 버팀은 "내가 감을 수 있는 속도"와 겨루는 힘이므로, 기준 회수 속도
     * `reelCap`(무게 기반)에 이 비율과 체급·피로·패턴·제압도를 곱해 산출한다.
     * 1.0이면 생생한 고기가 릴링과 정확히 비긴다(= 거리 정체). 이 정규화 덕분에
     * 어떤 체급도 "영영 못 감기"거나 "저항 없이 끌려오기"가 되지 않는다.
     */
    resistFrac: number;
    /**
     * 도주 속도의 체급 스케일 — `base + power × gain`. 작은 고기도 **순간 속도는 빠르다**
     * (작은 건 지구력이지 속도가 아니다). base를 너무 낮추면 소형어가 저항 없이 끌려온다.
     */
    fleePowerBase: number; fleePowerGain: number;
    /**
     * **패턴 중 줄 붙듦** — 패턴이 진행되는 동안 물고기가 줄을 버텨 릴링이 거리를 벌지 못한다
     * (드랙이 밀린다). 회수 속도 대비 비율이며, 제압도·피로가 오르면 함께 무너진다.
     * 파이트 시간의 "상호작용 몫"을 만드는 값 — 0이면 패턴이 거리에 아무 영향이 없다.
     */
    patternHoldFrac: number;
    /**
     * **릴링 중 도주 전진 상한** (회수 속도 대비). 릴을 감는 동안에는 드랙을 잠그고 당기므로
     * 거리는 **언제나 조금씩이라도 좁혀진다**(사용자 요구: "릴링을 계속 하는 동안은 점점
     * 가까워져야 함"). 저항이 셀수록 좁혀지는 폭이 줄 뿐이고, 손을 놓으면 상한이 사라져
     * 물고기가 줄을 끌고 나간다. 1 이상이면 릴링 중에도 거리가 늘 수 있다.
     */
    reelHoldCap: number;
    /** 패턴별 저항 배수 (none = 평상 러닝. 1 초과 = 릴링을 이기고 줄이 나간다) */
    fleeIdle: number; fleeDive: number; fleeLateral: number; fleeJump: number;
    /** 제압도(0~1)가 도주 속도를 깎는 비율 (0.9 = 완전 제압 시 10%만 남음) */
    subdueFleeCut: number;
    /**
     * 수평면 도주각 (도, 0 = 플레이어 반대쪽 정면). 러닝은 이 범위 안에서 추첨되고,
     * 횡이동 패턴은 `lateralAngDeg`로 거의 옆으로 쏜다. **음수 전진(플레이어 쪽)은 없다** —
     * 저항은 언제나 유저 반대쪽(사용자 요구 2).
     */
    runSpreadDeg: number;
    lateralAngDeg: number;
    /** 러닝 방향 재추첨 주기 (초) */
    runRepickSec: number;
    /** 횡 오프셋 상한 (m) — 수평뷰 좌우 이탈 한계 */
    latMaxM: number;
    /** 횡 오프셋 복귀 속도 (1/s) — 제압·릴링 시 중앙으로 수렴 */
    latRecenterRate: number;
    /** 수심 추종 속도 (1/s) */
    depthRate: number;
    /** 패턴별 목표 수심 정규화 (0 = 수면 / 1 = 바닥) */
    depthDive: number; depthJump: number; depthCruise: number; depthSubdued: number;
  };
  // ── 로드 벤딩 (feel/balance) ──
  rod: {
    maxBendRad: number; sub: number;
    // rev2 — 초릿대 5분절 점증 벤딩 (하중 side · 일자 축 재교차 금지)
    /** 초릿대 분절 수 (tipShare 길이와 일치) */
    tipSegments: number;
    /** 분절별 점증 각도 몫 (합 1.0 — 팁쪽일수록 크게) */
    tipShare: number[];
    /** 누적 벤딩 상한 (도) — 일자 축 대비 90° 초과 = 축 되넘음(초릿대 늘어남) 금지 */
    maxTipBendDeg: number;
    /** 근접(릴링 진행) 시 각도 가산 계수 */
    nearGain: number;
    /** 하중 앵커 화면밖 접근 시 각도 가산 계수 (드라마틱 — 상한 내에서) */
    offscreenGain: number;
    /** 전체 로드 중 초릿대(벤딩 구간) 길이 비율 */
    tipLenRatio: number;
    /** 부호·각도 스무딩 lerp (side 전환 시 0을 지나며 완화) */
    smoothLerp: number;
    /**
     * 풀 벤딩 기준 축 이탈각 (도) — 하중이 로드 일자 궤도 위(정렬 = 측면 모멘트 없음)면
     * 벤딩 0으로 연속 수렴, 이 각도 이상 벗어나면 풀 벤딩 (sin 비율 램프)
     */
    alignRefDeg: number;
    /**
     * 측면 램프 파워 커브 — 축 근처 소이탈(±5°)의 측면 굴곡을 "거의 티 안 나게" 억제
     * (lat = (|sinθ|/sinRef)^pow — 1 = 선형, 클수록 축 근처 완만)
     */
    latRampPow: number;
    /**
     * 전방 말림(포어쇼트닝) 팁 최말단 축소율 — 하중이 축 정렬 + 손잡이(릴) 쪽일수록
     * 초릿대가 z(깊이) 방향으로 말려 투영상 짧아진다. 분절별 선형 가중(팁쪽 최대)이라
     * 초릿대 전체 축소 ≈ 이 값의 절반 (0.8 → 총 2/5 = "5단 중 2단")
     */
    foldMax: number;
    powerCapacityKg: Record<'UL' | 'L' | 'ML' | 'M' | 'MH' | 'H' | 'XH', number>;
    actionTipBias: Record<'slow' | 'moderato' | 'regular' | 'moderatoFast' | 'fast' | 'extraFast', number>;
  };
  // ── 시각 (feel) ──
  visual: {
    /** 깊이→투명 (1.15면 하드다이브 소멸) */
    bobberAlphaFactor: number;
    shadowAlphaMin: number; depthAlphaMin: number;
    /** 텐션 임계 (줄 색 경고/위험) */
    lineColorWarn: number; lineColorCritical: number;
  };
  // ── 뒷줄견제 미세 리프트 (feel — FP_HOLD_AND_VIEW_POLISH §1) ──
  hold: {
    /** 뒷줄견제(H) 순간 미세 상승 (m) — 손가락 두 마디 (구 core HOLD_LIFT_M 2m 대체) */
    liftM: number;
    /** 상승 속도 (m/s, 완만) */
    liftRateMps: number;
  };
  // ── 트위칭(좌클릭 더블 탭) 들어 올리기 (feel — 309차) ──
  twitch: {
    /** 한 번에 떠오르는 높이 (m) */
    riseM: number;
    /** 떠오르는 데 걸리는 시간 (초) — 짧을수록 빠르게 튄다. 내려올 때는 정해진 시간이 없다(채비 무게대로 평소 침강) */
    riseSec: number;
  };
  // ── 조경 포말 (feel — §3) ──
  foam: {
    /** 찌 부근 포말 X 분산 (px — 좁게 뭉침) */
    spreadPx: number;
  };
  // ── 정면뷰 배경 그라데이션 밴드 (feel — §4) ──
  view: {
    /** 바다 그라데이션 밴드 수 (반전: 상단 어둡게/깊게 → 하단 옅게) */
    seaBands: number;
    /** 하늘 그라데이션 보간 밴드 수 (4 앵커 → N밴드) */
    skyBands: number;
    /** 259차 — 비 올 때 수면 빗방울(튐 · 물결) 초당 개수 — 보통 비 기준(소나기 ×1.8 · 진눈깨비 ×0.6 · 시간당 강수량 반영) (mockup) */
    rainSplashPerSec: number;
    /** 259차 — 발밑(가장 가까운) 빗방울 물결 고리 반지름 px — 먼 곳은 원근으로 줄어든다 (mockup) */
    rainRippleMaxPx: number;
  };
  // ── 착수/드리프트 ←/→ 채비 횡 이동 (feel — CAST_MOVE_SPEC) ──
  castMove: {
    /** 이동 강도 단계 (m/s) — 조금씩<서서히<보통<많이<과감히 (mockup) */
    tinyMps: number; slowMps: number; normalMps: number; lotsMps: number; boldMps: number;
    /** 조류 세기 경계 (m/s) — 정지 / 약함 / 중간(이상=강함) */
    stillCur: number; weakCur: number; mediumCur: number;
  };
  // ── 371(5) 던지기 돕기 (feel — 사용자 결정 「비행 시계만 빠르게 · 캐릭터 크기 기준 2.6배」 · 「처음 몇 번 슬로 모션」) ──
  castAssist: {
    /** 날아가는 동안만 시계 배율 — 궤적 · 거리는 그대로(사람 크기 그림에 맞춘 빠르기) */
    flightTimeX: number;
    /** 「느리게」(첫 캐스팅 전에는 늘 · 배운 뒤 고르면) 황동 가까이에서 휘두름 빠르기(1 = 그대로) */
    learnSlow: number;
    /** 착수 뒤 감기 빠르기 배율(릴 권사 × 이 값 — 사용자 결정 2배) · 착수 뒤 줄이 자리 잡는 시계 배율(사용자 결정 1.4배) */
    reelX: number; lineSettleX: number;
    /** 감기 숙련 몫 — 던진 횟수(두 자세 합 200번에 다 익음)만큼 감기 배율에 더한다(백래시 · 엉킴이 난 판은 더하지 않음 · 사용자 결정 6 → 7배) */
    reelSkillX: number;
    /** 젖히는(C를 누르는 동안 힘이 차는) 시계 배율 · 뻗는(C를 뗀 뒤 휘두름) 시계 배율 — 물리는 휘두름 시계로 돌아 착수는 그대로 */
    chargeX: number; swingX: number;
    /** 「배운 뒤 빠르게」일 때 젖힘에 더 곱하는 배율(371(5) 사용자 리포트 — 던지는 것만 빨라지고 젖힘은 느렸다) */
    fastChargeX: number;
  };
  // ── 파이트 ←/→ + 릴링 물고기 견인 (feel — §3) ──
  fightPull: {
    /** 물고기 무대 횡 견인 속도 (px/s — f2d 좌표계) */
    lateralStagePerSec: number;
  };
  // ── 뒷줄견제 목줄 스트리밍 (balance — CHUM_3D_OVERLAP §3) ──
  leader: {
    /** 무부하 목줄 처짐 각 (수직 기준, 도) */
    baseDeg: number;
    /** 뒷줄견제 홀드 시 추가 눕힘 (도) */
    holdDeg: number;
    /** 조류 세기(0~1)당 추가 각 (도) — 중간(0.5)에서 ~70° */
    curGain: number;
    /** 스트리밍 상한 (도) */
    maxDeg: number;
    /** 목줄 길이 (m — 커스텀 없을 때) */
    defaultLenM: number;
  };
  // ── 루어/봉돌 침강 물리 (balance — LURE_SINK_PHYSICS) ──
  // 무게가 조류 임계(Wthr)를 뚫어야 가라앉고, 못 뚫으면 표층에서 조류로 쓸린다.
  sink: {
    /** 라인각 계수 — tanθ = angleK·curMps / Weff^weightExp (경량·강조류일수록 θ↑) */
    angleK: number;
    weightExp: number;
    /** 스윕각 (도, 수직 기준) — θ가 이보다 크면 침강이 거의 멎고 하류로 쓸린다(301 — 떠오르지는 않는다) */
    sweptAngleDeg: number;
    /** 301차 — 스윕 해제 히스테리시스(도): 쓸리던 채비는 θ가 스윕각 − 이 값 아래로 내려와야 다시 가라앉는다(조류가 경계에서 흔들릴 때 깜빡임 방지) */
    sweptHysteresisDeg: number;
    /** 조류 세기 정규화 기준 (m/s) — 다른 소비자용 (침강은 raw m/s 사용) */
    currentRefMps: number;
    /** 형상 드래그 계수 — 유효무게 Weff = Wg / dragC (유선형일수록 작음 → Weff 큼) */
    dragC: Record<SinkBodyType, number>;
    /** 종단 침강 속도 기준 (m/s, vTermRefG 무게 기준) — 형상별 */
    vTermRefMps: Record<SinkBodyType, number>;
    /** 종단속도 무게 참조 (g) + 무게 지수 (v ∝ Weff^exp) + 상하한 */
    vTermRefG: number;
    vTermWeightExp: number;
    vTermMin: number;
    vTermMax: number;
    /** swept(못 뚫음) 시 미세 잔류 침강 (m/s) — 완전 0 아님 */
    residualSweptMps: number;
    /** 릴링 시 채비 상승 각 (도) */
    reelAngleDeg: number;
    /** 못 뚫을 때(swept) 표층 횡류 배율 */
    sweptDriftK: number;
  };
  // ── 홈타운(집) · 출조 요금 · 저장 정책 (HOMETOWN_HOME_SPEC 2026-07-28) ──
  travel: {
    /** 출조 일괄 교통비 (₩) */
    baseFareKrw: number;
    /** 귀가(지역→홈타운) 요금 — 우선 무료(하루 왕복권 개념) */
    returnFareKrw: number;
  };
  save: {
    /** 저장 허용 위치 태그 (침대 상호작용 지점 — 민박 등 확장 시 태그 추가) */
    allowedTags: string[];
  };
  /**
   * 잠(213차 — 사용자 확정 A~F). 세계 시계는 건너뛰지 않는다 — 잠은 「몸의 하루」다.
   * 실시간으로 `fullNightSec`만큼 누워 있으면 하룻밤을 다 잔 것(하루 마감 · 저장), 그 전에 일어나면 잔 만큼만 회복.
   */
  sleep: {
    /** 잠들 수 있는 피로(최대치 대비 %) — 이 이상이면 바로 잘 수 있다 */
    minFatiguePct: number;
    /** 또는 지난 잠 뒤 깨어 논 시간(분) — 이 이상이면 피곤하지 않아도 잘 수 있다 */
    minAwakeMin: number;
    /** 하룻밤을 다 자는 데 드는 실제 시간(초) — 그 전에 일어나면 비율만큼 회복 */
    fullNightSec: number;
    /** 침대에서 저장하고 끈 뒤 이만큼(시간) 지나 돌아오면 그사이 잔 것으로 친다(오프라인 = 잠) */
    offlineSleepHours: number;
  };
  hometown: {
    mapW: number;
    mapH: number;
    /** 바다 비율 (지도 생성 기준값 — 정보성) */
    seaRatio: number;
  };
  // ── 회뜨기 미니게임 흐름 (SASHIMI_STAGE_FLOW_FIX 2026-07-28) ──
  butchery: {
    /**
     * 단계 전환 시 요구 방향으로 자동 스냅 — 수동 방향 전환 누락으로
     * "가이드도 없고 클릭도 안 먹는" 먹통 방지. false면 구 방식(수동 버튼 전환).
     */
    autoOrient: boolean;
    /** 뒤집기 연출 시간 (ms) */
    flipAnimMs: number;
    /**
     * true = 회칼 미보유 시 장뜨기/박피 입력 하드 차단(구 방식 — 통마리 강제).
     * false(기본) = 막칼 폴백으로 진행 허용 (수율 0.85 + 등급 '상' 캡 페널티).
     */
    knifeHardLock: boolean;
    /** 가이드 경로 루프 연출 시간 (ms) — 칼이 지나갈 길을 미리 보여주는 애니메이션 1회 주기 */
    guideAnimMs: number;
    /** 조작 성공 액션 연출 시간 (ms) — 칼질/탭/문지르기/박피 성공 애니메이션 (입력 차단) */
    actionAnimMs: number;
    /**
     * 넙치류 포 뜨기 칼 팔로우 연출 (2026-08-06 사용자 공정 재정의):
     *  유저 드래그 자리를 **딜레이 후 실사 칼 스프라이트가 천천히 따라오고**,
     *  칼이 지나간 구간부터 살이 두더지처럼 들린다 (구 후연출 flatOpenMs 폐지).
     */
    knifeFollowDelayMs: number;
    /** 칼 팔로우 이동 속도 (px/s) — 낮을수록 천천히 따라온다 */
    knifeFollowSpeedPx: number;
    /** 칼 스프라이트 표시 길이 (px) — 화면상 약 2cm 권장 */
    knifeLenPx: number;
    /** 칼 진행각 대비 바깥쪽 기울기 (deg) — 손잡이가 생선 바깥으로 눕는 각 */
    knifeTiltDeg: number;
    /**
     * 칼끝이 살에 파묻히는 비율 (텍스처 오른쪽 끝부터 0~1) — 그 경계가 드래그 접점이 된다.
     * 크게 잡을수록 칼이 더 깊이 박힌 것처럼 보이고, 보이는 날 길이는 짧아진다.
     * ⚠ 크롭·원점은 칼 세션 시작(`startKnifeFollow`) 시 재계산 — 슬라이더 변경은 다음 드래그부터 반영.
     */
    knifeBuryFrac: number;
  };
  /**
   * 두족류 손질 (CEPHALOPOD_BUTCHERY_SPEC §10) — 오징어류 3종 + 문어.
   * ⚠ 전부 mockup 초기값 — 실플레이 조율 후 스냅샷으로 확정한다.
   */
  ceph: {
    // ── 시메·개복·먹물 ──
    /** 신경 차단 허용 반경 (정규화) */
    nerveTolerance: number;
    /** 가위 소지 시 허용 반경 배율 (시메는 가위로도 가능) */
    nerveScissorsBonus: number;
    /** 2차 시메(다리쪽) 성공 시 먹물 분출 위험 감소율 */
    shimeInkRiskCut: number;
    /** 개복 절개 허용 깊이 편차 */
    slitDepthBand: number;
    /** 깊이 위반 누적 이 횟수 초과 시 먹물 터짐 */
    slitDepthFailCount: number;
    /** 시메 없이 개복 시 깊이 밴드 배율 (몸이 굳지 않아 더 어렵다) */
    slitBandNoShime: number;
    /** 내장 당김 속도 임계 (초과 시 먹물 터짐) */
    inkBurstSpeed: number;
    /** 먹물 터짐 시 등급 배율 하한 (종별 inkAmount로 보간) */
    inkPenaltyMult: number;
    /** 먹물 얼룩으로 늘어나는 세척 커버리지 */
    inkStainScrubAdd: number;
    // ── 껍질·뼈 ──
    /** 껍질 당김 중단 1회당 몸통 수율 감소 */
    peelBreakPenalty: number;
    /** 껍질 완주 요구 진행률 */
    peelTargetCoverage: number;
    /** 연골(펜) 뽑기 허용 이탈 */
    penPullTolerance: number;
    /** 한치 껍질 — **완주가 아니라 정지**가 성공 조건인 진행률 밴드 */
    peelStopBand: [number, number];
    /** 키친타월 없이 속껍질 시도 시 중단 페널티 배율 */
    peelTowelMissMult: number;
    /** 갑 들어내기 허용 각도(도) — 초과 시 파편 */
    boneLiftAngleMax: number;
    /** 막을 안 젖히고 갑을 들 때 허용 각도 배율 */
    boneLiftNoMembrane: number;
    /** 갑 파편 1개당 몸통 수율 감소 */
    boneBreakPenalty: number;
    /** 파편 발생 시 정리 커버리지 가산 */
    boneFragScrubAdd: number;
    // ── 문어 ──
    /** 외번 완료 판정 진행률 */
    invertProgressTarget: number;
    /** 외번 속도 상한 — 초과 시 목 살 찢김 */
    invertSpeedMax: number;
    /** 찢김 1회당 등급 하락 단계 */
    invertTearGradeDrop: number;
    /** 악판 뽑기 허용 이탈 */
    beakPullTolerance: number;
    /** 소금 양 밴드 (부족하면 점액이 안 지고, 과하면 조직이 조여 등급 하락) */
    saltAmountBand: [number, number];
    /** 소금 부족 시 문지르기 목표 가산 */
    saltMissScrubAdd: number;
    /** 소금 과다 시 등급 배율 */
    saltOverGradeMult: number;
    /** 점액 제거 목표 커버리지 */
    slimeScrubTarget: number;
    /** 점액 문지르기 왕복 횟수 */
    slimeScrubCycles: number;
    /** 점액 잔존 시 등급 하락 단계 */
    slimeLeftGradeDrop: number;
    /** 두족류 손질 해금 스킬 레벨 (0 = 제한 없음) */
    unlockSkillLv: number;
  };
  // ── 356차 — 들꽃(군락 · 개화 · 꺾기 · 시듦 — 초기값은 mockup) ──
  flora: {
    /** 군락 사이 간격(타일) — 걸어서 10초 남짓(꽃이 핀 군락은 그 가운데 철 맞는 몫) */
    clusterSpacingTiles: number;
    /** 군락 안 포기를 흩뿌리는 반지름(타일) · 포기 사이 최소 간격(타일) */
    plantSpreadTiles: number;
    plantMinGapTiles: number;
    /** 평년보다 1℃ 따뜻할 때 앞당기는 날 · 최대로 미는 날 */
    daysPerDegree: number;
    maxShiftDays: number;
    /** 실측 한 점의 무게(지수 이동 평균) · 평년 차이 상한(℃) */
    anomalyWeight: number;
    anomalyClampC: number;
    /** 철 앞 봉오리 날 수 */
    budDays: number;
    /** 꺾은 뒤 봉오리가 되기까지 · 다시 피기까지(시간) */
    budAfterHours: number;
    regrowHours: number;
    /** 큰비(1시간 mm) · 센 바람(m/s) — 이 뒤 `stormHours` 동안 핀 포기 가운데 `stormDropFrac`이 잎만 */
    stormRainMm: number;
    stormWindMs: number;
    stormHours: number;
    stormDropFrac: number;
    /** 꺾은 꽃이 시드는 데 걸리는 시간(가방 · 실제 시간 — 꽃병은 두 배) */
    wiltHours: number;
    /** [F]가 닿는 거리(px) */
    reachPx: number;
  };
  // ── PIXEL_GRID 5(2026-12-04) — 테트라포드 틈 위험(사용자 결정 — 블록 위만 · 틈은 위험 · 부상 + 떨어뜨림 · 갯바위 신발이 줄임). 초기값 mockup ──
  tetrapod: {
    /** 틈을 디딜 때 미끄러질 확률(마른 날 · 맨 신발) */
    slipChance: number;
    /** 젖은 날(비 · 파고 높음) 배율 */
    wetMult: number;
    /** 갯바위 신발(고무 · 펠트 · 스파이크 밑창) 배율 */
    gripMult: number;
    /** 젖은 날로 치는 파고(m) */
    wetWaveM: number;
    /** 미끄러지면 잃는 체력 */
    hpLoss: number;
    /** 미끄러질 때 손에 든 소모품 하나를 틈으로 떨어뜨릴 확률 */
    dropChance: number;
    /** 틈 위에서 다시 굴리는 간격(ms) — 서 있기만 하면 굴리지 않는다 */
    rerollMs: number;
  };
  // ── 인-맵 채집(해루질) · 통발 (121차 — 강원 조례 재현. 초기값은 mockup, F8 조율 대기) ──
  forage: {
    /** 후보 100타일당 스팟 수 (밀도) */
    spotsPerHundred: number;
    /** 간조(조위 0)일 때 밀도 배율 (조위 1 = 1.0) */
    lowTideBonus: number;
    /** 스팟 재롤링 주기(분) — 시간 시드 슬롯 */
    respawnMinutes: number;
    /**
     * 233차 — 잡은 자리가 다시 차기까지(시간). 그 타일은 이 사이 어떤 생물도 뜨지 않는다(실제 갯바위처럼 회복에 하루~이틀).
     * 놓치거나 숨어 버린 것은 그 시간 슬롯(`respawnMinutes`) 끝까지만 사라진다.
     */
    depleteMinHours: number;
    depleteMaxHours: number;
    /** 한 번에 존재하는 스팟 상한 */
    maxSpots: number;
    /** 299차 — 산자락(산나물) 후보 100칸당 스팟 수 · 상한(바다와 따로 굴린다) */
    hillSpotsPerHundred: number;
    hillMaxSpots: number;
    /** 기본 채집 성공 확률 */
    baseSuccess: number;
    /** 1순위 도구 사용 시 가산 */
    toolMatchBonus: number;
    /** 문어류 도주 확률 (뜰채 기준 — 갈고리는 절반) */
    octopusEscape: number;
    /** 맨손 부상(성게·굴) 스태미나 손실 */
    handInjuryStamina: number;
    /** [F] 홀드 기본 시간(ms) — 122차 E → F */
    holdMsBase: number;
    /** 랜턴 100루멘당 야간 발견 반경(타일) */
    lampRadiusPer100lm: number;
    /** 낮 발견 반경(타일) — 고착 생물만 */
    dayRadiusTiles: number;
    /** 진입 불가 풍속(m/s) · 파고(m) */
    maxWindMps: number;
    maxWaveM: number;
    /** 너울 경고 파고(m) — 이 이상이면 미끄러짐 확률 상승 */
    slipWaveM: number;
    slipChanceBase: number;
    slipChanceSwell: number;
    /** 조례 위반 채집 회차당 적발 확률 (벌금액은 `law.fines`) */
    enforcementChance: number;
    /** 229차 — 패류독소 표시가 붙은 조개를 먹었을 때 식중독 확률(익혀도 같다) */
    toxinPoisonChance: number;
  };
  trap: {
    /** 분실 위험 배율 (calculateTrapLossRisk 결과에 곱) */
    lossRiskMult: number;
    /** 409(13) 담근 내내 물살에 쓸렸을 때 더해지는 분실 위험(0~1) — 추를 안 단 가벼운 통발 */
    driftLossMax: number;
    /** 수거 가능 최소 침지 시간(시간) */
    minSoakHours: number;
    /** 설치 가능 거리 — 플레이어로부터 타일 */
    maxRangeTiles: number;
    /** 설치 가능 물 타일의 최대 육지 거리(타일) — 던져 넣는 범위 */
    maxWaterDistTiles: number;
  };
  /**
   * 불요리 (154차 — mockup, 실플레이 조율 대기). 열 모델·익음·탐·판정 임계.
   * ⚠ `timeScale`은 시뮬 분 ÷ 실시간 — 6 = 실시간 10초가 시뮬 1분. 걸어두기 밸런스의 핵심 손잡이.
   */
  cook: {
    /** 시뮬 시간 배율 (실시간 1초 → 시뮬 timeScale초) */
    timeScale: number;
    /** 열 손실 계수 (W/K) — 클수록 빨리 식고 약불 평형이 낮아진다 */
    lossWPerK: number;
    /** 냄비 끓음 판정 (°C) */
    boilC: number;
    /** 팬·석쇠 달궈짐 판정 (°C) */
    panHotC: number;
    /** 익음 속도 상한 (100°C 기준 배율 — 팬 고온에서 무한 가속 방지) */
    rateCap: number;
    /** 익음 속도 지수 — 크면 익는 온도 근처에서 거의 안 익는다(잔열 과조리 억제 · 80°C = 0.22) */
    rateExp: number;
    /** 타는 온도 초과 시 완전히 타기까지 (시뮬 초) */
    burnSec: number;
    /** 뒤집기 지연 시 아래면이 타기 시작하는 온도 (°C) */
    flipBurnC: number;
    /** 물이 졸아붙은 뒤 완전히 타기까지 (시뮬 초) */
    dryBurnSec: number;
    /** 주재료 burnt가 이 값을 넘으면 '탐' */
    burntThreshold: number;
    /** 마무리 단계 진입 — 주재료 익은 뒤 (시뮬 초) */
    finalStageAfterSec: number;
    /** 완성 뒤 불을 안 끄고 이만큼 지나면 '너무 오래' 경고 (시뮬 초) */
    overcookWarnSec: number;
    /** 조림 완성 = 물이 처음의 이 비율 이하 */
    reduceRatio: number;
    /** 염도 가우시안 σ (%) */
    saltSigmaPct: number;
    /** 당분 가우시안 σ (큰술) */
    sugarSigmaSpoons: number;
    /** 별 획득 임계 (요소 점수) */
    starThreshold: number;
    /** 235차 — 가게 채소 요리의 총점 상한(완성도 별이 막힌 만큼 값 · 효과도 5별에 못 미치게) · 반 개 별일 때 */
    storeProduceTotalCap: number;
    storeProduceTotalCapHalf: number;
    /** 완성도 게이트 — 다른 요소 중 하나라도 이 아래면 완성도 캡 */
    finishGateMin: number;
    finishCap: number;
    /** `life_cook` 랭크당 완성도 배율 */
    skillPerRank: number;
    /** 바람 임계 (m/s — 이 이하는 무풍) · 감쇠 폭 */
    windCalmMps: number;
    windSpanMps: number;
    /** 화구 설치 거리 (타일) */
    placeRangeTiles: number;
    /** 고형물이 용기 부피에서 차지하는 비율 — 잠긴 만큼만 (물은 1.0) */
    solidVolumeFrac: number;
    /** 걸어두기 — 완성 뒤 방치 경고 색 전환 (실시간 분) */
    idleWarnMin: number;
    /** 조리 1회 XP 배율 기준 총점 (총점/이 값 × cookBase) */
    xpTotalRef: number;
    /** 156차 — 재료 특성 가중 (DishFactory): 지방감 → 허기 · 국물 기여 → 수분 · 신선도 → 둘 다 */
    ingredientQuality: { freshnessWeight: number; fatnessWeight: number; brothWeight: number };
    /**
     * 156차 — 회복치·효과 산출: 중량 배율 (중량/기준)^지수 상하한 · 최종 상하한 · 효과가 붙는 최소 총점.
     * 255차 — `effectMultMin/Max` = 어종별 효과 보정(크기 · 지속 배율)의 상하한.
     */
    dishEffect: {
      refWeightG: number; weightExp: number; weightMultMin: number; weightMultMax: number; minMultiplier: number; maxMultiplier: number; effectMinOverall: number;
      effectMultMin: number; effectMultMax: number;
    };
    /**
     * 255차 — 어종별 효과 보정 (확장 스펙 §3~11 · Stage 7 「나머지 레시피 개체화」). 레시피 id → 가중치 · 폭 · 중량 기준.
     * 매운탕 2종은 156차 규칙(지방감 → 포만감 지속 0.8~1.2배)을 같은 틀로 옮긴 것이다. 여기 없는 레시피는 효과가 고정이다.
     */
    variantEffect: Record<string, DishVariantEffectTuning>;
    /** 156차 — 이름 수식어 임계 (품질 0~100 · 지방감 0~1) */
    naming: { freshThreshold: number; premiumThreshold: number; fattyThreshold: number };
    /** 156차 — 완성 요리 판매가 계수 (사시미와 별개) */
    pricing: { ingredientMultiplier: number; qualityMultiplier: number; freshnessMultiplier: number };
  };
  /**
   * 밑걸림·채비 손실 (206차 — QA 「밑걸림이 너무 잦아 퀘스트 진행이 어렵다」 · 채비 손실 감사).
   * 소비: `FirstPersonFishingScene` 입질 틱 · `InventoryStore.applyRigLoss`.
   */
  snag: {
    /** 낚시 어획 목표가 남은 진행 중 퀘스트(처음 1회)일 때 밑걸림 위험 배율 */
    questFirstMult: number;
    /** 목줄이 터질 때 스풀에서 잘려 나가는 길이(m) — 스풀째 잃지 않는다 */
    leaderCutM: number;
    /** 원줄이 터질 때 잘려 나가는 길이(m) */
    mainLineCutM: number;
    // ── 207차 — 밑걸림 = 끌림 거리 모델(`simulation/SnagDrag.ts`). 멈춘 채비는 걸리지 않는다 ──
    /** 여 위에서 바닥을 1m 끌 때의 밑걸림 위험(λ, /m) — 기대 끌림 거리 = 1/λ */
    dragHazardPerM: number;
    /** 봉돌(원투)이 장애물에 닿는 높이(m) — 바닥 위 이 높이 안에서 끌리면 걸린다 */
    sinkerReachM: number;
    /** 루어가 장애물에 닿는 높이(m) */
    lureReachM: number;
    /** 찌 채비 목줄·바늘이 닿는 높이(m) — 기본 + 물살(0~1) × 날림 */
    floatReachBaseM: number;
    floatReachFlowM: number;
    /** 이보다 짧게 움직인 프레임은 끌림으로 치지 않는다(m/s) — 물살 요동 잡음 */
    dragMinMps: number;
    /** 파도가 봉돌을 미는 문턱 파고(m) */
    waveRollMinM: number;
    /** 파고 1m를 버티는 데 드는 봉돌 무게(g) */
    waveSinkerGPerM: number;
    /** 파도에 밀린 봉돌이 발 앞으로 끌려오는 속도(m/s) */
    waveDriftMps: number;
    /** 381 A 대를 흔들어 뺀 채비에서 미끼가 바위에 뜯겨 나갈 확률(0~1) — 늦추고 기다려 빠지면 미끼는 남는다 */
    shakeBaitLoss: number;
    /** 걸린 찌가 살짝 잠긴 깊이(m) · 들락날락 진폭(m) */
    stuckDipM: number;
    stuckBobAmpM: number;
    /** 걸린 채 원투·루어 초릿대가 휜 각도(도) */
    stuckBendDeg: number;
  };
  /**
   * 273차 — 원줄 · 목줄 내구도(마모). 묶인 줄 한 가닥의 상태 0~1 — 스풀을 바꾸거나 잘리면 0.
   * 모델 `simulation/LineWear.ts` · 보관 `InventoryStore` · 쌓는 자리 `FirstPersonFishingScene`.
   */
  lineWear: {
    /** 마모 1에서 잃는 세기 비율(0.5 = 절반) */
    strengthLossAtWorn: number;
    /** 파이팅 피로 계수 — 초당 (장력비 − 문턱)² × 이 값 */
    fatigueK: number;
    /** 이 장력비(그 줄 세기 기준) 아래에서는 피로가 쌓이지 않는다 */
    fatigueThreshold: number;
    /** 랜딩 충격 계수 — 무게 ÷ 세기 × 이 값(상한 비 2) */
    shockK: number;
    /** 랜딩 때 목줄(고기 몸에 쓸린다) · 원줄 배율 */
    landingLeaderMult: number;
    landingMainMult: number;
    /** 밑걸림을 끌어냈을 때 목줄 · 원줄에 쌓이는 마모(× 재질 쓸림) */
    snagPullLeader: number;
    snagPullMain: number;
    /** 캐스팅 한 번의 가이드 쓸림(× 재질) · 목줄 몫 */
    castK: number;
    castLeaderFrac: number;
    /** 여 위를 1m 끌릴 때 목줄 마모(× 근접도 × 재질 쓸림) · 원줄 몫 */
    dragPerM: number;
    dragMainFrac: number;
    /** 나일론이 물을 먹어 잃는 세기 비율 */
    nylonWetLoss: number;
    /** 다시 맬 때 스풀에서 잘라 내는 길이(m) */
    retieLeaderM: number;
    retieMainM: number;
    /** 단계 문턱 — 쓸림 조금 · 쓸림 심함 · 끊어지기 직전 */
    stageLight: number;
    stageHeavy: number;
    stageCritical: number;
  };
  /**
   * 낚싯대 거치대(207차 — 원투를 던져 두고 기다리기).
   * 소비: `scenes/field/RodHolderSystem.ts` · `FirstPersonFishingScene` 「거치하기」.
   */
  rodHolder: {
    /** 초릿대가 움직이는 동안(입질 창 · 초) — 이 안에 와서 [F]로 잡으면 1인칭에서 챔질할 수 있다 */
    biteWindowSec: number;
    /** 입질 창을 놓쳤을 때 미끼를 따먹혔을 확률 */
    missBaitLossChance: number;
    /** 걸어 둔 동안 입질 확률 배율(사람이 지켜보지 않으니 유도 · 견제가 없다) */
    parkedBiteMult: number;
    /** [F]가 닿는 거리(타일) */
    reachTiles: number;
    /** 208차 — 한 사람이 펼 수 있는 거치대 수(가진 거치대 수와 낚싯대 한 벌 수가 더 적으면 그만큼) */
    maxHolders: number;
    /** 209차 — 입질 창을 놓쳤을 때 고기가 스스로 걸릴 확률(원투대 · 그 밖) — 봉돌 60g 기준, 가벼우면 줄어든다 */
    selfHookSurf: number;
    selfHookOther: number;
    /** 209차 — 걸린 채 기다리는 동안 초당 빠질 확률(평균 1/값 초) */
    hookedEscapePerSec: number;
    /** 209차 — 1인칭 파이팅 중 고기가 옆으로 크게 째면 다른 거치대 줄과 엉킬 확률(초당 · 거치대 하나당) */
    fightTanglePerSec: number;
    /** 209차 — 엉킴을 굴리기 시작하는 옆 째기 세기(파이트 횡변위 m) */
    fightTangleLateralM: number;
  };
  /**
   * 낚싯대 제원 판정 (209차 — `simulation/RodFit.ts`). 초기값은 설계 초안(실플레이 조율 대기).
   * (`rod`는 1인칭 로드 벤딩 연출 섹션이다 — 이름을 나눈다)
   */
  rodSpec: {
    /** 표준 길이에서 1m 길 때마다 비거리 +비율(0.9~1.1로 막는다) */
    lengthCastK: number;
    /** 채비가 적합 하한보다 가벼울 때 최소 비거리 배율(무게 0일 때) */
    underLoadFloor: number;
    /** 적합 상한 초과 1배(=상한만큼 더 무거움)당 비거리 감소 · 하한 */
    overLoadSlope: number;
    overLoadFloor: number;
    /** 적합 상한의 이 배수를 넘으면 위험(초릿대 파손 판정 · 경고) */
    dangerRatio: number;
    /** 초릿대 파손을 굴리는 최소 캐스팅 파워(0~1) · (배수 − dangerRatio)당 확률 · 상한 */
    tipSnapPowerMin: number;
    tipSnapScale: number;
    tipSnapMax: number;
    /** 구멍치기에 쓸 만한 최대 길이(m) — 넘으면 경고 · 미끄러짐 가중 */
    holeMaxLenM: number;
    /** 구멍치기에 긴 대를 쓰면 미끄러짐(바늘 빠짐) 배율 */
    holeLongSlipMult: number;
  };
  /**
   * 369 — 대를 들고 뛰다 생기는 사고(`simulation/RodCarry.ts`). 처음 값은 「낮게 시작 · 실플레이로 조율」(사용자 결정).
   * 목표 빈도(싼 대 · 거두지 않고 뛰어다닐 때): 감김 ≈ 뛰는 시간 15분에 한 번 · 가이드 깨짐 ≈ 1시간에 한 번.
   */
  rodCarry: {
    /** 흔들림 한 번으로 치는 속도 변화(걷기 속도 배) — 달리기(1.55배)에서 멈춤 1.55 · 45° 틀기 1.19(아님) · 직각 2.19 · 뒤돌기 3.1 */
    joltMinRel: number;
    /** 흔들림 한 번에 줄이 대 끝에 감길 확률(바람 없음) */
    tangleBase: number;
    /** 바람 이만큼(m/s)마다 감김 확률 +1배 */
    tangleWindRefMs: number;
    /** 대가 받는 무게를 넘는 채비가 흔들릴 때 끝 가이드를 때려 깰 확률(위험 하중이면 2배) */
    heavyHitBase: number;
    /** 감아올린 무거운 채비가 끝 가이드를 두드리는 몫(매단 채의 배) */
    reeledHeavyMult: number;
    /** 뛰다 벽 · 건물 · 절벽 · 나무 줄기에 부딪힐 때 대 끝이 상할 확률 */
    wallHit: number;
    /** 뛰어서 나무 가지 밑을 지날 때(나무 한 그루마다) */
    branchHit: number;
    /** 뛰어 와서 곧장 문으로 들어갈 때 문틀에 닿을 확률 */
    doorHit: number;
    /** 「뛰어 와서」로 치는 시간(ms) */
    doorRunGraceMs: number;
    /** 부딪힘에서 초릿대가 부러지는 몫 — 뽑기식(접으면 초릿대가 속에 든다) · 꽂기식 */
    tipShareTelescopic: number;
    tipSharePlugIn: number;
    /** 감긴 줄을 풀지 않고 던질 때 초릿대가 부러질 확률 */
    wrappedCastSnap: number;
    /** 감긴 줄 풀기 · 훅 키퍼에 걸기 시간(ms) */
    untangleMs: number;
    keeperMs: number;
    /** 진자 바람 — 풍속²(m²/s²)당 옆 가속(칸/s² · 중력 2000 기준 — 구멍찌 6m/s ≈ 4° · 12m/s ≈ 17° — 지름 3cm 10g 찌의 공기 저항 계산) · 돌풍 폭(0~1) */
    windAccelPerMs2: number;
    windGust: number;
  };
  /**
   * 210차 — 릴 드랙 · 기어비를 파이팅에 (소비: `FightingPhase` · `RodFit.reel*` · 1인칭 `fightReelMps`).
   *  - 드랙: 릴 최대 드랙이 줄 강도 × 드랙 상한보다 약하면 **릴이 먼저 미끄러진다** — 줄은 안전하지만 고기가 줄을 끌고 나간다.
   *  - 기어비: 한 바퀴 회수 길이(기어비 × 스풀 둘레)가 길수록 빨리 감기지만, 무거운 고기에는 감기 부하가 커서 이득이 줄어든다.
   */
  reelFight: {
    /** 기준 릴(2500번 · 5.1:1)의 한 바퀴 회수 길이(cm) — 기어 배율 1의 기준 */
    refCmPerTurn: number;
    /** 324차 — 회수 속도 바닥값이 커지기 시작하는 릴 크기(스피닝 번수 환산). 이보다 큰 릴은 바닥값이 √(번수 ÷ 이 값)배 */
    bigReelFloorRef: number;
    /** 감기 부하의 릴 크기 지수 — 큰 릴일수록 몸체가 튼튼해 무거운 고기를 덜 힘들게 감는다 */
    sizePowerExp: number;
    /** 베이트릴 감기 부하 배율(직결 구동 — 같은 기어비라도 덜 힘들다) */
    baitWindMult: number;
    /** 드랙 미끄럼 1kg당 줄이 나가는 속도(m/s) · 상한 */
    slipMpsPerKg: number;
    slipMaxMps: number;
    /** 드랙이 미끄러지는 동안 감기 손실(0~1 — 1이면 감아도 스풀이 헛돌아 거리가 줄지 않는다 · 371(6) 0.85 → 1) */
    slipReelCut: number;
    /** 371(6) 드랙이 미끄러지는 동안 감으면 원줄이 꼬여 닳는다 — 초당 마모(0 ~ 1 눈금 · 「쓸림」 0.2) */
    twistWearPerSec: number;
    /** 감는 중 하중(reelLoadKg)에 기어 배율을 몇 제곱으로 곱하나 — 하이기어는 감을 때 더 당긴다 */
    gearLoadExp: number;
  };
  /**
   * 물때 흐름 × 어종 × 장르 (205차 — TIDE_PHASE_STRATEGY_SPEC P1~P3 · 초기값은 설계 초안, 실플레이 조율 대기).
   * 소비: `simulation/TidePhaseStrategy.ts`.
   */
  tidePhase: {
    /** 동해 물때 효과 계수(어종 선호 · 대물 · 수위 · 해루질 창) — 조차 30cm 남짓 */
    eastSeaK: number;
    /** 동해 물살 세기 계수(장르 조건의 flow01) */
    eastSeaFlowK: number;
    /** 어종 단계 선호 전체 세기(1 = 표 그대로) */
    speciesScale: number;
    /** 어종 단계 대물 가중 전체 세기 */
    sizeScale: number;
    /** 찌 — 물 약할 때 밑밥 1회 투척당 쌓이는 양 · 상한 */
    chumBankPerThrow: number;
    chumBankMax: number;
    /** 찌 — 흐름이 붙을 때 저장량 1당 동조 가산 · 초당 소진 */
    chumBankSyncBonus: number;
    chumBankDecayPerSec: number;
    /** 찌 — 물살 1당 밑밥 수평 동조 폭 증가(띠) */
    chumBandPerFlow: number;
    /** 원투 — 봉돌이 구르기 시작하는 물살 · 기준 봉돌 무게(g — 25호 ≈ 94g) */
    surfRollFlow: number;
    surfSinkerMinG: number;
    /** 원투 — 구를 때 입질 · 밑걸림 배율 · 하류로 끌리는 속도(m/s) */
    surfRollBite: number;
    surfRollSnag: number;
    surfRollDriftMps: number;
    /** 원투 — 초들물·초날물 입질 배율(냄새 확산) */
    surfEarlyBite: number;
    /** 루어 — 물살이 이 이상이면 에기·바닥 웜이 바닥을 못 지킨다 */
    lureFlowHigh: number;
    /** 구멍치기 — 간조 · 만조 입질 배율 */
    holeLow: number;
    holeHigh: number;
    /** 해루질 — 간조 시간창 발견·성공 가산 */
    forageWindowBonus: number;
    /** 통발 — 평균 물살에 따른 어획 폭(0.3 = 0.85~1.15) */
    trapFlowSpan: number;
  };
  /** 구멍치기(테트라포드·사석 틈) — 149차. 캐스팅이 아니라 발밑 구멍에 수직으로 내리는 조법 */
  hole: {
    /** 연안 수심 대비 구멍 깊이 배율 — 테트라포드(블록이 겹쳐 수직 굴이 생긴다) */
    depthMultTetrapod: number;
    /** 사석(완만한 사면) */
    depthMultRiprap: number;
    /** 구멍별 깊이 편차 (±m) */
    depthVarianceM: number;
    /** 만조(조위 1)일 때 더해지는 깊이(m) */
    tideDepthM: number;
    /** 구멍 깊이 하한/상한(m) */
    minDepthM: number;
    maxDepthM: number;
    /** 수면 거리(m) — 발밑 */
    distanceM: number;
    distanceVarianceM: number;
    /** 밑걸림 배율 — 블록 틈이라 기본이 높다 */
    snagMultTetrapod: number;
    snagMultRiprap: number;
    /** 잔잔할 때 발 디딤 미끄러짐 확률 */
    slipChanceTetrapod: number;
    slipChanceRiprap: number;
    /** 이 파고(m)를 넘으면 블록이 젖어 미끄러짐이 오른다 */
    slipWaveM: number;
    /** 초과 파고 1m당 미끄러짐 가산 */
    slipWaveSlope: number;
    /** 이 가격(원)을 넘는 낚싯대면 "저가 장비를 쓰라"고 안내한다 */
    budgetRodPriceWon: number;
    /** 구멍 위 좌클릭 — 이보다 짧게 떼면 구멍치기, 길면 캐스팅 차지 (ms) */
    tapMs: number;
    /** 381 B 구멍 안 출렁임 — 파고 1m당 물높이 진폭(m) · 진폭 상한(m) */
    surgePerWaveM: number;
    surgeMaxM: number;
    /** 381 B 출렁임 주기(초) = 기본 + 파고 1m당 */
    surgePeriodBaseS: number;
    surgePeriodPerWaveS: number;
  };
  /** 플레이어 레벨 경험치 소스 (124차 — PROGRESSION_SURVIVAL_SPEC §1-3. 손질 숙련 XP와 별개) */
  xp: {
    /** 어획 기본 XP — 어종 희귀도(FishRarity)별 */
    rarityCommon: number;
    rarityUncommon: number;
    rarityRare: number;
    rarityEpic: number;
    rarityLegendary: number;
    /** 체장계수 하한/상한 (개체 길이 ÷ 어종 평균 길이 클램프) */
    sizeFactorMin: number;
    sizeFactorMax: number;
    /** 첫 포획(도감 신규) 배율 */
    firstDiscoveryMult: number;
    /** 활동 기본 XP — 등급/품질 계수는 호출부 mult로 곱 */
    butcherBase: number;
    sashimiBase: number;
    forageBase: number;
    craftBase: number;
    cookBase: number;
    /** 준법 방생(금지체장·금어기 자동 방생) = 어획 XP × 이 배율 */
    lawfulReleaseMult: number;
  };
  /**
   * 324차 — 가방 무게와 과적 4단계(사용자 지정). 든 것 전부(가방 · 착용 · 쿨러 속 고기)의 무게로 단계를 정한다.
   *  1단계 = `freeKg` 이하(평소와 같다) · 2단계 = 그 위(걷기 · 달리기가 느려지고 탈것을 못 탄다 · 허기 · 수분 · 피로가 더 든다) ·
   *  3단계 = `heavyKg` 위(훨씬 심하다 · 달리지 못한다) · 4단계 = `maxKg` 위(제자리에서 움직이지 못한다).
   *  단계 사이 값은 선형으로 잇는다 — 41kg와 54kg가 같지 않다.
   */
  encumbrance: {
    /** 단계 경계(kg) — 이 무게를 「넘으면」 다음 단계다 */
    freeKg: number; heavyKg: number; maxKg: number;
    /** 걷기 속도 배율 — `heavyKg`에서의 값 · `maxKg`에서의 값(그 사이는 선형) */
    moveAtHeavy: number; moveAtMax: number;
    /** 달리기 가산분(달리기 배율 − 1) 가운데 `heavyKg`에서 남는 비율 — 3단계부터는 달리지 못한다 */
    runBonusAtHeavy: number;
    /** 소모 배율 [허기, 수분, 피로] — `heavyKg`에서의 값 · `maxKg`에서의 값 */
    drainAtHeavy: [number, number, number];
    drainAtMax: [number, number, number];
    /** 큰 고기를 집으로 보내는 용달 값 — 기본 + kg당 */
    haulBaseWon: number; haulPerKgWon: number;
  };
  /** 생존 지표 — 허기·수분·피로 (125차 — SPEC §4. 드레인은 **활동 시간** 기준, 오프라인 정지) */
  vitals: {
    /** 활동별 시간 드레인 (활동 1시간당 %) — [허기, 수분, 피로] */
    drainIdle: [number, number, number];
    drainSit: [number, number, number];
    drainWalk: [number, number, number];
    drainRun: [number, number, number];
    drainBike: [number, number, number];
    drainForage: [number, number, number];
    /** 행동 1회 비용 — [허기, 수분, 피로] */
    costCast: [number, number, number];
    costFightWin: [number, number, number];
    costFightLose: [number, number, number];
    costButcher: [number, number, number];
    costSashimi: [number, number, number];
    costTravel: [number, number, number];
    costCraft: [number, number, number];
    costCook: [number, number, number];
    /** 임계 — 허기·수분이 이 % 미만이면 이동 감속·피로 가중 */
    lowPct: number;
    lowMovePenalty: number;
    lowFatigueMult: number;
    /** 허기 또는 수분 0% 시 HP 감소(분당) */
    zeroHpPerMin: number;
    /** 온도 계수 — 체감 이 온도 이상이면 수분 드레인 ×hot / 이하면 허기 ×cold */
    hotC: number;
    hotHydrationMult: number;
    coldC: number;
    coldHungerMult: number;
    /** 추위 내성(life_cold) 랭크당 저온 경계 완충(℃) */
    coldResistBufferC: number;
    /** 수면(침대) 회복 — 피로 목표치·HP 회복 비율·허기/수분 소모 */
    sleepFatigueTo: number;
    sleepHpPct: number;
    sleepHungerCost: number;
    sleepHydrationCost: number;
    /**
     * 달리기 (144차) — Shift 홀드 이동 배율. 걷기 대비이며 자전거(×2)보다 낮게 둔다
     * (탈것의 우위를 지키기 위함 — 달리기가 자전거를 대체하면 자전거 스킬 계통이 죽는다).
     */
    runSpeedMult: number;
    /**
     * 337차 — 지도가 2배(타일 64px)일 때 걷는 속도 배율. 같은 길이 화면에서 두 배라 그대로 두면 걷는 시간이 2배다.
     * 2배로 다 메우면 화면에서 너무 빨라 보여 그 사이 값으로 둔다(달리기 · 자전거 배율은 이 위에 곱해진다).
     */
    bigMapWalkMult: number;
    /** 피로도가 이 % 이상이면 달릴 수 없다(숨이 차서 걷기로 강등) */
    runFatigueGatePct: number;
    /** 허기·수분 임계(lowPct) 미만이면 달리기 금지 */
    runBlockWhenLow: boolean;
  };
  /** 상태이상 (125차 — SPEC §5. 시간은 활동 시간 기준 분) */
  /** 제작·구급품 (129차 P7) */
  craft: {
    /** 222차 — 실패 시 재료 하나하나를 잃을 확률(못 잃은 것은 돌려받는다) */
    failLossChance: number;
    /** 222차 — 작업대 제작이 접속하지 않은 동안 이어지는 최대 시간(시) */
    benchOfflineCapH: number;
    /** 222차 — 취소 시 지금 1개 진행이 이 몫 이하면 재료 전부 돌려받음 */
    cancelFullUpTo: number;
    /** 222차 — 이 몫 이하면 절반(그 위는 전부 잃음) */
    cancelHalfUpTo: number;
    /** 222차 — 품질 기본 확률(좋음 · 훌륭함) */
    qualityGood: number;
    qualityGreat: number;
    /** 222차 — 분야 숙련 품질 몫 상한 */
    qualityBonusCap: number;
    /** 222차 — 분야 숙련 1레벨당 성공 배수 · 시간 단축 · 품질 몫 */
    masterySuccessPerLv: number;
    masteryTimePerLv: number;
    masteryQualityPerLv: number;
    /** 222차 — 실패해도 쌓이는 분야 숙련 몫 */
    masteryFailShare: number;
    /** 222차 — 손 상태: 피로 문턱(0~1) · 각 깎임 */
    handFatigueAt: number;
    handFatiguePenalty: number;
    handInjuryPenalty: number;
    handIllPenalty: number;
    handDrunkPenalty: number;
    /** 223차 — 도면 최소 레벨보다 10 높을 때마다 성공 배수 몫 · 상한 */
    levelBonusPer10: number;
    levelBonusCap: number;
    /** 223차 — 분해: 도면 재료 1단위를 돌려받는 확률(산출 수로 나눈다) */
    scrapReturn: number;
    /** 223차 — 분해로 도면을 깨칠 확률에 손재주 1점마다 더하는 몫 · 상한 */
    scrapLearnPerDex: number;
    scrapLearnCap: number;
    /** 상비약 1개가 앞당기는 자연치유 시간(활동 분) */
    medicineShortenMin: number;
    /** 붕대·부목 기본 재발 억제 — `life_firstaid`와 곱해진다 */
    medicRelapseMult: number;
    /** 고급 제작대 판매가(원) */
    workbenchPrice: number;
    /** 병원 진료비(원) — 이상고열·독감·생물중독 처치 */
    hospitalFee: number;
  };
  status: {
    /** 진행 체인(오한→감기→독감 등) 판정 주기(활동 분) */
    progressRollMin: number;
    /** 주기당 진행 확률 */
    progressChance: number;
    /** 자연 치유 소요(활동 분) — 식중독 등 자연치유 대상 */
    selfHealMin: number;
    /** 치료 후 재발 확률 — 출혈 / 골절 */
    relapseBleed: number;
    relapseFracture: number;
    /** 이상고열 퇴원 후 '회복기' 지속(활동 분) */
    recoveryMin: number;
    /** 탈진 해제에 필요한 허기·수분 하한(%) */
    exhaustClearPct: number;
    /**
     * 188차 — 오한 발생(저온·비 노출). 시간당 발생률(활동 시간)이며 틱마다 1 − e^(−rate·h)로 굴린다.
     * 체감온도가 `chillColdC` 이하면 `chillColdPerHour`, 비·눈이 오고 `chillRainC` 이하면 `chillRainPerHour`를
     * 더한다. 영하면 ×`chillFreezeMult`. 상의·하의·모자·장갑 착용 1벌당 `chillLayerCut`씩 깎는다(최대 3벌).
     */
    chillColdC: number;
    chillRainC: number;
    chillColdPerHour: number;
    chillRainPerHour: number;
    chillFreezeMult: number;
    chillLayerCut: number;
    /** 보온 — 불을 쬐거나 자고 나면 이 활동 시간(분) 동안 오한이 들지 않는다 */
    warmBuffMin: number;
    /** 식중독이 걸릴 때 설사가 함께 올 확률 (정의표 `spawns`) */
    spawnChance: number;
  };
  /**
   * 날씨 → 캐스팅·채비 (127차 — 사용자 지시 3건).
   * 바람은 `calmMs` **초과분만** 작동하고, 스킬 보정은 바람 몫에만·`windCompCap`까지만 먹는다.
   */
  /**
   * 378차(입질 감사 F08) — 바위 아닌 바닥(모래 · 진흙) 지형 적합(`softBottomFit`). 초기값은 근사 — 실플레이로 조율한다.
   */
  bottom: {
    /** 그 바닥을 둘째 이후로 적은 종(모래 · 진흙 둘 다 사는 종의 덜 좋아하는 쪽) */
    secondFit: number;
    /** 다른 무른 바닥에서만 사는 종(진흙 바닥의 모래 종 · 모래 바닥의 진흙 종) */
    otherSoftFit: number;
  },
  /**
   * 289차 — 어종 존재 가중(`rules/SpeciesPresence.ts`) — 바다 × 계절 × 수온. 사용자 결정 D1 「아예 0이 아니라 드물게」.
   * 초기값은 근사(mockup) — 실플레이로 조율한다.
   */
  presence: {
    /** 제철 앞뒤 한 달의 계절 가중 */
    seasonAdjacent: number;
    /** 제철이 아닌 달의 계절 가중 */
    seasonOff: number;
    /** 적수온 밖으로 이만큼(℃) 벗어나면 수온 가중이 하한에 닿는다 */
    tempSpanC: number;
    /** 수온 가중 하한 */
    tempFloor: number;
    /** 바다 가중 하한(그 바다에 거의 없는 어종도 이만큼은 — 「드물게」) */
    seaFloor: number;
    /** 존재 가중 전체 하한 */
    minPresence: number;
    /** 진행 중인 이야기가 찾는 어종의 하한(그 자리에서도 아주 드물지는 않게) */
    storyFloor: number;
    /** 입질 빈도에 거는 몫 — 후보 존재 가중의 평균을 이 지수로 누른다(0 = 빈도 무관 · 1 = 그대로) */
    rateExponent: number;
    /** 이 비율(존재 가중 후 / 전) 이상이면 빈도를 깎지 않는다 — 제철 · 맞는 바다는 288차까지와 같은 빈도(실측 분포 상위 약 30%) */
    rateRef: number;
    /** 입질 빈도 배율 하한 */
    rateFloor: number;
  };
  castWeather: {
    /** 이 풍속(m/s) 이하는 아무 영향 없음 */
    calmMs: number;
    /** 맞바람 초과 1m/s당 비거리 감소율 */
    distPerMs: number;
    /** 뒷바람 초과 1m/s당 비거리 증가율 */
    tailGain: number;
    /** 비거리 배율 하한 */
    distMultMin: number;
    /** 초과 1m/s당 산포 반경 증가율 (옆바람일수록 큼) */
    scatterPerMs: number;
    /** 산포 배율 상한 */
    scatterMultMax: number;
    /** 초과 1m/s당 착수점 밀림 (캐스팅 거리 대비 비율) */
    driftPerMs: number;
    /** 밀림 비율 상한 */
    driftMax: number;
    /** 바람 보정 스킬(`wind_comp`) 상한 — "아주 미비한 정도" 유지 장치 */
    windCompCap: number;
    /** 기본 산포 반경 (거리 대비 비율 — 무스킬·무풍) */
    baseScatter: number;
    /** 강수 강도 1일 때 조류 세기 가산 */
    rainCurrentGain: number;
    /** 강수 강도 1일 때 밑걸림·채비 손실 가산 */
    rainSnagGain: number;
    /** 강수 강도 1일 때 산포 가산 */
    rainScatterGain: number;
    /**
     * 289차 — 풍랑 통제(사용자 결정 D4): 이 파고(m) 이상이면 방파제 · 갯바위 낚시를 막는다(풍랑주의보 기준 3m).
     * 해루질은 `forage.maxWaveM`(더 낮다 — 물에 들어간다).
     */
    closeWaveM: number;
    /** 289차 — 이 풍속(m/s) 이상이면 낚시를 막는다(풍랑주의보 기준 14m/s) */
    closeWindMps: number;
  };
  /**
   * 기절·사망 (§6 — P4). 기본값은 v2 완화 프리셋.
   * **하드코어 프리셋**(원안): `deathCoinLossRate 0.8` · `deathDropInventory 1`.
   * 창고·냉장고 보관분은 어떤 프리셋에서도 안전하다.
   */
  collapse: {
    /** 비네트 암전 시간(ms) */
    dimMs: number;
    /** 쓰러진 뒤 팝업이 뜨기까지(ms) */
    popupDelayMs: number;
    /** 기상 시 피로도를 여기까지만 되돌린다(%) — 연속 기절 루프 방지 안전거리 */
    faintFatiguePct: number;
    /** 사망 시 재화 상실 비율 */
    deathCoinLossRate: number;
    /** 1이면 인벤토리 전량 상실 (하드코어) */
    deathDropInventory: number;
    /** 부활 시 HP(%) */
    deathReviveHpPct: number;
    /** 부활 시 허기·수분(%) */
    deathReviveVitalsPct: number;
  };
  // ── 134차 스토리·퀘스트 (STORY_SPEC_v3 §14-5) ──
  story: {
    /** Ch1 실습생 기한(일) — D-180 */
    ch1DeadlineDays: number;
    /**
     * 기한 초과 시 비용(원) — 실습 재신청·숙소 임대료.
     * ⚠ **현재 배선되지 않는다.** 147차에 기한 초과 벌칙을 **평판 감점**으로 정했다(사용자 결정) —
     * M1-06~M1-11 구간은 현금이 품삯뿐이라 재화를 빼앗으면 회복 불가능한 상태가 만들어진다.
     * 하드코어 프리셋을 만들 때 쓸 자리로 남겨 둔다.
     */
    missCostKrw: number;
    /** 기한을 넘긴 하루마다 깎이는 항구 평판 (147차 — 재화 대신 이걸로 벌한다) */
    missRepPerDay: number;
    /** 총회 기본 찬성률 (평판 0일 때) — 부결은 없다(진행 보장). 찬성률만 달라진다 */
    meetingBaseYes: number;
    /** 항구 평판 1점당 찬성률 가산 */
    meetingRepSlope: number;
    /** 1 = 숙련자용 상세 안내 생략 */
    skipVerbose: number;
  };
  /**
   * 정기 지출(유지비) — 171차. 시계는 **인게임 일자**(StoryStore.day)다.
   * 자격 비용이 1회성이라 취득 이후 돈 쓸 일이 사라지던 구조를 되풀이 지출로 바꾼다.
   */
  upkeep: {
    /** 자격 갱신료 = 취득가 × 이 비율 (500원 단위 반올림) */
    renewFeeRate: number;
    /** 갱신료 하한(원) — 싸게 딴 자격도 유지에는 값이 든다 */
    renewFeeFloorKrw: number;
    /** 기본 갱신 주기(게임 일수) */
    renewIntervalDays: number;
    /** 납부 알림을 띄우기 시작하는 잔여 일수 */
    warnDays: number;
    /** 연체 1건당 하루에 깎이는 항구 평판 */
    overdueRepPerDay: number;
    /** 하루 감점 상한 — 여러 건이 밀려도 여기서 멈춘다 */
    overdueRepCap: number;
    /** 자격 갱신 연체 중 단속 적발 확률 배수 */
    overdueEnforceMult: number;
    /** 수협 조합비(원) / 주기(일) */
    coopDuesKrw: number;
    coopDuesDays: number;
    /** 조합비 납부 중일 때 위판 수수료 할인폭(비율 — 0.005 = 0.5%p) */
    coopDuesFeeCut: number;
    /** 선박 보험·정기검사·계류비(원) / 주기(일) */
    vesselUpkeepKrw: number;
    vesselUpkeepDays: number;
    /** 식품위생 정기 점검료(원) / 주기(일) */
    hygieneFeeKrw: number;
    hygieneDays: number;
    /** 점검 불합격 시 재검사료(원) */
    hygieneRetestKrw: number;
    /** 어장 행사료(원) — 계원 / 외부인 (채취 1회당) */
    groundFeeMemberKrw: number;
    groundFeeOutsiderKrw: number;
    /**
     * 236차 — 수경 재배기 전기료(원 · 대당) / 주기(일). 가정용 식물재배기(LG 틔운 오브제 월 42.5kWh 공식 표기) ×
     * 주택용 1단계 120원 + 기후환경 9원 + 연료비조정 5원 → 부가세 10% · 전력기금 2.7% = 약 6,400원 → 6,500원.
     */
    hydroPowerKrw: number;
    hydroPowerDays: number;
    /** 412 — 보관 수조 전기료(원 · 대당). 450W 냉각기가 하루 절반을 돈다고 어림한 한 달 약 160kWh × 재배기 단가. 주기는 재배기와 한 고지서 */
    tankPowerKrw: number;
    /**
     * 236차 — 농지 사용료(원 · 빌린 구획당) / 주기(일). 서울시 「동행서울 친환경농장」(2025) 1구획 16.5㎡
     * (배수로 빼면 경작 약 12㎡ = 게임 한 구획 4×3칸) 한 철(4~11월) 임차료 4~7만 원 → 달로 나눠 약 5,000원.
     */
    farmRentKrw: number;
    farmRentDays: number;
  };
  /** 413 — 주민 반응(가안 — 실플레이로 맞춘다). 날은 잠으로 센다 */
  townNews: {
    /** 이만큼 자고 나면 식는다 · 한 지역에 남는 장수 */
    coolSleeps: number; maxPerRegion: number;
    /** 413(2) 그날의 인사(꽝 친 날 · 오랜만)가 식는 잠 · 이만큼 비우면 오랜만 · 이만큼 던지고 못 낚으면 꽝 */
    softCoolSleeps: number; longAwaySleeps: number; blankCasts: number;
    /** 413(2) 부탁 — 끝난 뒤 쉬는 잠 · 내기 기한(잠) · 재고 놓아주기 마릿수 · 기한(잠) · 바다 평판 */
    askRestSleeps: number; betSleeps: number; surveyCount: number; surveySleeps: number; surveySeaRep: number;
    /** 지나가는 말 — 들어선 뒤 첫 마디까지(초) · 사이(초) · 한 번 들를 때 많아야 · 들리는 거리(px) */
    streetFirstSec: number; streetGapSec: number; streetMax: number; streetHearPx: number;
    /** 큰 고기를 들어 보이는 시간(초) */
    bigHoldSec: number;
  };
  /** 412 — 보관 수조의 하루(가안 — 실플레이로 맞춘다) */
  liveTank: {
    /** 한 집에 놓을 수 있는 대수 */
    maxPerHouse: number;
    /** 넣을 수 있는 가장 낮은 기력 · 첫 밤이 안전한 기력 · 모자란 기력 1마다 죽을 확률 */
    minVigor: number; safeVigor: number; riskPerVigor: number;
    /** 하루에 돌아오는 기력 · 전기가 끊긴 날 빠지는 기력 */
    recoverPerDay: number; darkPerDay: number;
    /** 살이 그대로인 날 · 그 뒤 하루에 빠지는 몫 · 많아야 */
    fleshGraceDays: number; fleshLossPerDay: number; fleshLossMax: number;
  };
  rep: {
    harborMax: number;
    seaMin: number;
    seaMax: number;
    /** 바다 평판 변동 */
    seaReleaseUndersize: number;
    seaRescue: number;
    seaIllegalKeep: number;
    seaRestrictedEntry: number;
    seaVillageFisheryViolation: number;
    /** 항구 신뢰 변동 */
    harborCommunityWork: number;
    harborFreeDelivery: number;
    harborAbandonedRequest: number;
    /** 단속에 걸렸을 때 일하는 항구의 신뢰 변동(바다 평판은 `seaVillageFisheryViolation`) */
    harborEnforcementCaught: number;
  };
  law: {
    /**
     * 낚싯대 어획물 판매 금지(§3-1 LAW_SELL_ROD) 강제 단계 — 135차에 3단계로 재정의.
     *  - `0` 끔: 판정은 툴팁으로만, 판매는 허용(구 현행).
     *  - `1` 항상: 게임 시작부터 차단.
     *  - `2` **법을 배운 뒤부터**(기본): Ch1 M1-06 「팔 수 없는 물고기」를 끝낸 세이브에만 적용한다.
     *
     * ⚖ 왜 2가 기본인가 — ① 규칙을 **가르치기 전에 벌하지 않는다**(M1-06이 바로 그 교육 퀘스트)
     *   ② 스토리를 진행하지 않은 구세이브·테스터 빌드는 현행 그대로라 회귀가 0이다
     *   ③ M1-02에서 이미 품삯(DAY_JOBS)이 열려 있어 그 시점엔 대체 수입원이 존재한다.
     */
    enforceRodSell: number;
    /**
     * 단속 벌금 — 위반 종류마다 「기본 금액 · 가진 돈 비율 · 한도」 (2026-10-08 사용자 지시 · **mockup — 실플레이 조율 대기**).
     *
     *   벌금 = min(한도, max(기본 금액, 가진 돈 × 비율))
     *
     * 낼 돈이 모자라면 호출부가 파산으로 잇는다(여기서는 금액만 정한다). 종류는 실제 법의 벌칙 등급을 따른다.
     *  - `ordinance`  조례 위반 채취 · 포획 — 어촌계 어장 보호종, 산란기 도루묵 통발. 실제 법 「1천만 원 이하 벌금」.
     *  - `sizeSeason` 금어기 · 금지체장 위반 — 실제 법 「과태료 80만 원」(정액). ⚠ 지금은 잡는 즉시 자동 방생이라 **적발 지점이 없다**.
     *  - `unlicensed` 무허가 조업(어업인) — 실제 법 「3천만 원 이하 벌금」. ⚠ 지금은 설치 · 판매가 막힐 뿐 **적발 지점이 없다**.
     *  - `restricted` 출입통제 구역 진입(373 D — 방파제 테트라포드 위) — 어촌·어항법 「과태료 100만 원 이하」.
     */
    fines: Record<ViolationKind, FineRule>;
    /**
     * 재범 가중 — 바다 평판이 바닥(`rep.seaMin`)일 때 적발 확률에 곱하는 배수.
     * 평판 0 이상이면 1배, 0 아래로 내려갈수록 이 값까지 곧게 오른다(`enforcementRepeatMult`).
     */
    repeatMaxMult: number;
  };
  /**
   * 스풀·베일 (136차) — 전유동/흘림 낚시와 "줄 주기"의 물리 상수.
   * 방출 = (하중 − 스풀 저항) × gain. 베일 개방(R) 시 저항이 사라져 조류·무게만큼 나간다.
   */
  spool: {
    /** 베일 개방 시 스풀 관성·마찰 (kg) — 이 이하 하중이면 자연 방출만 */
    openFrictionKg: number;
    /** 초과 하중 1kg당 방출 속도 (m/s) */
    payoutGainMpsPerKg: number;
    /** 방출 속도 상한 (m/s) */
    maxPayoutMps: number;
    /** 하중이 없어도 채비 무게로 흘러나가는 최소 방출 (m/s) */
    idlePayoutMps: number;
    /** 드랙 슬립(베일 닫힘) — 초과 하중 1kg당 방출 (m/s) */
    dragSlipMpsPerKg: number;
    /** 베일 휨 고장 — 닫아도 새어 나가는 속도 (m/s) */
    bailLeakMps: number;
    /** 조류 1m/s당 하중 (kg) */
    curPullK: number;
    /** 풍속 1m/s당 하중 (kg) — 수면 위 원줄 길이에 비례해 가중 */
    windPullK: number;
    /** 채비 무게 중 원줄에 걸리는 비율 */
    weightPullFrac: number;
    /** 스풀 원줄 총량 (m) */
    maxLineM: number;
    /** 회수 하한 (m) — 로드팁 코앞 */
    minLineM: number;
    /** 착수 직후 여유줄 (m) */
    castSlackM: number;
    /** 여유줄 상한 (m) — 넘겨 내주면 방출이 막히고 백래시(원줄 꼬임) 신호가 뜬다 */
    maxSlackM: number;
    /** 팽팽 → 호 투영 추종 속도 (1/s) — 클수록 즉각적으로 끌려온다 */
    tautFollowRate: number;
    /** 파이팅 중 스풀 개방 시 요구 장력 배수 (줄을 내주면 하중이 실리지 않는다) */
    fightOpenLoadMult: number;
    /** 파이팅 중 스풀 개방 시 도주 전진 배수 */
    fightRunBonus: number;
  };
  /**
   * 위판(경매) — 147차. 플레이어는 **파는 쪽**이다(구매자 측 `placeBid` 계통과 별개).
   * 수수료율만 평판이 정하고, **낙찰가에는 평판을 걸지 않는다** —
   * 상점·낚시 같은 자유 콘텐츠에 평판을 거는 것은 금지(S22 §13 자유 플레이 보장).
   * 초기값은 mockup — F8 실플레이 조율 대기.
   */
  auction: {
    /** 위판 수수료 기본율 (평판 0 기준) */
    feeRateBase: number;
    /** 수수료 하한 — 평판이 아무리 높아도 이 아래로는 안 내려간다 */
    feeRateMin: number;
    /** 항구 평판 1점당 수수료 감소폭 — 평판은 **0~100 스케일**(`ReputationState.harbor`) */
    feeRepSlope: number;
    /** 로트 하나에 배정되는 호가 시간 (초) */
    callSecPerLot: number;
    /** 응찰 판정 간격 (초) */
    bidTickSec: number;
    /** 응찰 1회당 호가 상승폭 (원/kg) */
    bidStepWon: number;
    /** 시작가 = 기준가 × 등급배수 × 이 값 */
    startFrac: number;
    /** 중매인 응찰 한도 하한 배수 (기준가 × 등급배수 대비) */
    npcMaxLow: number;
    /** 중매인 응찰 한도 상한 배수 */
    npcMaxHigh: number;
    /** 위판 규격 상자에 담았을 때 응찰 한도 보정 */
    crateBonus: number;
    /** 낙찰 확정 후 다음 로트까지의 연출 유예 (초) */
    hammerHoldSec: number;
  };
  /** 일용직(품삯) — 135차 */
  job: {
    /** 품삯 배율 (경제 밸런스 조절용) */
    wageMult: number;
    /** 피로·허기·수분 소모 배율 */
    costMult: number;
    /** 일하기 최소 여력 — 피로가 이 값 이상이면 거절(탈진 방지) */
    fatigueLimit: number;
    /** 388차 — 운반 일감: 이 길이(칸) 안은 가까운 자리(배율 1 · 녹지 않음) */
    deliveryNearTiles: number;
    /** 388차 — 가까운 자리를 넘는 한 칸마다 붙는 품삯 배율 */
    deliveryMultPerTile: number;
    /** 388차 — 먼 자리 품삯 배율 상한 */
    deliveryMaxMult: number;
    /** 388차 — 걷는 빠르기(칸/초 — 속초 2배 지도 실측 294px/s ÷ 64) — 얼음이 버티는 시간 = 걸어서 걸리는 시간 × meltSlack */
    walkTilesPerSec: number;
    /** 388차 — 얼음이 버티는 여유 배수(쉬지 않고 가면 녹지 않는다) */
    meltSlack: number;
    /** 388차 — 다 녹아도 받는 품삯 비율(바닥) */
    meltWageFloor: number;
  };
  /**
   * NPC 우호도 (140차) — −1 ~ 0(기본) ~ +1. 서브 퀘 발주·보상·품삯에만 걸고
   * 메인은 재화 배율 ±band 안에서만 움직인다(메인 스트림 불침범).
   */
  affinity: {
    /** 이 값 미만이면 서브 퀘 발주를 거절한다 */
    subGateMin: number;
    /** 서브 보상(재화·XP) 배율 — 티어별 */
    rewardHostile: number;
    rewardCold: number;
    rewardWarm: number;
    rewardClose: number;
    /** 메인 재화 보상 배율 밴드 — 1 ± band */
    mainCoinBand: number;
    /** 품삯 배율 기울기 — ×(1 + slope × 우호도) */
    jobWageSlope: number;
    /** 퀘 완료 시 발주 NPC 우호도 상승 */
    onSubComplete: number;
    onMainComplete: number;
    /** 발주 톤 3종 — 무뚝뚝 / 솔직 / 너스레 */
    toneBlunt: number;
    toneHonest: number;
    toneJoke: number;
  };
  /** 숙련도 (140차) — 행위 XP 배율 */
  proficiency: {
    xpMult: number;
  };
  inventory: {
    /** dev 모드 탭당 슬롯 수 (= 현행 5×5) */
    devSlotsPerTab: number;
    /** 가방 미착용 주머니 */
    baseCols: number;
    baseRows: number;
  };
  // ── 데이터 테이블 (balance, 슬라이더 대상 아님) ──
  /** 어종 id → 피로 스태미나 base */
  fatigueStaminaBase: Record<string, number>;
  /** 어종 id → 살수율 */
  yieldBaseRate: Record<string, number>;
  /** 어종 id → 슬라이스 기준 g */
  yieldSliceGram: Record<string, number>;
  knifeToolFactor: Record<'utility' | 'sashimi' | 'yanagiba', number>;
  yieldSkill: { base: number; perLevel: number; accuracyWeight: number };
  freshnessFactor: Record<'live' | 'chilled' | 'frozen' | 'spoiled', number>;
}

// ────────────────────────────────────────────────────────────
// 기본값
// ────────────────────────────────────────────────────────────
export const TUNING: TuningConfig = {
  retrieve: {
    anchorYRatio: 0.70, growFactor: 2.0, castScaleMin: 0.72,
    durationHintMs: 1200, mainLineWidth: 1.4, mainLineAlphaFactor: 0.5,
    shadowAlphaFar: 0.15, shadowAlphaNear: 0.90,
    sinkCameoMs: 800, sinkCameoDescentPx: 14, forwardCurrentScaleK: 0.0,
  },
  seabed: { rigClearanceM: 0.15, followRiseMps: 3.0 },
  zone: { sinkMultCap: 1.6 },
  float: { biteDipS1M: 0.06, biteDipS2M: 0.14, biteDipS3M: 0.40, biteFadeSpanPx: 26 },
  subfloat: { buoyancyDepthM: 0.8, appearFrom: 0.90 },
  // 밑밥 확산 rev2 — 8초 수명·조류 감쇠 침강·속도벡터 정렬 타원·지형 코팅.
  // 종류별 기본 침강(baseSink 역할)은 chumTypes.sinkRate가 담당 (강조류=경단 전략 유지).
  // 405 — 3D로 옮기며 실제에 가깝게(사용자 결정 「실제에 가깝게」): 한 주걱 구름이 약 90초 남아 흐름 따라 띠로 퍼지고,
  //   바닥에 닿으면 20초 깔린다. 옛 8초 · 0.5 ~ 1.5m/s는 2D 화면에 맞춘 값이었다(구름이 금방 사라졌다).
  chum: {
    lifetimeMs: 90000, alphaStart: 0.9, alphaCurvePow: 1.4,
    minSinkMps: 0.05, currentSinkDamp: 0.5, currentRefMps: 0.5,
    rMajor0: 0.3, rMinor0: 0.3, spreadMajorMps: 0.04, spreadMinorMps: 0.02,
    rMinorMaxM: 1.6, elongK: 0.12, tiltMaxDeg: 72,
    coatMs: 20000, coatClearanceM: 0.10, bottomSyncBonus: 0.20,
  },
  frontSplash: { seepFadeMs: 1800, leanK: 0.4 },
  // predictGhost 기본 off — 드리프트 경로 예측선은 표시하지 않고, 수평뷰 조류 방향을
  // 보고 감으로 리드를 잡는 플레이를 유도한다 (피드백 ④. dev 튜닝 패널에서 재활성 가능)
  chumThrow: { pointCount: 13, predictGhost: false, cloudBaseR: 6 },
  chumSync: { depthSigmaM: 0.8, horizSigmaM: 1.2, currentDWeight: 0.6, syncToBiteMul: 1.0 },
  // 405 — 가라앉는 빠르기(추정 — 5m 수심까지 파우더 약 30초 · 압맥 약 15초 · 고비중 약 10초)
  chumTypes: {
    powder: { sinkRate: 0.15, spreadGrow: 0.05, driftAffinity: 1.0 }, // 크릴/미세 집어제
    grain:  { sinkRate: 0.3, spreadGrow: 0.035, driftAffinity: 0.8 }, // 압맥·보리
    ball:   { sinkRate: 0.5, spreadGrow: 0.02, driftAffinity: 0.5 },  // 무거운 경단
  },
  fight: {
    sideLoadCoef: 0.85, steerRate: 2.6, maxLeanRad: 1.05,
    turnRate: 1.4, swimSpeed: 6.0,
    baseFatigue: 0.005, dragFatigue: 0.015, lateralFatigue: 0.020,
    lowStaminaRoll: 0.15, burstProbPerSec: 4.8,
    phaseRun: 0.65, phaseLull: 0.35, phaseSurge: 0.15,
    recoverRatePerSec: 0.02,
  },
  // ⚠ mockup 초기값 (116차) — 실플레이 조율 후 F8 스냅샷으로 확정. 근거: 25cm 감성돔(0.3kg)
  //   여 박기 순간 인장 0.8~1.5kg(체중 3~5배) · 1.2~1.5호 목줄(2.5~3kg)이면 여유 — 사용자 제공 문헌.
  // 133차 — 비만도. 감성돔 40cm 표준 953g 기준: 한겨울 알 밴 개체 ≈ 1.10배(1.05kg)
  lwr: {
    winterMonths: [11, 12, 1, 2],
    winterGain: 0.07, roeGain: 0.09, postSpawnLoss: 0.08,
    varianceSd: 0.05, minFactor: 0.82, maxFactor: 1.22,
  },
  fightPhys: {
    staticFrac: 0.35,
    // 301(2) — 참치류 5.0(P-0029): 방어류 5.5에 체급 보정(평균 체장 잿방어 95cm : 참다랑어 110cm — 근력 ∝ L² · 체중 ∝ L³) · 25.3kg 평균 개체 요구 장력 ≈ 134kg(잿방어 62kg의 2.2배)
    // 324 — 새치류 4.5: 참치류보다 순간 가속은 조금 낮고(긴 몸 · 뛰어오르며 힘을 흩는다) 러닝은 길다
    burst: { seabream: 4.0, amberjack: 5.5, tuna: 5.0, billfish: 4.5, mackerel: 3.0, rockfish: 2.5, flatfish: 2.0, seabass: 3.5, cephalopod: 1.5, other: 2.2 },
    // 324 — 체급 보정: 참치류 110cm(25kg) · 새치류 전장 170cm(약 25kg) · 방어류 120cm가 기준 — 그보다 크면 배수가 (기준/체장)^1.5로 준다.
    //   지수 1.5 = 합사 8호(72kg)가 100kg급 참다랑어의 시작 · 10~12호가 여유(실제 참다랑어 캐스팅 채비와 같은 급).
    //   1.0이면 180cm · 111kg에 합사 10호가 빠듯하고 200cm는 12호로도 못 올린다(패턴에 다 맞게 답해도 충격 파단).
    burstRefCm: { tuna: 110, billfish: 170, amberjack: 120 }, burstSizeExp: 1.5,
    subdueRefStamina: 17,   // 17 = 참다랑어 110cm(25kg)급 — 301(2)에 맞춘 그 체급까지는 대응만으로 제압된다(그대로)
    escapeRefStamina: 8, safeDragFrac: 0.8,   // 8 = 부시리 · 잿방어 95cm급 — 그 아래 고기는 그대로다
    // 324차 — 되살아남. 111kg 참다랑어(풀 40.5) = 두 번까지 · 한 번에 겨루기 약 12초 · 줄 20m 남짓
    secondWind: {
      minStamina: 17, perStamina: 12, maxCount: 3,
      chance: [0.9, 0.65, 0.4],
      atFracMin: 0.4, atFracMax: 0.8, minDistM: 15,
      recoverFrac: 0.07, bonusDrop: 30, decay: 0.75,
      warnSec: 0.8, patternSecMin: 2.4, patternSecMax: 3.6,
    },
    // 133차 — idle(유영) 부하 0.22 → 0.10. 구 값은 **감고만 있어도** 체중의 0.9배가 걸려
    //   1.8kg 감성돔이 1.5호 목줄(2.7kg)에 124%를 띄웠다(시뮬 랜딩 0/300).
    pullIdle: 0.10, pullDive: 1.0, pullLateral: 0.8, pullJump: 0.35,
    goodResponseMult: 0.6, badResponseMult: 1.35,
    counterSteerMult: 1.15, straightShockMult: 0.6,
    // reelLoadKg = 낚시인 자체 당김. 구 0.6은 1.5호 목줄의 22%를 상수로 먹었다 —
    //   소형어 슬랙 이탈은 132차 체급 게이트가 이미 막으므로 0.25로 낮춘다(133차).
    reelLoadMult: 1.10, reelLoadKg: 0.25, holdStiffMult: 1.1, slackMult: 0.7,
    dragCapFrac: 0.85, reelDragCapFrac: 0.97, shockBreakFrac: 2.8, shockDragRelief: 0.5, safeFloorFrac: 0.45,
    tensionRiseRate: 3.2, tensionFallRate: 2.6,
    slackHookOffBelow: 6, slackHookOffSec: 1.5, slackOpenGraceMult: 0.4,
    dragInTimeScale: 0.70,
    subdueReelRate: 5, subdueGoodRate: 13, subdueBadRate: 9,
    subdueDecay: 3, subdueDiveLoss: 10, subdueFatigueWeight: 0.7,
    firstPatternSec: 1.4, escapeFatigueFloor: 0.35,
    // 133차 — 체형 배수. burst는 어종군이 이미 크기를 담으므로 **체형이 군의 전제와 다를 때만**
    //   1을 벗어난다(갈치·붕장어 = 'other' 2.2 × 0.62 ≈ 1.4 — 가늘어 직선으로는 못 당긴다).
    form: {
      deepBody:   { burst: 1.0,  staticMult: 1.20, resist: 1.05, thrashHz: 0,   thrashAmp: 0,    hookOff: 1.0 },
      fusiform:   { burst: 1.0,  staticMult: 0.90, resist: 1.15, thrashHz: 0,   thrashAmp: 0,    hookOff: 1.0 },
      elongated:  { burst: 0.62, staticMult: 0.55, resist: 0.85, thrashHz: 1.2, thrashAmp: 0.45, hookOff: 1.45 },
      flat:       { burst: 0.80, staticMult: 1.90, resist: 1.10, thrashHz: 0,   thrashAmp: 0,    hookOff: 0.85 },
      globular:   { burst: 0.70, staticMult: 1.30, resist: 0.80, thrashHz: 0.5, thrashAmp: 0.18, hookOff: 0.95 },
      cephalopod: { burst: 0.90, staticMult: 1.00, resist: 0.75, thrashHz: 0.8, thrashAmp: 0.25, hookOff: 1.20 },
      roundish:   { burst: 1.0,  staticMult: 1.00, resist: 1.00, thrashHz: 0,   thrashAmp: 0,    hookOff: 1.0 },
    },
  },
  // 132차 — 거리 정합. 실효 회수 속도 ≈ 1.7m/s (실렌더 복섬 10m 10.0s / 20m 15.0s — 133차 재확인)
  fightDist: {
    landRangeM: 2.5,
    // 133차 — 2.4 → 2.05. 체급 보정 안전대(safeFloorFrac)로 소형어가 늘 '안전대 릴링'이 되어
    //   제압이 빨라진 만큼 되돌린다(실렌더 복섬 10m 10.0s / 20m 15.0s = 사용자 시나리오 목표).
    reelBaseMps: 2.05, reelWeightK: 0.55, reelMinMps: 0.35, subduedReelMult: 1.35,
    resistFrac: 2.0, fleePowerBase: 0.6, fleePowerGain: 0.6,
    fleeIdle: 1.0, fleeDive: 1.25, fleeLateral: 1.3, fleeJump: 0.5,
    patternHoldFrac: 0.92, reelHoldCap: 0.92, subdueFleeCut: 0.9,
    runSpreadDeg: 50, lateralAngDeg: 78, runRepickSec: 3.2,
    latMaxM: 6, latRecenterRate: 0.9,
    depthRate: 1.1,
    depthDive: 0.92, depthJump: 0.05, depthCruise: 0.55, depthSubdued: 0.06,
  },
  rod: {
    maxBendRad: 1.15, sub: 6,
    tipSegments: 5,
    tipShare: [0.08, 0.14, 0.20, 0.26, 0.32],
    maxTipBendDeg: 90, nearGain: 0.8, offscreenGain: 1.6,
    tipLenRatio: 0.42, smoothLerp: 0.25, alignRefDeg: 20,
    latRampPow: 1.6, foldMax: 0.8,
    powerCapacityKg: { UL: 1.5, L: 2.5, ML: 4.0, M: 6.0, MH: 9.0, H: 13.0, XH: 20.0 },
    actionTipBias: { slow: 0.40, moderato: 0.50, regular: 0.60, moderatoFast: 0.70, fast: 0.80, extraFast: 0.90 },
  },
  visual: {
    bobberAlphaFactor: 1.15, shadowAlphaMin: 0.15, depthAlphaMin: 0.25,
    lineColorWarn: 0.60, lineColorCritical: 0.85,
  },
  hold: { liftM: 0.02, liftRateMps: 0.2 },
  // 309차 — 옛 고정 동작(0.7초에 1m 올랐다 0.6m 내림 · 오르는 데 0.32초)을 「빠르게 오르고 무게대로 가라앉기」로
  twitch: { riseM: 1.0, riseSec: 0.2 },
  foam: { spreadPx: 30 },
  view: { seaBands: 14, skyBands: 12, rainSplashPerSec: 48, rainRippleMaxPx: 16 },
  castAssist: { flightTimeX: 2, learnSlow: 0.35, reelX: 6, reelSkillX: 1, lineSettleX: 2, chargeX: 1.6, swingX: 1.4, fastChargeX: 1.8 },   // 371(5) 사용자 조율(시험장 막대) — 젖힘 1.6 · 뻗음 1.4 · 날아감 2 · 감기 6(숙련 7) · 줄 2
  castMove: {
    tinyMps: 0.15, slowMps: 0.35, normalMps: 0.6, lotsMps: 0.9, boldMps: 1.3,
    stillCur: 0.05, weakCur: 0.18, mediumCur: 0.35,
  },
  fightPull: { lateralStagePerSec: 60 },
  leader: { baseDeg: 8, holdDeg: 34, curGain: 60, maxDeg: 78, defaultLenM: 1.2 },
  // 침강 rev2 — 라인각 모델 (실측: 약조류에서 10g도 바닥, 스윕 시작 10g@0.3·30g@0.6·60g@1.0 m/s).
  //   angleK 35·weightExp 0.6로 스윕 온셋 재현, 종단속도 무게 약비례(10g≈0.5·30g≈1.3·60g≈1.6).
  // 301차 — 실세계 대조(워크로그 301 §2): 납 3g 구만 떨어뜨리면 약 1.5m/s지만 줄(3호 나일론 Ø0.285mm) 10m를 끌면
  //   표면 마찰이 수중 무게(0.027N)와 맞먹어 0.6~0.8m/s — 모델 3g 봉돌 0.67 · 3호(11g) 1.13 · 20호(75g) 2.4m/s가 그 밴드 안이다.
  //   조류 0.2m/s(0.4노트)에 3g 봉돌은 줄 20m의 횡저항(≈0.14N)이 수중 무게의 5배라 쓸린다 — 단 **떠오르지 않고** 느리게 가라앉으며 하류로 끌린다.
  sink: {
    angleK: 35, weightExp: 0.6, sweptAngleDeg: 72, sweptHysteresisDeg: 6, currentRefMps: 0.45,
    dragC: { metalJig: 1.0, minnow: 1.2, egi: 1.5, softPlastic: 1.3, sinker: 0.75 },
    vTermRefMps: { metalJig: 1.3, minnow: 0.85, egi: 0.5, softPlastic: 0.9, sinker: 1.5 },
    vTermRefG: 30, vTermWeightExp: 0.4, vTermMin: 0.12, vTermMax: 2.6,
    residualSweptMps: 0.03, reelAngleDeg: 45, sweptDriftK: 1.0,
  },
  // 홈타운·출조 — 일괄 ₩10,000 출발 1회 + 귀가 무료 · 저장 = 집 침대에서만
  travel: { baseFareKrw: 10000, returnFareKrw: 0 },
  save: { allowedTags: ['hometown_interior'] },
  sleep: { minFatiguePct: 50, minAwakeMin: 60, fullNightSec: 15, offlineSleepHours: 4 },
  hometown: { mapW: 48, mapH: 32, seaRatio: 0.30 },
  // 회뜨기 흐름 — 자동 방향 스냅 on(먹통 방지) · 회칼 하드락 off(막칼 폴백)
  // autoOrient=false (2026-07-30 자유 손질 개편) — 자동 뒤집기 폐지, 수동 상하/좌우 뒤집기 버튼
  butchery: {
    autoOrient: false, flipAnimMs: 220, knifeHardLock: false, guideAnimMs: 2000, actionAnimMs: 2000,
    knifeFollowDelayMs: 100, knifeFollowSpeedPx: 240, knifeLenPx: 74, knifeTiltDeg: 34,
    knifeBuryFrac: 0.30,
  },
  ceph: {
    nerveTolerance: 0.045, nerveScissorsBonus: 1.4, shimeInkRiskCut: 0.6,
    slitDepthBand: 0.035, slitDepthFailCount: 3, slitBandNoShime: 0.5,
    inkBurstSpeed: 0.6, inkPenaltyMult: 0.85, inkStainScrubAdd: 0.25,
    peelBreakPenalty: 0.06, peelTargetCoverage: 0.92, penPullTolerance: 0.05,
    peelStopBand: [0.82, 0.94], peelTowelMissMult: 3.0,
    boneLiftAngleMax: 22, boneLiftNoMembrane: 0.5, boneBreakPenalty: 0.10, boneFragScrubAdd: 0.15,
    invertProgressTarget: 0.90, invertSpeedMax: 0.55, invertTearGradeDrop: 1,
    beakPullTolerance: 0.05, saltAmountBand: [0.60, 1.00], saltMissScrubAdd: 0.20,
    saltOverGradeMult: 0.94, slimeScrubTarget: 0.85, slimeScrubCycles: 6, slimeLeftGradeDrop: 1,
    unlockSkillLv: 0,
  },
  // 데이터 테이블 (대표값 — 나머지 어종 동일 형식으로 채움)
  flora: {
    clusterSpacingTiles: 56, plantSpreadTiles: 2.4, plantMinGapTiles: 0.8,
    daysPerDegree: 3, maxShiftDays: 10, anomalyWeight: 0.06, anomalyClampC: 4,
    budDays: 7, budAfterHours: 24, regrowHours: 48,
    stormRainMm: 8, stormWindMs: 12, stormHours: 36, stormDropFrac: 0.45,
    wiltHours: 72, reachPx: 60,
  },
  tetrapod: { slipChance: 0.35, wetMult: 1.7, gripMult: 0.3, wetWaveM: 1.5, hpLoss: 6, dropChance: 0.2, rerollMs: 1500 },
  forage: {
    spotsPerHundred: 5, lowTideBonus: 1.6, respawnMinutes: 60, maxSpots: 220,
    hillSpotsPerHundred: 0.6, hillMaxSpots: 24,   // 299차 — 산나물
    depleteMinHours: 24, depleteMaxHours: 48,
    baseSuccess: 0.72, toolMatchBonus: 0.18, octopusEscape: 0.35, handInjuryStamina: 15,
    holdMsBase: 900, lampRadiusPer100lm: 0.55, dayRadiusTiles: 3,
    maxWindMps: 12, maxWaveM: 1.5, slipWaveM: 1.0, slipChanceBase: 0.04, slipChanceSwell: 0.22,
    enforcementChance: 0.25, toxinPoisonChance: 0.6,
  },
  trap: { lossRiskMult: 1.0, driftLossMax: 0.6, minSoakHours: 1, maxRangeTiles: 4, maxWaterDistTiles: 3 },
  cook: {
    timeScale: 6, lossWPerK: 9, boilC: 95, panHotC: 150, rateCap: 1.6, rateExp: 2.2,
    burnSec: 120, flipBurnC: 140, dryBurnSec: 180, burntThreshold: 0.6,
    finalStageAfterSec: 90, overcookWarnSec: 240, reduceRatio: 0.55,
    saltSigmaPct: 0.28, sugarSigmaSpoons: 1.0, starThreshold: 0.72, storeProduceTotalCap: 85, storeProduceTotalCapHalf: 92,
    finishGateMin: 0.6, finishCap: 0.55, skillPerRank: 0.05,
    windCalmMps: 3, windSpanMps: 9, placeRangeTiles: 3, solidVolumeFrac: 0.6, idleWarnMin: 3, xpTotalRef: 70,
    ingredientQuality: { freshnessWeight: 0.2, fatnessWeight: 0.3, brothWeight: 0.3 },
    dishEffect: {
      refWeightG: 800, weightExp: 0.5, weightMultMin: 0.7, weightMultMax: 1.4, minMultiplier: 0.35, maxMultiplier: 1.7, effectMinOverall: 60,
      effectMultMin: 0.5, effectMultMax: 1.5,
    },
    // 255차 — 어종별 효과 보정 (mockup, 실플레이 조율 대기). s = 재료 점수 0~1 (0.5 = 레시피 기본값 그대로)
    variantEffect: {
      // 매운탕 — 156차 그대로: 기름질수록 포만감이 오래 간다(지속 0.8~1.2배), 크기는 고정
      stew_red: { weights: { fatness: 1 }, magSpan: 0, durSpan: 0.4 },
      stew_red_whole: { weights: { fatness: 1 }, magSpan: 0, durSpan: 0.4 },
      // 지리 — 비린 향이 적고 신선할수록 「맑은 속」이 세고 길다(스펙 §5 「신선도 · 비린 향 영향 매우 높음」) · 국물 기여 보조
      stew_clear: { weights: { clean: 0.45, freshness: 0.35, brothContribution: 0.2 }, magSpan: 0.8, durSpan: 0.8 },
      // 생선구이 — 지방감 · 촉촉함 → 「고소한 한 끼」. 1인분이라 중량 기준이 가볍다
      grill_fish: { weights: { fatness: 0.6, moistureRetention: 0.4 }, magSpan: 0.8, durSpan: 0.8, refWeightG: 450 },
      // 생선조림 — 탄탄한 살이 오래 졸여도 버틴다 → 「든든함」 지속 · 풍미 보조
      braise_fish: { weights: { texture: 0.7, flavorStrength: 0.3 }, magSpan: 0.4, durSpan: 0.8, refWeightG: 650 },
      // 오징어볶음 — 살 식감(두툼 · 탄탄) · 단맛 → 「활력」
      stirfry_squid: { weights: { texture: 0.6, sweetness: 0.4 }, magSpan: 0.8, durSpan: 0.8, refWeightG: 450 },
      // 조개탕 — 국물 기여 · 신선도 → 「개운함」
      soup_clam: { weights: { brothContribution: 0.7, freshness: 0.3 }, magSpan: 0.8, durSpan: 0.8, refWeightG: 550 },
      // 장어구이 — 지방감 · 풍미 → 「원기회복」
      grill_eel: { weights: { fatness: 0.7, flavorStrength: 0.3 }, magSpan: 0.6, durSpan: 0.6, refWeightG: 500 },
    },
    naming: { freshThreshold: 90, premiumThreshold: 95, fattyThreshold: 0.8 },
    pricing: { ingredientMultiplier: 0.2, qualityMultiplier: 0.9, freshnessMultiplier: 0.3 },
  },
  snag: {
    questFirstMult: 0.3,
    leaderCutM: 1.5,
    mainLineCutM: 8,
    dragHazardPerM: 0.08,
    sinkerReachM: 0.25,
    lureReachM: 0.45,
    floatReachBaseM: 0.35,
    floatReachFlowM: 0.9,
    dragMinMps: 0.03,
    waveRollMinM: 0.8,
    waveSinkerGPerM: 55,
    waveDriftMps: 0.06,
    shakeBaitLoss: 0.35,
    stuckDipM: 0.05,
    stuckBobAmpM: 0.035,
    stuckBendDeg: 11,
  },
  lineWear: {
    strengthLossAtWorn: 0.5,
    fatigueK: 0.01,
    fatigueThreshold: 0.5,
    shockK: 0.06,
    landingLeaderMult: 1.5,
    landingMainMult: 0.4,
    snagPullLeader: 0.12,
    snagPullMain: 0.04,
    castK: 0.002,
    castLeaderFrac: 1 / 3,
    dragPerM: 0.008,
    dragMainFrac: 0.2,
    nylonWetLoss: 0.08,
    retieLeaderM: 1.5,
    retieMainM: 3,
    stageLight: 0.2,
    stageHeavy: 0.5,
    stageCritical: 0.8,
  },
  rodHolder: {
    biteWindowSec: 25,
    missBaitLossChance: 0.5,
    parkedBiteMult: 0.8,
    reachTiles: 2.2,
    maxHolders: 3,
    selfHookSurf: 0.45,
    selfHookOther: 0.15,
    hookedEscapePerSec: 1 / 90,
    fightTanglePerSec: 0.02,
    fightTangleLateralM: 4,
  },
  rodSpec: {
    lengthCastK: 0.05,
    underLoadFloor: 0.75,
    overLoadSlope: 0.6,
    overLoadFloor: 0.55,
    dangerRatio: 1.3,
    tipSnapPowerMin: 0.85,
    tipSnapScale: 0.2,
    tipSnapMax: 0.35,
    holeMaxLenM: 3,
    holeLongSlipMult: 1.4,
  },
  rodCarry: {
    joltMinRel: 1.25,
    tangleBase: 0.008,
    tangleWindRefMs: 8,
    heavyHitBase: 0.012,
    reeledHeavyMult: 0.5,
    wallHit: 0.006,
    branchHit: 0.004,
    doorHit: 0.02,
    doorRunGraceMs: 700,
    tipShareTelescopic: 0.15,
    tipSharePlugIn: 0.5,
    wrappedCastSnap: 0.35,
    untangleMs: 1200,
    keeperMs: 600,
    windAccelPerMs2: 4,
    windGust: 0.35,
  },
  reelFight: {
    refCmPerTurn: 78,
    bigReelFloorRef: 4000,   // 4000번까지는 그대로 · 8000번 1.41배 · 20000번 2.24배 · 30000번 2.74배
    sizePowerExp: 0.3,
    baitWindMult: 0.85,
    slipMpsPerKg: 0.35,
    slipMaxMps: 1.6,
    slipReelCut: 1,   // 371(6) 미끄러지는 동안 감으면 거리가 줄지 않고 줄이 꼬인다(사용자 결정)
    twistWearPerSec: 0.012,
    gearLoadExp: 1,
  },
  tidePhase: {
    eastSeaK: 0.3,
    eastSeaFlowK: 0.4,
    speciesScale: 1,
    sizeScale: 1,
    chumBankPerThrow: 0.05,   // 405 — 한 통이 수십 주걱이 되어 한 주걱 몫을 줄였다(옛 0.2 = 네 번에 한 통)
    chumBankMax: 1,
    chumBankSyncBonus: 0.3,
    chumBankDecayPerSec: 0.01,
    chumBandPerFlow: 0.8,
    surfRollFlow: 0.6,
    surfSinkerMinG: 94,
    surfRollBite: 0.85,
    surfRollSnag: 1.3,
    surfRollDriftMps: 0.15,
    surfEarlyBite: 1.1,
    lureFlowHigh: 0.7,
    holeLow: 0.6,
    holeHigh: 1.2,
    forageWindowBonus: 0.2,
    trapFlowSpan: 0.3,
  },
  hole: {
    depthMultTetrapod: 1.15, depthMultRiprap: 0.85, depthVarianceM: 0.9, tideDepthM: 0.8,
    minDepthM: 1.5, maxDepthM: 9, distanceM: 1.2, distanceVarianceM: 0.8,
    snagMultTetrapod: 2.2, snagMultRiprap: 1.7,
    slipChanceTetrapod: 0.06, slipChanceRiprap: 0.03, slipWaveM: 1.0, slipWaveSlope: 0.28,
    budgetRodPriceWon: 60_000, tapMs: 320,
    surgePerWaveM: 0.3, surgeMaxM: 0.6, surgePeriodBaseS: 5, surgePeriodPerWaveS: 2.5,
  },
  xp: {
    rarityCommon: 10, rarityUncommon: 25, rarityRare: 60, rarityEpic: 150, rarityLegendary: 400,
    sizeFactorMin: 0.5, sizeFactorMax: 3.0, firstDiscoveryMult: 5,
    butcherBase: 30, sashimiBase: 50, forageBase: 12, craftBase: 15, cookBase: 12,
    lawfulReleaseMult: 0.5,
  },
  // 324차 — 사용자 지정 경계 40 · 55 · 70kg. 55kg에서 걷기 −20% · 달리기 가산 60% 깎임, 70kg 직전 걷기 −65%
  encumbrance: {
    freeKg: 40, heavyKg: 55, maxKg: 70,
    moveAtHeavy: 0.8, moveAtMax: 0.35,
    runBonusAtHeavy: 0.4,
    drainAtHeavy: [1.2, 1.3, 1.5], drainAtMax: [1.5, 1.7, 2.4],
    haulBaseWon: 15000, haulPerKgWon: 300,
  },
  vitals: {
    // 155차 — 하루 세 끼 기준 재보정(사용자 지시). 전형적 하루(수면 8h·대기 6h·걷기 8h·달리기 2h)의 소모가
    //  허기 ≈105 · 수분 ≈134가 되게 — 정식 한 끼(≈800 kcal)가 33%이니 세 끼 + 물 두세 병이 하루다.
    //  (구 값은 허기 163 · 수분 226 = 다섯 끼·물 일곱 병 — 먹기만 하는 게임이 됐다)
    drainIdle: [3.2, 4.0, 0], drainSit: [3.2, 4.0, -16], drainWalk: [6, 8, 12],
    drainRun: [14, 18, 44], drainBike: [9, 12, 20], drainForage: [9, 12, 32],
    costCast: [0.2, 0.3, 0.4], costFightWin: [1.2, 1.8, 3.0], costFightLose: [0.7, 1.0, 2.0],
    costButcher: [0.8, 0.6, 2.0], costSashimi: [1.2, 0.8, 3.0], costTravel: [5.0, 6.0, 10],
    costCraft: [0.4, 0.3, 0.8], costCook: [0.3, 0.4, 0.6],
    lowPct: 20, lowMovePenalty: 0.2, lowFatigueMult: 1.3, zeroHpPerMin: 2,
    hotC: 28, hotHydrationMult: 1.5, coldC: 5, coldHungerMult: 1.3, coldResistBufferC: 2,
    sleepFatigueTo: 0, sleepHpPct: 0.5, sleepHungerCost: 10, sleepHydrationCost: 10,
    runSpeedMult: 1.55, runFatigueGatePct: 85, runBlockWhenLow: true,
    bigMapWalkMult: 1.4,
  },
  craft: {
    failLossChance: 0.5, benchOfflineCapH: 8, cancelFullUpTo: 0.25, cancelHalfUpTo: 0.5,
    qualityGood: 0.22, qualityGreat: 0.03, qualityBonusCap: 0.1,
    masterySuccessPerLv: 0.01, masteryTimePerLv: 0.02, masteryQualityPerLv: 0.01, masteryFailShare: 0.2,
    handFatigueAt: 0.8, handFatiguePenalty: 0.1, handInjuryPenalty: 0.15, handIllPenalty: 0.08, handDrunkPenalty: 0.1,
    levelBonusPer10: 0.03, levelBonusCap: 0.09, scrapReturn: 0.4, scrapLearnPerDex: 0.004, scrapLearnCap: 0.8,
    medicineShortenMin: 60, medicRelapseMult: 1,
    workbenchPrice: 180_000, hospitalFee: 45_000,
  },
  status: {
    progressRollMin: 30, progressChance: 0.35, selfHealMin: 90,
    relapseBleed: 0.3, relapseFracture: 0.25, recoveryMin: 30, exhaustClearPct: 50,
    // 188차 — 보수적: 영상 5°C에서 맨몸으로 한 시간 ≈ 8%, 비까지 오면 ≈ 13%. 옷 세 벌이면 40%로 준다.
    chillColdC: 5, chillRainC: 14, chillColdPerHour: 0.08, chillRainPerHour: 0.06,
    chillFreezeMult: 1.5, chillLayerCut: 0.2, warmBuffMin: 60, spawnChance: 0.5,
  },
  bottom: { secondFit: 0.85, otherSoftFit: 0.5 },
  presence: {
    seasonAdjacent: 0.7, seasonOff: 0.35,
    tempSpanC: 6, tempFloor: 0.12,
    seaFloor: 0.015, minPresence: 0.005, storyFloor: 0.25,
    rateExponent: 0.5, rateRef: 0.5, rateFloor: 0.4,
  },
  castWeather: {
    calmMs: 3,
    distPerMs: 0.045, tailGain: 0.020, distMultMin: 0.55,
    scatterPerMs: 0.10, scatterMultMax: 2.5,
    driftPerMs: 0.035, driftMax: 0.35,
    windCompCap: 0.30,
    baseScatter: 0.10,
    rainCurrentGain: 0.45, rainSnagGain: 0.55, rainScatterGain: 0.15,
    closeWaveM: 3.0, closeWindMps: 14,
  },
  collapse: {
    dimMs: 500, popupDelayMs: 2000, faintFatiguePct: 80,
    deathCoinLossRate: 0.15, deathDropInventory: 0,
    deathReviveHpPct: 50, deathReviveVitalsPct: 50,
  },
  story: {
    ch1DeadlineDays: 180, missCostKrw: 200_000, missRepPerDay: 1,
    meetingBaseYes: 0.55, meetingRepSlope: 0.004, skipVerbose: 0,
  },
  upkeep: {
    renewFeeRate: 0.25, renewFeeFloorKrw: 2_000, renewIntervalDays: 180, warnDays: 14,
    overdueRepPerDay: 1, overdueRepCap: 3, overdueEnforceMult: 1.6,
    coopDuesKrw: 12_000, coopDuesDays: 30, coopDuesFeeCut: 0.005,
    vesselUpkeepKrw: 180_000, vesselUpkeepDays: 90,
    hygieneFeeKrw: 45_000, hygieneDays: 120, hygieneRetestKrw: 30_000,
    groundFeeMemberKrw: 1_000, groundFeeOutsiderKrw: 5_000,
    hydroPowerKrw: 6_500, hydroPowerDays: 30, tankPowerKrw: 24_000,
    farmRentKrw: 5_000, farmRentDays: 30,
  },
  townNews: {
    coolSleeps: 5, maxPerRegion: 3, softCoolSleeps: 2, longAwaySleeps: 10, blankCasts: 5,
    askRestSleeps: 3, betSleeps: 3, surveyCount: 3, surveySleeps: 5, surveySeaRep: 1,
    streetFirstSec: 60, streetGapSec: 180, streetMax: 2, streetHearPx: 260,
    bigHoldSec: 4,
  },
  liveTank: {
    maxPerHouse: 2,
    minVigor: 25, safeVigor: 40, riskPerVigor: 0.02, recoverPerDay: 30, darkPerDay: 25,
    fleshGraceDays: 3, fleshLossPerDay: 0.003, fleshLossMax: 0.12,
  },
  rep: {
    harborMax: 100, seaMin: -10, seaMax: 10,
    seaReleaseUndersize: 0.5, seaRescue: 1, seaIllegalKeep: -1, seaRestrictedEntry: -0.5, seaVillageFisheryViolation: -2,
    harborCommunityWork: 3, harborFreeDelivery: 2, harborAbandonedRequest: -5, harborEnforcementCaught: -5,
  },
  law: {
    enforceRodSell: 2,   // 2 = 법(M1-06)을 배운 뒤부터 강제 (135차 — 구세이브·테스터 회귀 0)
    // 벌금 = min(한도, max(기본, 가진 돈 × 비율)). 229차의 「정액 1천만원」을 종류별 · 재산 비례로 바꿨다(mockup)
    fines: {
      ordinance: { baseWon: 1_000_000, ratio: 0.3, capWon: 10_000_000 },
      sizeSeason: { baseWon: 800_000, ratio: 0, capWon: 800_000 },
      unlicensed: { baseWon: 3_000_000, ratio: 0.3, capWon: 30_000_000 },
      // 373 D — 출입통제 구역(방파제 테트라포드 위) · 어촌·어항법 과태료 100만 원 이하(사용자 결정)
      restricted: { baseWon: 1_000_000, ratio: 0, capWon: 1_000_000 },
    },
    repeatMaxMult: 2,
  },
  spool: {
    openFrictionKg: 0.06, payoutGainMpsPerKg: 2.2, maxPayoutMps: 3.5, idlePayoutMps: 0.25,
    dragSlipMpsPerKg: 1.4, bailLeakMps: 0.06,
    curPullK: 1.15, windPullK: 0.035, weightPullFrac: 0.55,
    maxLineM: 150, minLineM: 0.8, castSlackM: 0.6, maxSlackM: 4, tautFollowRate: 3.2,
    fightOpenLoadMult: 0.18, fightRunBonus: 1.35,
  },
  auction: {
    feeRateBase: 0.06, feeRateMin: 0.03, feeRepSlope: 0.0003,
    callSecPerLot: 6, bidTickSec: 0.45, bidStepWon: 300,
    startFrac: 0.7, npcMaxLow: 0.8, npcMaxHigh: 1.4,
    crateBonus: 1.08, hammerHoldSec: 1.1,
  },
  job: { wageMult: 1, costMult: 1, fatigueLimit: 88, deliveryNearTiles: 60, deliveryMultPerTile: 0.01, deliveryMaxMult: 3, walkTilesPerSec: 4.6, meltSlack: 1.5, meltWageFloor: 0.5 },
  affinity: {
    subGateMin: -0.4,
    rewardHostile: 0.7, rewardCold: 0.85, rewardWarm: 1.15, rewardClose: 1.3,
    mainCoinBand: 0.1, jobWageSlope: 0.15,
    onSubComplete: 0.08, onMainComplete: 0.04,
    toneBlunt: 0, toneHonest: 0.03, toneJoke: 0.01,
  },
  proficiency: { xpMult: 1 },
  inventory: { devSlotsPerTab: 25, baseCols: 2, baseRows: 5 },
  fatigueStaminaBase: {
    yellowtail: 1.6, amberjack: 1.7, greater_amberjack: 1.9, spanish_mackerel: 1.0,
    pacific_cod: 1.2, red_seabream: 1.1, sea_bass: 0.95, flatfish: 0.7,
    squid: 0.55, cuttlefish: 0.55, blue_rockfish: 0.6,
  },
  yieldBaseRate: {
    flatfish: 0.48, yellowtail: 0.52, amberjack: 0.52, greater_amberjack: 0.53,
    red_seabream: 0.42, sea_bass: 0.45, spanish_mackerel: 0.50,
    blue_rockfish: 0.38, pacific_cod: 0.32,
  },
  yieldSliceGram: {
    flatfish: 9, yellowtail: 14, amberjack: 14, greater_amberjack: 15,
    red_seabream: 11, sea_bass: 11, spanish_mackerel: 13,
    blue_rockfish: 10, pacific_cod: 12,
  },
  knifeToolFactor: { utility: 0.85, sashimi: 1.0, yanagiba: 1.10 },
  yieldSkill: { base: 0.80, perLevel: 0.03, accuracyWeight: 0.15 },
  freshnessFactor: { live: 1.05, chilled: 1.0, frozen: 0.9, spoiled: 0.7 },
};

// ────────────────────────────────────────────────────────────
// dev 슬라이더 메타 (path, 범위, 분류)
// ────────────────────────────────────────────────────────────
export interface TuningParamMeta {
  path: string; min: number; max: number; step: number;
  category: 'feel' | 'balance'; label: string;
}
export const TUNING_META: TuningParamMeta[] = [
  { path: 'tetrapod.slipChance', min: 0, max: 1, step: 0.05, category: 'balance', label: '테트라포드 틈 미끄러짐 확률' },
  { path: 'tetrapod.wetMult', min: 1, max: 3, step: 0.1, category: 'balance', label: '젖은 날 미끄러짐 배율' },
  { path: 'tetrapod.gripMult', min: 0, max: 1, step: 0.05, category: 'balance', label: '갯바위 신발 미끄러짐 배율' },
  { path: 'tetrapod.hpLoss', min: 0, max: 30, step: 1, category: 'balance', label: '미끄러짐 체력 손실' },
  { path: 'tetrapod.dropChance', min: 0, max: 1, step: 0.05, category: 'balance', label: '미끄러질 때 떨어뜨릴 확률' },
  // ── 잠 (213차) ──
  { path: 'sleep.minFatiguePct', min: 0, max: 100, step: 5, category: 'balance', label: '잠들 수 있는 피로 (%)' },
  { path: 'sleep.minAwakeMin', min: 0, max: 240, step: 10, category: 'balance', label: '잠들 수 있는 깨어 있은 시간 (분)' },
  { path: 'sleep.fullNightSec', min: 3, max: 60, step: 1, category: 'feel', label: '하룻밤 잠 길이 (실제 초)' },
  { path: 'sleep.offlineSleepHours', min: 1, max: 12, step: 0.5, category: 'balance', label: '오프라인 = 잠 (시간)' },
  // ── 불요리 (154차 — mockup, 실플레이 조율 대기) ──
  { path: 'cook.timeScale', min: 1, max: 12, step: 0.5, category: 'feel', label: '요리 시뮬 시간 배율' },
  { path: 'cook.lossWPerK', min: 3, max: 20, step: 0.5, category: 'balance', label: '요리 열 손실 (W/K)' },
  { path: 'cook.burnSec', min: 30, max: 400, step: 10, category: 'balance', label: '타기까지 (시뮬 초)' },
  { path: 'cook.dryBurnSec', min: 30, max: 600, step: 10, category: 'balance', label: '졸아붙은 뒤 타기까지 (시뮬 초)' },
  { path: 'cook.saltSigmaPct', min: 0.1, max: 0.6, step: 0.02, category: 'balance', label: '간 판정 관대함 (σ %)' },
  { path: 'cook.starThreshold', min: 0.5, max: 0.9, step: 0.02, category: 'balance', label: '별 획득 임계' },
  // ── 불요리 확장 (156차 — mockup) ──
  { path: 'cook.dishEffect.weightExp', min: 0, max: 1, step: 0.05, category: 'balance', label: '요리 중량 배율 지수' },
  { path: 'cook.pricing.qualityMultiplier', min: 0.3, max: 1.5, step: 0.05, category: 'balance', label: '요리 판매가 품질 계수' },
  { path: 'cook.naming.freshThreshold', min: 70, max: 100, step: 1, category: 'balance', label: '「싱싱한」 신선도 임계' },
  // ── 어종별 요리 효과 (255차 — mockup) ──
  { path: 'cook.variantEffect.stew_clear.durSpan', min: 0, max: 1.5, step: 0.05, category: 'balance', label: '지리 효과 지속 폭 (비린 향 · 신선도)' },
  { path: 'cook.variantEffect.grill_fish.durSpan', min: 0, max: 1.5, step: 0.05, category: 'balance', label: '생선구이 효과 지속 폭 (지방 · 촉촉함)' },
  { path: 'cook.variantEffect.braise_fish.durSpan', min: 0, max: 1.5, step: 0.05, category: 'balance', label: '생선조림 효과 지속 폭 (살 식감)' },
  { path: 'cook.variantEffect.stirfry_squid.durSpan', min: 0, max: 1.5, step: 0.05, category: 'balance', label: '오징어볶음 효과 지속 폭 (식감)' },
  { path: 'cook.variantEffect.soup_clam.durSpan', min: 0, max: 1.5, step: 0.05, category: 'balance', label: '조개탕 효과 지속 폭 (국물)' },
  { path: 'cook.variantEffect.grill_eel.durSpan', min: 0, max: 1.5, step: 0.05, category: 'balance', label: '장어구이 효과 지속 폭 (지방)' },
  // ── 밑걸림·채비 손실 (206차) ──
  { path: 'snag.questFirstMult', min: 0, max: 1, step: 0.05, category: 'balance', label: '퀘스트 첫 진행 밑걸림 배율' },
  { path: 'snag.leaderCutM', min: 0.5, max: 5, step: 0.5, category: 'balance', label: '목줄 끊김 길이(m)' },
  { path: 'snag.mainLineCutM', min: 2, max: 30, step: 1, category: 'balance', label: '원줄 끊김 길이(m)' },
  { path: 'snag.dragHazardPerM', min: 0.02, max: 1, step: 0.02, category: 'balance', label: '여 끌림 1m당 밑걸림' },
  { path: 'snag.sinkerReachM', min: 0.05, max: 1, step: 0.05, category: 'balance', label: '봉돌 걸림 높이(m)' },
  { path: 'snag.floatReachFlowM', min: 0, max: 2, step: 0.1, category: 'balance', label: '찌 목줄 날림 높이(m)' },
  { path: 'snag.waveSinkerGPerM', min: 20, max: 120, step: 5, category: 'balance', label: '파고 1m 버티는 봉돌(g)' },
  // ── 원줄 · 목줄 내구도 (273차) ──
  { path: 'lineWear.strengthLossAtWorn', min: 0.1, max: 0.9, step: 0.05, category: 'balance', label: '마모 1에서 잃는 줄 세기' },
  { path: 'lineWear.fatigueK', min: 0, max: 0.05, step: 0.001, category: 'balance', label: '파이팅 피로 계수(초당)' },
  { path: 'lineWear.fatigueThreshold', min: 0.2, max: 0.9, step: 0.05, category: 'balance', label: '피로가 쌓이는 장력비 문턱' },
  { path: 'lineWear.shockK', min: 0, max: 0.3, step: 0.01, category: 'balance', label: '랜딩 충격 계수' },
  { path: 'lineWear.snagPullLeader', min: 0, max: 0.5, step: 0.01, category: 'balance', label: '밑걸림 끌어냄 목줄 마모' },
  { path: 'lineWear.castK', min: 0, max: 0.02, step: 0.0005, category: 'balance', label: '캐스팅 한 번 가이드 쓸림' },
  { path: 'lineWear.dragPerM', min: 0, max: 0.05, step: 0.001, category: 'balance', label: '여 바닥 끌림 1m당 목줄 마모' },
  { path: 'lineWear.nylonWetLoss', min: 0, max: 0.2, step: 0.01, category: 'balance', label: '나일론 젖어서 잃는 세기' },
  { path: 'lineWear.retieLeaderM', min: 0.5, max: 5, step: 0.5, category: 'balance', label: '다시 매기 목줄 소모(m)' },
  { path: 'lineWear.retieMainM', min: 1, max: 10, step: 0.5, category: 'balance', label: '다시 매기 원줄 소모(m)' },
  { path: 'rodHolder.biteWindowSec', min: 5, max: 90, step: 5, category: 'balance', label: '거치대 입질 창(초)' },
  { path: 'rodHolder.parkedBiteMult', min: 0.2, max: 1.5, step: 0.05, category: 'balance', label: '거치 중 입질 배율' },
  { path: 'rodHolder.selfHookSurf', min: 0, max: 0.9, step: 0.05, category: 'balance', label: '거치 원투대 자동 걸림' },
  { path: 'rodHolder.hookedEscapePerSec', min: 0, max: 0.1, step: 0.005, category: 'balance', label: '걸린 채 초당 빠짐' },
  { path: 'rodHolder.fightTanglePerSec', min: 0, max: 0.2, step: 0.01, category: 'balance', label: '파이팅 중 옆 줄 엉킴(초당)' },
  { path: 'rodSpec.lengthCastK', min: 0, max: 0.2, step: 0.01, category: 'balance', label: '대 길이 1m당 비거리' },
  { path: 'rodSpec.overLoadSlope', min: 0, max: 1.5, step: 0.05, category: 'balance', label: '과부하 비거리 감소' },
  { path: 'rodSpec.dangerRatio', min: 1, max: 3, step: 0.1, category: 'balance', label: '대 위험 하중 배수' },
  { path: 'rodSpec.tipSnapScale', min: 0, max: 1, step: 0.05, category: 'balance', label: '과부하 캐스팅 초릿대 파손' },
  { path: 'rodCarry.tangleBase', min: 0, max: 0.1, step: 0.002, category: 'balance', label: '뛰다 흔들림 — 줄 감김' },
  { path: 'rodCarry.heavyHitBase', min: 0, max: 0.1, step: 0.002, category: 'balance', label: '무거운 채비 — 끝 가이드 때림' },
  { path: 'rodCarry.wallHit', min: 0, max: 0.05, step: 0.001, category: 'balance', label: '뛰다 벽 부딪힘 — 대 끝' },
  { path: 'rodCarry.branchHit', min: 0, max: 0.05, step: 0.001, category: 'balance', label: '뛰다 가지 걸림 — 대 끝' },
  { path: 'rodCarry.doorHit', min: 0, max: 0.2, step: 0.005, category: 'balance', label: '뛰어 들어간 문틀 — 대 끝' },
  { path: 'rodCarry.wrappedCastSnap', min: 0, max: 1, step: 0.05, category: 'balance', label: '감긴 채 던지기 — 초릿대' },
  { path: 'rodCarry.windAccelPerMs2', min: 0, max: 20, step: 0.5, category: 'feel', label: '매단 채비 바람 흔들림' },
  { path: 'reelFight.slipMpsPerKg', min: 0, max: 1.5, step: 0.05, category: 'balance', label: '드랙 미끄럼 줄 방출(m/s·kg)' },
  { path: 'reelFight.slipReelCut', min: 0, max: 1, step: 0.05, category: 'balance', label: '드랙 미끄럼 감기 손실' },
  { path: 'reelFight.twistWearPerSec', min: 0, max: 0.05, step: 0.002, category: 'balance', label: '미끄러질 때 감기 — 줄 꼬임 마모(초당)' },
  { path: 'reelFight.sizePowerExp', min: 0, max: 1, step: 0.05, category: 'balance', label: '릴 크기 감기 힘 지수' },
  { path: 'reelFight.bigReelFloorRef', min: 1000, max: 20000, step: 500, category: 'balance', label: '회수 바닥이 커지기 시작하는 번수' },
  { path: 'reelFight.gearLoadExp', min: 0, max: 2, step: 0.1, category: 'balance', label: '하이기어 감기 하중 지수' },
  // ── 물때 흐름 × 어종 × 장르 (205차 — 설계 초안, 실플레이 조율 대기) ──
  { path: 'tidePhase.eastSeaK', min: 0, max: 1, step: 0.05, category: 'balance', label: '동해 물때 효과 계수' },
  { path: 'tidePhase.eastSeaFlowK', min: 0, max: 1, step: 0.05, category: 'balance', label: '동해 물살 계수' },
  { path: 'tidePhase.speciesScale', min: 0, max: 2, step: 0.05, category: 'balance', label: '어종 물때 선호 세기' },
  { path: 'tidePhase.sizeScale', min: 0, max: 2, step: 0.05, category: 'balance', label: '어종 물때 대물 세기' },
  { path: 'tidePhase.chumBankSyncBonus', min: 0, max: 1, step: 0.05, category: 'balance', label: '쌓인 밑밥 동조 가산' },
  { path: 'tidePhase.chumBandPerFlow', min: 0, max: 2, step: 0.1, category: 'balance', label: '물살당 밑밥 띠 폭' },
  { path: 'tidePhase.surfRollFlow', min: 0.2, max: 1, step: 0.05, category: 'balance', label: '원투 봉돌 구름 물살' },
  { path: 'tidePhase.surfSinkerMinG', min: 20, max: 200, step: 5, category: 'balance', label: '원투 기준 봉돌(g)' },
  { path: 'tidePhase.holeLow', min: 0.3, max: 1, step: 0.05, category: 'balance', label: '구멍치기 간조 배율' },
  { path: 'tidePhase.holeHigh', min: 1, max: 1.6, step: 0.05, category: 'balance', label: '구멍치기 만조 배율' },
  { path: 'tidePhase.forageWindowBonus', min: 0, max: 0.6, step: 0.05, category: 'balance', label: '해루질 간조창 가산' },
  { path: 'tidePhase.trapFlowSpan', min: 0, max: 0.8, step: 0.05, category: 'balance', label: '통발 물살 어획 폭' },
  // ── 구멍치기 (149차 — mockup, 실플레이 조율 대기) ──
  { path: 'hole.depthMultTetrapod', min: 0.5, max: 2, step: 0.05, category: 'balance', label: '테트라포드 구멍 깊이 배율' },
  { path: 'hole.snagMultTetrapod', min: 1, max: 4, step: 0.1, category: 'balance', label: '테트라포드 밑걸림 배율' },
  { path: 'hole.slipChanceTetrapod', min: 0, max: 0.3, step: 0.01, category: 'balance', label: '테트라포드 미끄러짐 확률' },
  { path: 'hole.distanceM', min: 0.5, max: 4, step: 0.1, category: 'feel', label: '구멍치기 수면 거리(m)' },
  { path: 'hole.tapMs', min: 120, max: 800, step: 10, category: 'feel', label: '구멍치기 탭/홀드 경계(ms)' },
  // ── 스토리 기한·총회 (147차) ──
  { path: 'story.missRepPerDay', min: 0, max: 5, step: 0.5, category: 'balance', label: '기한 초과 1일당 평판 감점' },
  { path: 'story.meetingBaseYes', min: 0.2, max: 1, step: 0.05, category: 'balance', label: '총회 기본 찬성률' },
  { path: 'story.meetingRepSlope', min: 0, max: 0.01, step: 0.0005, category: 'balance', label: '평판1점당 찬성률 가산' },
  // ── 위판(경매) (147차 — mockup, 실플레이 조율 대기) ──
  { path: 'auction.feeRateBase', min: 0, max: 0.2, step: 0.005, category: 'balance', label: '위판 수수료 기본율' },
  { path: 'auction.feeRepSlope', min: 0, max: 0.001, step: 0.00005, category: 'balance', label: '평판1점당 수수료 감소' },
  { path: 'auction.callSecPerLot', min: 2, max: 20, step: 0.5, category: 'feel', label: '로트당 호가 시간(초)' },
  { path: 'auction.bidTickSec', min: 0.1, max: 1.5, step: 0.05, category: 'feel', label: '응찰 판정 간격(초)' },
  { path: 'auction.bidStepWon', min: 50, max: 2000, step: 50, category: 'balance', label: '응찰 호가 상승폭(원/kg)' },
  { path: 'auction.npcMaxHigh', min: 1, max: 2.2, step: 0.05, category: 'balance', label: '중매인 한도 상한 배수' },
  { path: 'auction.crateBonus', min: 1, max: 1.3, step: 0.01, category: 'balance', label: '규격 상자 보정' },
  { path: 'auction.hammerHoldSec', min: 0.2, max: 3, step: 0.1, category: 'feel', label: '낙찰 연출 유예(초)' },
  // ── 제작·구급품 (129차 P7) ──
  { path: 'craft.failLossChance', min: 0, max: 1, step: 0.05, category: 'balance', label: '제작 실패 시 재료 잃을 확률' },
  { path: 'craft.benchOfflineCapH', min: 0, max: 24, step: 1, category: 'balance', label: '작업대 오프라인 진행 상한(시)' },
  { path: 'craft.cancelFullUpTo', min: 0, max: 1, step: 0.05, category: 'balance', label: '제작 취소 전액 반환 진행 상한' },
  { path: 'craft.cancelHalfUpTo', min: 0, max: 1, step: 0.05, category: 'balance', label: '제작 취소 절반 반환 진행 상한' },
  { path: 'craft.qualityGood', min: 0, max: 1, step: 0.01, category: 'balance', label: '제작 품질 좋음 기본 확률' },
  { path: 'craft.scrapReturn', min: 0, max: 1, step: 0.05, category: 'balance', label: '분해 재료 돌려받는 확률' },
  { path: 'craft.levelBonusCap', min: 0, max: 0.3, step: 0.01, category: 'balance', label: '제작 레벨 차 성공 보정 상한' },
  { path: 'craft.qualityGreat', min: 0, max: 0.5, step: 0.01, category: 'balance', label: '제작 품질 훌륭함 기본 확률' },
  { path: 'craft.medicineShortenMin', min: 0, max: 120, step: 5, category: 'balance', label: '상비약 치유 단축(분)' },
  { path: 'craft.hospitalFee', min: 0, max: 200_000, step: 5000, category: 'balance', label: '병원 진료비(원)' },
  // ── 날씨 → 캐스팅·채비 (127차) ──
  { path: 'castWeather.calmMs', min: 0, max: 8, step: 0.5, category: 'balance', label: '바람 무시 임계(m/s)' },
  { path: 'castWeather.closeWaveM', min: 1, max: 6, step: 0.1, category: 'balance', label: '낚시 통제 파고(m)' },
  { path: 'castWeather.closeWindMps', min: 6, max: 25, step: 0.5, category: 'balance', label: '낚시 통제 풍속(m/s)' },
  { path: 'bottom.secondFit', min: 0.3, max: 1, step: 0.05, category: 'balance', label: '바닥 — 둘째로 좋아하는 바닥' },
  { path: 'bottom.otherSoftFit', min: 0.05, max: 1, step: 0.05, category: 'balance', label: '바닥 — 안 사는 무른 바닥' },
  { path: 'presence.seasonAdjacent', min: 0.2, max: 1, step: 0.05, category: 'balance', label: '제철 앞뒤 달 가중' },
  { path: 'presence.seasonOff', min: 0.05, max: 1, step: 0.05, category: 'balance', label: '제철 밖 가중' },
  { path: 'presence.tempSpanC', min: 2, max: 12, step: 0.5, category: 'balance', label: '적수온 밖 하한까지(℃)' },
  { path: 'presence.tempFloor', min: 0, max: 0.5, step: 0.01, category: 'balance', label: '수온 가중 하한' },
  { path: 'presence.seaFloor', min: 0, max: 0.3, step: 0.01, category: 'balance', label: '바다 가중 하한(드물게)' },
  { path: 'presence.storyFloor', min: 0, max: 1, step: 0.05, category: 'balance', label: '이야기 어종 하한' },
  { path: 'presence.rateExponent', min: 0, max: 1, step: 0.05, category: 'balance', label: '존재 → 입질 빈도 지수' },
  { path: 'presence.rateRef', min: 0.1, max: 1, step: 0.05, category: 'balance', label: '빈도를 깎지 않는 존재 비율' },
  { path: 'presence.rateFloor', min: 0.1, max: 1, step: 0.05, category: 'balance', label: '입질 빈도 배율 하한' },
  { path: 'castWeather.distPerMs', min: 0, max: 0.12, step: 0.005, category: 'balance', label: '맞바람 비거리 감소/ms' },
  { path: 'castWeather.scatterPerMs', min: 0, max: 0.3, step: 0.01, category: 'balance', label: '바람 산포 증가/ms' },
  { path: 'castWeather.driftPerMs', min: 0, max: 0.1, step: 0.005, category: 'balance', label: '바람 착수 밀림/ms' },
  { path: 'castWeather.baseScatter', min: 0, max: 0.25, step: 0.005, category: 'balance', label: '기본 산포(거리 비율)' },
  { path: 'castWeather.windCompCap', min: 0, max: 1, step: 0.05, category: 'balance', label: '바람 보정 스킬 상한' },
  { path: 'castWeather.rainCurrentGain', min: 0, max: 1.2, step: 0.05, category: 'balance', label: '강수 유속 가산' },
  { path: 'castWeather.rainSnagGain', min: 0, max: 1.5, step: 0.05, category: 'balance', label: '강수 밑걸림 가산' },
  { path: 'butchery.flipAnimMs', min: 80, max: 500, step: 20, category: 'feel', label: '손질 뒤집기 연출(ms)' },
  { path: 'butchery.guideAnimMs', min: 800, max: 4000, step: 100, category: 'feel', label: '손질 가이드 루프(ms)' },
  { path: 'butchery.actionAnimMs', min: 500, max: 4000, step: 100, category: 'feel', label: '손질 액션 연출(ms)' },
  { path: 'butchery.knifeFollowDelayMs', min: 0, max: 500, step: 20, category: 'feel', label: '포뜨기 칼 딜레이(ms)' },
  { path: 'butchery.knifeFollowSpeedPx', min: 80, max: 600, step: 20, category: 'feel', label: '포뜨기 칼 속도(px/s)' },
  { path: 'butchery.knifeLenPx', min: 40, max: 140, step: 4, category: 'feel', label: '포뜨기 칼 길이(px)' },
  { path: 'butchery.knifeTiltDeg', min: 0, max: 80, step: 2, category: 'feel', label: '포뜨기 칼 기울기(°)' },
  { path: 'butchery.knifeBuryFrac', min: 0, max: 0.6, step: 0.02, category: 'feel', label: '포뜨기 칼 파묻힘 비율' },
  // ── 두족류 손질 (CEPHALOPOD_BUTCHERY_SPEC §10 노출 목록) ──
  // saltAmountBand는 [하한, 상한] 튜플이라 인덱스 경로로 각각 노출한다(getTuning이 o[k]라 동작).
  { path: 'ceph.nerveTolerance', min: 0.02, max: 0.09, step: 0.005, category: 'feel', label: '두족류 시메 허용반경' },
  { path: 'ceph.slitDepthBand', min: 0.015, max: 0.07, step: 0.005, category: 'feel', label: '개복 깊이 밴드' },
  { path: 'ceph.inkBurstSpeed', min: 0.3, max: 1.0, step: 0.05, category: 'balance', label: '먹물 터짐 속도임계' },
  { path: 'ceph.peelBreakPenalty', min: 0.0, max: 0.15, step: 0.01, category: 'balance', label: '껍질 중단 수율감소' },
  { path: 'ceph.boneLiftAngleMax', min: 10, max: 40, step: 1, category: 'feel', label: '갑 들어내기 각도(도)' },
  { path: 'ceph.invertSpeedMax', min: 0.3, max: 1.0, step: 0.05, category: 'feel', label: '문어 외번 속도상한' },
  { path: 'ceph.saltAmountBand.0', min: 0.2, max: 0.9, step: 0.05, category: 'balance', label: '소금 양 하한' },
  { path: 'ceph.saltAmountBand.1', min: 0.7, max: 1.5, step: 0.05, category: 'balance', label: '소금 양 상한' },
  { path: 'ceph.slimeScrubTarget', min: 0.6, max: 1.0, step: 0.05, category: 'balance', label: '점액 제거 목표' },
  { path: 'ceph.unlockSkillLv', min: 0, max: 20, step: 1, category: 'balance', label: '두족류 해금 Lv' },
  { path: 'retrieve.anchorYRatio', min: 0.65, max: 0.75, step: 0.01, category: 'feel', label: '회수 도달 Y비' },
  { path: 'retrieve.growFactor', min: 1.8, max: 2.4, step: 0.05, category: 'feel', label: '회수 최대 배율' },
  { path: 'retrieve.mainLineWidth', min: 0.8, max: 2.5, step: 0.1, category: 'feel', label: '원줄 굵기' },
  { path: 'retrieve.mainLineAlphaFactor', min: 0.4, max: 0.6, step: 0.01, category: 'feel', label: '원줄 α 계수' },
  { path: 'retrieve.sinkCameoMs', min: 400, max: 1200, step: 50, category: 'feel', label: '침강 카메오(ms)' },
  { path: 'seabed.rigClearanceM', min: 0.05, max: 0.4, step: 0.01, category: 'balance', label: '채비-바닥 여유(m)' },
  { path: 'seabed.followRiseMps', min: 1.0, max: 6.0, step: 0.5, category: 'balance', label: '융기 추종 상승' },
  { path: 'zone.sinkMultCap', min: 1.2, max: 2.2, step: 0.05, category: 'balance', label: '조경 침강 상한' },
  { path: 'float.biteFadeSpanPx', min: 14, max: 40, step: 1, category: 'feel', label: '찌 잠김 페이드px' },
  { path: 'subfloat.appearFrom', min: 0.85, max: 0.95, step: 0.01, category: 'feel', label: '수중찌 등장 시점' },
  { path: 'chumThrow.pointCount', min: 9, max: 17, step: 2, category: 'feel', label: '투척점 수' },
  { path: 'chumThrow.cloudBaseR', min: 3, max: 14, step: 1, category: 'feel', label: '밑밥 구름 반경' },
  { path: 'chum.lifetimeMs', min: 20000, max: 180000, step: 5000, category: 'feel', label: '밑밥 수명(ms)' },
  { path: 'chum.currentSinkDamp', min: 0.3, max: 0.85, step: 0.05, category: 'balance', label: '조류 침강 감쇠' },
  { path: 'chum.elongK', min: 0.02, max: 0.5, step: 0.01, category: 'feel', label: '타원 신장 계수' },
  { path: 'chum.tiltMaxDeg', min: 55, max: 80, step: 1, category: 'feel', label: '틸트 최대각' },
  { path: 'chum.rMinorMaxM', min: 0.6, max: 2.0, step: 0.1, category: 'feel', label: '타원 단축 상한' },
  { path: 'chum.coatMs', min: 2000, max: 60000, step: 1000, category: 'feel', label: '지형 코팅(ms)' },
  { path: 'chum.bottomSyncBonus', min: 0, max: 0.5, step: 0.02, category: 'balance', label: '바닥 동조 보너스' },
  { path: 'rod.maxBendRad', min: 0.6, max: 1.6, step: 0.05, category: 'feel', label: '로드 최대 휨' },
  { path: 'rod.maxTipBendDeg', min: 70, max: 110, step: 1, category: 'feel', label: '초릿대 상한각' },
  { path: 'rod.nearGain', min: 0, max: 2, step: 0.05, category: 'feel', label: '근접 벤딩 가산' },
  { path: 'rod.offscreenGain', min: 0, max: 3, step: 0.1, category: 'feel', label: '화면밖 벤딩 가산' },
  { path: 'rod.tipLenRatio', min: 0.3, max: 0.55, step: 0.01, category: 'feel', label: '초릿대 길이비' },
  { path: 'rod.alignRefDeg', min: 10, max: 45, step: 1, category: 'feel', label: '풀벤딩 이탈각' },
  { path: 'rod.latRampPow', min: 1.0, max: 2.5, step: 0.1, category: 'feel', label: '측면 램프 커브' },
  { path: 'rod.foldMax', min: 0.4, max: 1.0, step: 0.05, category: 'feel', label: '전방 말림 축소율' },
  { path: 'chumSync.depthSigmaM', min: 0.3, max: 2.0, step: 0.1, category: 'balance', label: '동조 수심σ(m)' },
  { path: 'chumSync.horizSigmaM', min: 0.5, max: 3.0, step: 0.1, category: 'balance', label: '동조 수평σ(m)' },
  { path: 'chumSync.currentDWeight', min: 0.0, max: 1.0, step: 0.05, category: 'balance', label: '조류 D비중' },
  { path: 'chumSync.syncToBiteMul', min: 0.5, max: 2.0, step: 0.05, category: 'balance', label: '동조→입질 배율' },
  { path: 'chumTypes.powder.sinkRate', min: 0.05, max: 0.5, step: 0.01, category: 'balance', label: '파우더 침강' },
  { path: 'chumTypes.grain.sinkRate', min: 0.1, max: 0.8, step: 0.01, category: 'balance', label: '압맥 침강' },
  { path: 'chumTypes.ball.sinkRate', min: 0.2, max: 1.2, step: 0.01, category: 'balance', label: '경단 침강' },
  { path: 'fight.sideLoadCoef', min: 0.3, max: 1.5, step: 0.05, category: 'balance', label: '측면하중 계수' },
  { path: 'fight.recoverRatePerSec', min: 0.0, max: 0.06, step: 0.005, category: 'balance', label: '스태미나 회복' },
  { path: 'fightPhys.goodResponseMult', min: 0.3, max: 1.0, step: 0.05, category: 'balance', label: '패턴 정대응 감쇠' },
  { path: 'fightPhys.badResponseMult', min: 1.0, max: 2.0, step: 0.05, category: 'balance', label: '패턴 오대응 증폭' },
  { path: 'fightPhys.counterSteerMult', min: 1.0, max: 1.6, step: 0.05, category: 'balance', label: '옆 달림 맞받아 눕히기 하중' },
  { path: 'fightPhys.straightShockMult', min: 0, max: 1.5, step: 0.05, category: 'balance', label: '곧게 겨눔 충격 더함' },
  { path: 'fightPhys.dragCapFrac', min: 0.6, max: 1.0, step: 0.05, category: 'balance', label: '드랙 미끄럼 상한' },
  { path: 'fightPhys.reelDragCapFrac', min: 0.7, max: 1.2, step: 0.01, category: 'balance', label: '릴링 중 드랙 상한' },
  { path: 'fightPhys.shockBreakFrac', min: 1.5, max: 5.0, step: 0.1, category: 'balance', label: '충격 파단 임계(배)' },
  { path: 'fightPhys.shockDragRelief', min: 0, max: 1, step: 0.05, category: 'balance', label: '드랙 여유 충격 완화 지수' },
  { path: 'fightPhys.subdueRefStamina', min: 6, max: 40, step: 1, category: 'balance', label: '대응만으로 제압되는 체급(풀)' },
  { path: 'fightPhys.secondWind.minStamina', min: 6, max: 60, step: 1, category: 'balance', label: '되살아나는 체급(풀)' },
  { path: 'fightPhys.secondWind.recoverFrac', min: 0, max: 0.3, step: 0.01, category: 'balance', label: '되살아날 때 되찾는 스태미나' },
  { path: 'fightPhys.secondWind.bonusDrop', min: 0, max: 80, step: 5, category: 'balance', label: '되살아날 때 덜리는 제압' },
  { path: 'fightPhys.secondWind.warnSec', min: 0, max: 2, step: 0.1, category: 'feel', label: '되살아남 예고(초)' },
  { path: 'fightPhys.escapeRefStamina', min: 3, max: 30, step: 1, category: 'balance', label: '탈출 배수 기준 체급(풀)' },
  { path: 'fightPhys.burstSizeExp', min: 0, max: 3, step: 0.1, category: 'balance', label: '큰 개체 순간 힘 감쇠 지수' },
  { path: 'fightPhys.safeFloorFrac', min: 0, max: 1.0, step: 0.05, category: 'balance', label: '체급 안전대 하한' },
  { path: 'fightPhys.pullIdle', min: 0.05, max: 0.6, step: 0.01, category: 'balance', label: '유영 부하 배수' },
  { path: 'fightPhys.reelLoadKg', min: 0, max: 1.2, step: 0.05, category: 'balance', label: '낚시인 당김(kg)' },
  { path: 'fightPhys.tensionRiseRate', min: 1.0, max: 8.0, step: 0.2, category: 'feel', label: '텐션 상승 속도' },
  { path: 'fightPhys.dragInTimeScale', min: 0.25, max: 1.0, step: 0.05, category: 'feel', label: '끌어오기 슬로우' },
  { path: 'fightPhys.subdueReelRate', min: 3, max: 20, step: 0.5, category: 'balance', label: '제압도 릴링 상승' },
  { path: 'fightPhys.subdueGoodRate', min: 4, max: 30, step: 1, category: 'balance', label: '제압도 정대응 보상' },
  { path: 'fightPhys.subdueFatigueWeight', min: 0.3, max: 1.0, step: 0.05, category: 'balance', label: '제압도 피로 기저' },
  { path: 'fightDist.reelBaseMps', min: 0.8, max: 5.0, step: 0.1, category: 'balance', label: '릴링 회수 속도(m/s)' },
  { path: 'fightDist.reelWeightK', min: 0.1, max: 1.5, step: 0.05, category: 'balance', label: '무게 회수 감쇠' },
  { path: 'fightDist.resistFrac', min: 0.4, max: 2.5, step: 0.05, category: 'balance', label: '저항 세기(회수 대비)' },
  { path: 'fightDist.subdueFleeCut', min: 0.4, max: 1.0, step: 0.05, category: 'balance', label: '제압 도주 감쇠' },
  { path: 'fightDist.patternHoldFrac', min: 0, max: 1.4, step: 0.05, category: 'balance', label: '패턴 중 줄 붙듦' },
  { path: 'fightDist.reelHoldCap', min: 0.3, max: 1.3, step: 0.02, category: 'balance', label: '릴링 중 도주 상한' },
  { path: 'fightPhys.firstPatternSec', min: 0.4, max: 6.0, step: 0.2, category: 'feel', label: '첫 패턴까지(초)' },
  { path: 'fightPhys.escapeFatigueFloor', min: 0.1, max: 1.0, step: 0.05, category: 'balance', label: '탈출 피로 하한' },
  // 133차 — 체형 물리 / 비만도
  { path: 'fightPhys.form.elongated.staticMult', min: 0.3, max: 1.2, step: 0.05, category: 'balance', label: '장어형 정적하중' },
  { path: 'fightPhys.form.elongated.thrashAmp', min: 0, max: 0.9, step: 0.05, category: 'feel', label: '장어형 요동 진폭' },
  { path: 'fightPhys.form.elongated.thrashHz', min: 0.2, max: 3.0, step: 0.1, category: 'feel', label: '장어형 요동 Hz' },
  { path: 'fightPhys.form.elongated.hookOff', min: 1.0, max: 2.5, step: 0.05, category: 'balance', label: '장어형 바늘빠짐' },
  { path: 'fightPhys.form.flat.staticMult', min: 1.0, max: 3.0, step: 0.1, category: 'balance', label: '납작형 정적하중' },
  { path: 'fightPhys.form.deepBody.staticMult', min: 0.8, max: 2.0, step: 0.05, category: 'balance', label: '체고형 정적하중' },
  { path: 'lwr.winterGain', min: 0, max: 0.2, step: 0.01, category: 'balance', label: '겨울 비만도 가산' },
  { path: 'lwr.roeGain', min: 0, max: 0.25, step: 0.01, category: 'balance', label: '산란기 비만도 가산' },
  { path: 'lwr.varianceSd', min: 0, max: 0.12, step: 0.01, category: 'balance', label: '비만도 개체 편차' },
  { path: 'fightDist.landRangeM', min: 1.0, max: 5.0, step: 0.25, category: 'feel', label: '랜딩 판정 거리(m)' },
  { path: 'fightDist.runSpreadDeg', min: 0, max: 85, step: 5, category: 'feel', label: '도주 좌우 편향(도)' },
  { path: 'fightDist.depthRate', min: 0.3, max: 3.0, step: 0.1, category: 'feel', label: '수심 추종 속도' },
  { path: 'hold.liftM', min: 0, max: 0.3, step: 0.01, category: 'feel', label: '뒷줄견제 리프트(m)' },
  { path: 'twitch.riseM', min: 0.3, max: 2.0, step: 0.1, category: 'feel', label: '트위칭 상승(m)' },
  { path: 'twitch.riseSec', min: 0.08, max: 0.6, step: 0.02, category: 'feel', label: '트위칭 상승 시간(초)' },
  { path: 'foam.spreadPx', min: 10, max: 120, step: 2, category: 'feel', label: '포말 분산(px)' },
  { path: 'view.seaBands', min: 6, max: 20, step: 1, category: 'feel', label: '바다 밴드 수' },
  { path: 'view.skyBands', min: 4, max: 20, step: 1, category: 'feel', label: '하늘 밴드 수' },
  { path: 'view.rainSplashPerSec', min: 0, max: 120, step: 2, category: 'feel', label: '수면 빗방울(초당)' },
  { path: 'view.rainRippleMaxPx', min: 4, max: 30, step: 1, category: 'feel', label: '빗방울 물결 크기(px)' },
  { path: 'castAssist.flightTimeX', min: 1, max: 8, step: 0.1, category: 'feel', label: '던지기 날아가는 시계 배율' },
  { path: 'castAssist.reelX', min: 1, max: 8, step: 0.1, category: 'feel', label: '착수 뒤 감기 빠르기 배율' },
  { path: 'castAssist.reelSkillX', min: 0, max: 3, step: 0.1, category: 'feel', label: '감기 숙련 몫(200번에 다 더함)' },
  { path: 'castAssist.lineSettleX', min: 1, max: 3, step: 0.1, category: 'feel', label: '착수 뒤 줄 자리 잡는 시계' },
  { path: 'castAssist.learnSlow', min: 0.2, max: 1, step: 0.05, category: 'feel', label: '「느리게」 황동 근처 빠르기' },
  { path: 'castAssist.chargeX', min: 0.5, max: 3, step: 0.1, category: 'feel', label: '던지기 젖히는 빠르기' },
  { path: 'castAssist.swingX', min: 0.3, max: 2.5, step: 0.1, category: 'feel', label: '던지기 뻗는 빠르기' },
  { path: 'castAssist.fastChargeX', min: 1, max: 3, step: 0.1, category: 'feel', label: '「빠르게」 젖힘 배율' },
  { path: 'castMove.slowMps', min: 0.15, max: 0.6, step: 0.05, category: 'feel', label: '횡이동 서서히(m/s)' },
  { path: 'castMove.normalMps', min: 0.3, max: 1.0, step: 0.05, category: 'feel', label: '횡이동 보통(m/s)' },
  { path: 'castMove.lotsMps', min: 0.6, max: 1.4, step: 0.05, category: 'feel', label: '횡이동 많이(m/s)' },
  { path: 'castMove.boldMps', min: 0.8, max: 2.0, step: 0.05, category: 'feel', label: '횡이동 과감(m/s)' },
  { path: 'fightPull.lateralStagePerSec', min: 20, max: 140, step: 5, category: 'feel', label: '파이트 견인(px/s)' },
  { path: 'leader.holdDeg', min: 10, max: 50, step: 1, category: 'balance', label: '목줄 홀드각' },
  { path: 'leader.curGain', min: 20, max: 90, step: 1, category: 'balance', label: '목줄 조류각 게인' },
  { path: 'leader.maxDeg', min: 55, max: 85, step: 1, category: 'balance', label: '목줄 스트리밍 상한' },
  { path: 'sink.angleK', min: 15, max: 60, step: 1, category: 'balance', label: '라인각 계수' },
  { path: 'sink.weightExp', min: 0.3, max: 0.9, step: 0.05, category: 'balance', label: '라인각 무게지수' },
  { path: 'sink.sweptAngleDeg', min: 60, max: 82, step: 1, category: 'balance', label: '스윕각(도)' },
  { path: 'sink.vTermRefMps.metalJig', min: 0.6, max: 2.2, step: 0.05, category: 'balance', label: '종단속도 메탈지그' },
  { path: 'sink.vTermRefMps.sinker', min: 0.8, max: 2.4, step: 0.05, category: 'balance', label: '종단속도 봉돌' },
  { path: 'sink.vTermWeightExp', min: 0.2, max: 0.7, step: 0.05, category: 'balance', label: '종단속도 무게지수' },
  { path: 'sink.reelAngleDeg', min: 30, max: 60, step: 1, category: 'feel', label: '릴링 상승각' },
  // ── 채집(해루질)·통발 (121차 mockup) ──
  { path: 'forage.spotsPerHundred', min: 1, max: 20, step: 0.5, category: 'balance', label: '채집 스팟 밀도(/100타일)' },
  { path: 'forage.lowTideBonus', min: 1, max: 3, step: 0.1, category: 'balance', label: '간조 밀도 배율' },
  { path: 'forage.baseSuccess', min: 0.3, max: 0.95, step: 0.01, category: 'balance', label: '채집 기본 성공률' },
  { path: 'forage.octopusEscape', min: 0, max: 0.8, step: 0.05, category: 'balance', label: '문어 도주 확률' },
  { path: 'forage.holdMsBase', min: 300, max: 2500, step: 50, category: 'feel', label: '채집 홀드(ms)' },
  { path: 'forage.lampRadiusPer100lm', min: 0.2, max: 1.5, step: 0.05, category: 'feel', label: '랜턴 발견 반경(타일/100lm)' },
  { path: 'forage.enforcementChance', min: 0, max: 1, step: 0.05, category: 'balance', label: '조례 위반 적발 확률' },
  { path: 'law.fines.ordinance.baseWon', min: 0, max: 10_000_000, step: 100_000, category: 'balance', label: '조례 위반 벌금 — 기본(원)' },
  { path: 'law.fines.ordinance.ratio', min: 0, max: 1, step: 0.05, category: 'balance', label: '조례 위반 벌금 — 가진 돈 비율' },
  { path: 'law.fines.ordinance.capWon', min: 0, max: 30_000_000, step: 500_000, category: 'balance', label: '조례 위반 벌금 — 한도(원)' },
  { path: 'law.repeatMaxMult', min: 1, max: 4, step: 0.1, category: 'balance', label: '재범 가중 — 바다 평판 바닥일 때 적발 배수' },
  { path: 'rep.seaVillageFisheryViolation', min: -5, max: 0, step: 0.5, category: 'balance', label: '바다 평판 −/단속 적발' },
  { path: 'rep.harborEnforcementCaught', min: -20, max: 0, step: 1, category: 'balance', label: '항구 신뢰 −/단속 적발' },
  { path: 'forage.toxinPoisonChance', min: 0, max: 1, step: 0.05, category: 'balance', label: '패류독소 식중독 확률' },
  { path: 'trap.lossRiskMult', min: 0, max: 3, step: 0.1, category: 'balance', label: '통발 분실 위험 배율' },
  { path: 'trap.minSoakHours', min: 0, max: 8, step: 0.5, category: 'balance', label: '통발 최소 침지(h)' },
  // 134차 스토리
  { path: 'story.ch1DeadlineDays', min: 30, max: 365, step: 5, category: 'balance', label: 'Ch1 실습생 기한(일)' },
  { path: 'law.enforceRodSell', min: 0, max: 2, step: 1, category: 'balance', label: '낚싯대 판매 차단(0끔/1항상/2법학습후)' },
  { path: 'job.wageMult', min: 0.2, max: 3, step: 0.1, category: 'balance', label: '품삯 배율' },
  { path: 'job.costMult', min: 0.2, max: 3, step: 0.1, category: 'balance', label: '품삯 행동력 소모 배율' },
  { path: 'job.fatigueLimit', min: 50, max: 100, step: 1, category: 'balance', label: '일하기 가능 피로 상한' },
  // ── 우호도·숙련도 (140차) ──
  { path: 'affinity.subGateMin', min: -1, max: 0, step: 0.05, category: 'balance', label: '서브 발주 거절 우호도(미만)' },
  { path: 'affinity.rewardClose', min: 1, max: 2, step: 0.05, category: 'balance', label: '친밀 서브 보상 배율' },
  { path: 'affinity.rewardHostile', min: 0.2, max: 1, step: 0.05, category: 'balance', label: '적대 서브 보상 배율' },
  { path: 'affinity.jobWageSlope', min: 0, max: 0.5, step: 0.01, category: 'balance', label: '품삯 우호도 기울기' },
  { path: 'proficiency.xpMult', min: 0.2, max: 5, step: 0.1, category: 'balance', label: '숙련도 XP 배율' },
  // 136차 스풀·베일 (mockup — 실플레이 조율 대기)
  { path: 'spool.payoutGainMpsPerKg', min: 0.5, max: 6, step: 0.1, category: 'feel', label: '스풀 방출 이득(m/s per kg)' },
  { path: 'spool.maxPayoutMps', min: 1, max: 8, step: 0.1, category: 'feel', label: '스풀 최대 방출(m/s)' },
  { path: 'spool.idlePayoutMps', min: 0, max: 1.5, step: 0.05, category: 'feel', label: '무하중 자연 방출(m/s)' },
  { path: 'spool.curPullK', min: 0.2, max: 4, step: 0.05, category: 'balance', label: '조류 하중 계수(kg per m/s)' },
  { path: 'spool.windPullK', min: 0, max: 0.2, step: 0.005, category: 'balance', label: '바람 하중 계수' },
  { path: 'spool.maxSlackM', min: 1, max: 15, step: 0.5, category: 'feel', label: '여유줄 상한(m)' },
  { path: 'spool.tautFollowRate', min: 0.5, max: 10, step: 0.1, category: 'feel', label: '팽팽 시 끌림 추종(1/s)' },
  { path: 'spool.fightOpenLoadMult', min: 0.02, max: 0.6, step: 0.01, category: 'feel', label: '파이팅 줄 주기 하중 배수' },
  { path: 'spool.fightRunBonus', min: 1, max: 2.5, step: 0.05, category: 'feel', label: '파이팅 줄 주기 도주 배수' },
  { path: 'spool.bailLeakMps', min: 0, max: 0.4, step: 0.01, category: 'balance', label: '베일 휨 누출(m/s)' },
  { path: 'rep.harborCommunityWork', min: 0, max: 10, step: 0.5, category: 'balance', label: '항구 신뢰 +/공동작업' },
  { path: 'rep.seaReleaseUndersize', min: 0, max: 3, step: 0.1, category: 'balance', label: '바다 평판 +/준법 방생' },
  // 144차 — 달리기
  { path: 'vitals.runSpeedMult', min: 1.1, max: 2.0, step: 0.05, category: 'feel', label: '달리기 속도 배율' },
  { path: 'vitals.bigMapWalkMult', min: 1.0, max: 2.0, step: 0.05, category: 'feel', label: '큰 지도 걷기 속도 배율' },
  { path: 'encumbrance.freeKg', min: 10, max: 80, step: 1, category: 'balance', label: '과적 2단계 시작(kg)' },
  { path: 'encumbrance.heavyKg', min: 20, max: 100, step: 1, category: 'balance', label: '과적 3단계 시작(kg)' },
  { path: 'encumbrance.maxKg', min: 30, max: 150, step: 1, category: 'balance', label: '과적 4단계 시작(kg)' },
  { path: 'encumbrance.moveAtHeavy', min: 0.4, max: 1.0, step: 0.05, category: 'balance', label: '3단계 시작 걷기 배율' },
  { path: 'encumbrance.moveAtMax', min: 0.1, max: 0.8, step: 0.05, category: 'balance', label: '4단계 직전 걷기 배율' },
  { path: 'vitals.runFatigueGatePct', min: 50, max: 100, step: 1, category: 'balance', label: '달리기 차단 피로도(%)' },
];

// ── path 유틸 (dev 패널 공용) ──
/** 'a.b.c' 경로의 튜닝 스칼라 조회 */
export function getTuning(path: string): number {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return path.split('.').reduce<any>((o, k) => (o == null ? o : o[k]), TUNING);
}
/** 'a.b.c' 경로의 튜닝 스칼라 설정 (dev 패널 슬라이더) */
export function setTuning(path: string, value: number): void {
  const keys = path.split('.');
  const last = keys.pop() as string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const obj = keys.reduce<any>((o, k) => (o == null ? o : o[k]), TUNING);
  if (obj) obj[last] = value;
}
