/**
 * @file FightingPhase.ts
 * @description 실시간 파이팅 텐션 + 물고기 탈출 방어 상태 머신 (Phase 4, 어종 패턴 확장)
 *
 *  - 원줄 텐션 0~100: 0(Slack) = 바늘 빠짐 / 100(Over) = 줄터짐
 *  - 패턴 1 '바늘털이(jump)': 수면 위로 솟구침 → 릴링을 멈추고 H를 떼어 텐션을 낮출 것
 *    (부시리·농어 등 특정 어종에서 주로 발생 — 어종별 가중치)
 *  - 패턴 2 '여 박기(dive)': 해저 암초로 돌진 → H를 꾹 눌러 버틸 것 (감성돔/우럭/쏨뱅이)
 *  - 패턴 3 '횡이동(lateral)': 좌우로 치고 나가며 여 쓸림 유도 → H를 떼고 드랙으로 버틸 것
 *    (부시리/고등어/전갱이 등 회유어)
 *  - 입 연약도(mouthFragility): 과텐션 시 바늘 빠짐 확률 급증 (전갱이)
 *  - 탈출 공식: P_escape = P_base_escape × M_tension × M_pattern × (1 − A_tackle)
 *
 * **116차 — 물리 텐션 모드** (`weightKg`·`burstMult`·`lineCapacityKg` 지정 시):
 *  텐션 게이지 = **요구 장력(kgf) ÷ 라인 인장강도(kg) × 100**.
 *  요구 장력 = 체중 × (정적 부력분 + 순간가속배수 × 패턴 × 피로 게이트 × **대응 배수**).
 *  - 패턴에 맞게 대응(dive+버티기 / jump+슬랙 / lateral+같은쪽 스티어)하면 요구 장력이 **감쇠**돼
 *    게이지가 오르지 않는다(피드백 3 — 구 모델은 버티기 자체가 텐션을 올렸다).
 *  - 라이트 채비로 큰 고기를 걸면 요구 장력이 라인 강도를 넘어 **터진다**(피드백 4.1). 단 무입력
 *    (드랙 미끄럼)에서는 `dragCapFrac`로 상한 — 고기를 달려 보내며 피로를 기다리는 정석이 성립.
 *  - 어종군 순간가속(돔류 4× · 방어류 5.5× · 광어 2× …)으로 어종 자체 난이도가 갈린다(피드백 4.2).
 *  구 상수 모드(weightKg 미지정)는 그대로 유지 — 레거시 호출 호환.
 *
 * **132차 — 거리 정합 (랜딩 = 거리 / 제압 = 별도 축)**:
 *  구 모델은 `progress`(랜딩 진행도)가 **거리와 무관한 자체 시계**였다(릴링 중 +11/s). 그래서
 *  10m에서 건 고기는 거리가 발앞(하한 1.2m)에 닿아도 진행도가 80%대에 머물러 **발 앞에서
 *  시간이 낭비**됐고, 30m에서는 반대로 진행도가 먼저 100이 되어 한참 먼 데서 제압이 끝났다.
 *  이제 랜딩 진행도는 **호출부가 주입하는 거리 진행도(`landProgress`)** 이고, 이 클래스는
 *  **제압도(`subdue`)** — 피로 잔여 + 패턴 대응 누적 — 만 관리한다.
 *  - `landed`는 `landProgress >= 100`에서만 발생 (거리 = 랜딩의 유일한 시계).
 *  - `subdue`는 도주 속도를 깎고(호출부), 100이면 완전 제압 → 끌어오기.
 *  - `landProgress` 미지정 시 구 동작(제압도 100 = 랜딩)으로 폴백 — 레거시 호출 호환.
 *
 * **133차 — 체형(bodyForm)별 힘·압력**:
 *  같은 체중이라도 형태에 따라 거는 압력이 다르다(사용자 지시 — 갈치 등).
 *  - 정적 하중은 **물살을 받는 면적**: 납작한 광어(×1.9) > 체고형 돔(×1.2) > 장어형 갈치(×0.55)
 *  - 순간 가속은 **직선 추력**: 단면이 가는 장어형은 ×0.62
 *  - 장어·리본형은 대신 **몸을 비틀며 요동(thrash)** 친다 — 요구 장력이 주기적으로 출렁여
 *    게이지를 안전대에 묶어두기 어렵고, 바늘구멍이 넓어져 바늘 빠짐이 잦다(hookOff ×1.45).
 *
 * 순수 TS — 렌더링/브라우저 API 없음.
 */

import { TUNING, type BodyFormKey } from '../config/tuning.js';

export type FightPattern = 'none' | 'jump' | 'dive' | 'lateral';

export interface FightInput {
  dtSec: number;
  /** H키(뒷줄견제/버티기) 유지 */
  holding: boolean;
  /** 릴링 중 (마우스 좌클릭 유지) */
  reeling: boolean;
  /**
   * 로드 스티어 (←=-1 / 없음=0 / →=+1) — 파이트 2D 밀당 (2026-07).
   * 횡이동(lateral) 러닝 방향과 **같은 쪽으로 눕히면** 측면하중이 줄어 텐션 완화(버티기),
   * **반대쪽(카운터 스티어 · 사이드 프레셔)** 은 하중이 조금 더 걸리는 대신(`counterSteerMult` — 드랙이 받는다) 물고기 머리를 돌려 제압(진행 보너스).
   * 374(2) 둘 다 맞는 수다 — 달리는 쪽에 테트라포드 · 여가 있으면 반대로, 드랙이 울 만큼 버거우면 따라.
   */
  steerDir?: -1 | 0 | 1;
  /** 피로 페이즈 추진 게이트 (FishFatigueModel.thrustGate — 0.2~1.5). 미지정 = 1 */
  thrustGate?: number;
  /**
   * 132차 — **거리 기반 랜딩 진행도(0~100)**. 호출부가 `(1 − distM/hookDistM) × 100`으로 주입한다.
   * 지정하면 `landed`는 이 값이 100일 때만 발생(거리 = 랜딩의 유일한 시계). 미지정 = 레거시 폴백.
   */
  landProgress?: number;
  /** 132차 — 피로 잔여 비율(0~1, FishFatigueModel.ratio). 제압도 기저가 된다. 미지정 = 1(생생함) */
  fatigueRatio?: number;
  /**
   * 136차 — **스풀 개방(줄 주기, R 홀드)**. 베일을 열어 물고기가 원하는 방향으로 달리게 둔다.
   * 요구 장력이 `TUNING.spool.fightOpenLoadMult` 배로 떨어져 텐션이 급격히 빠지고,
   * 바늘털이(jump) 정대응으로 인정된다. 대가는 **거리 손실 + 제압도 정체 + 슬랙 바늘빠짐 위험**.
   */
  spoolOpen?: boolean;
  /**
   * 371(6) — **지금 드랙(kg) · 릴 노브(마우스 휠)**. 지정하면 이 값 하나가 드랙이다(줄 세기 몫 상수를 쓰지 않는다).
   * 요구 장력이 드랙을 넘으면 스풀이 미끄러져 장력은 드랙에서 멈추고 넘친 만큼(`dragSlipKg`) 고기가 줄을 끌고 나간다.
   * 줄이 터지는 것은 드랙을 줄보다 세게 잠갔을 때(장력이 줄 세기에 닿음)와 드랙이 못 따라가는 순간 충격뿐이다.
   * 릴 최대 드랙(`reelDragKg`)보다 세게 잠글 수는 없다. 미지정 = 옛 규칙(줄 세기 × 0.85 / 감는 중 0.97).
   */
  dragKg?: number;
  /**
   * 374(2) **대의 완충(0~1)** — 대와 대 끝에서 나가는 줄이 이루는 각으로 호출부가 정한다(사용자 결정 「곧게 겨눔 — 넣는다」).
   * 1 = 대가 줄에 대해 크게 휘어 몸부림을 받아 낸다 · 0 = 대 끝을 고기 쪽으로 곧게 겨눠 휨이 없다(줄이 터지는 대표 실수).
   * 순간 가속(몸부림) 몫이 `1 + straightShockMult × (1 − 완충)`배로 줄에 간다. 미지정 = 1(옛 호출부 그대로).
   */
  rodCushion?: number;
}

export type FightEvent = 'none' | 'landed' | 'escaped' | 'line_break' | 'hook_off';

/** 현재 패턴에 대한 플레이어 대응 판정 (UI 피드백용) */
export type FightResponse = 'good' | 'bad' | 'neutral';

export interface FightStatus {
  tension: number;
  /** 랜딩 진행도 0~100 — 132차부터 **거리 진행도**(호출부 주입). 미주입 시 제압도와 동일 */
  progress: number;
  /** 132차 — 제압도 0~100 (피로 잔여 + 패턴 대응 누적). 100 = 완전 제압 → 끌어오기 */
  subdue: number;
  pattern: FightPattern;
  patternTimeLeft: number;
  event: FightEvent;
  escapeProbPerSec: number;
  /** 횡이동(lateral) 러닝 방향 (-1=좌 / +1=우) — 스티어 정렬 판정·2D 무대 렌더용 */
  lateralDir: -1 | 1;
  /** 물리 모드 — 요구 장력(kgf) / 라인 강도(kg) / 대응 판정. 구 모드는 0·0·neutral */
  demandKg: number;
  lineCapKg: number;
  response: FightResponse;
  /**
   * 210차 — 릴 드랙이 미끄러지는 양(kg) — 요구 장력이 릴 드랙을 넘친 만큼. 0 = 안 미끄러짐.
   * 호출부(거리 물리)가 이만큼 줄을 내주고 감기를 헛돌게 한다.
   */
  dragSlipKg: number;
  /**
   * 382차 — 고기 혼자 당기는 힘(kgf) — 낚시인이 감는 하중 · 버티기 · 늦춤을 더하기 전.
   * 이것이 드랙을 넘을 때만 고기가 줄을 끌고 나간다(감는 하중으로 넘친 몫은 스풀이 헛돌 뿐 — 호출부).
   */
  fishPullKg: number;
  /** 210차 — 지금 적용 중인 드랙(kg) — 줄 강도 × 드랙 상한과 릴 최대 드랙 중 약한 쪽 */
  dragKg: number;
  /**
   * 슬랙 바늘빠짐 위험도 0~1 (136차). 1이 되는 순간 `hook_off`.
   * 줄을 주는 동안 **경고를 눈으로 볼 수 있어야** 억울하지 않다 — HUD가 이 값을 그린다.
   */
  slackRisk: number;
  /** 371(6) 이 고기 · 이 드랙에서 「느슨함」이 시작되는 게이지 값(안전 구간 아래 끝 — 드랙을 풀면 함께 내려간다) */
  safeMinPct: number;
}

export interface FightingFishSpec {
  /** 물고기 힘 계수 (0.1 ~ 1.15) */
  powerFactor: number;
  /** 채비 완성도 A_tackle (0~1, 높을수록 탈출 억제) */
  tackleA?: number;
  /** 기본 탈출 확률 (초당) */
  baseEscapePerSec?: number;
  /** 패턴 가중치 (jump/dive/lateral) — 미지정 시 균등 낮음 */
  patternWeights?: { jump: number; dive: number; lateral: number };
  /** 패턴 발동 간격 배율 (1.0 표준, 낮을수록 잦음) */
  intervalMult?: number;
  /** 입 연약도 (0~1) — 과텐션 시 바늘 빠짐 증가 */
  mouthFragility?: number;
  /** 116차 물리 모드 — 개체 무게(kg) */
  weightKg?: number;
  /** 어종군 순간가속 배수 (체중 대비 — TUNING.fightPhys.burst[fightGroupOf(id)]) */
  burstMult?: number;
  /** 라인 인장강도(kg) — 원줄·목줄 중 약한 쪽 (lineStrengthKg) */
  lineCapacityKg?: number;
  /** 133차 — 체형 (fightBodyFormOf). 미지정 = 'roundish'(배수 전부 1) */
  bodyForm?: BodyFormKey;
  /**
   * 210차 — 릴 최대 드랙(kg). 줄 강도 × 드랙 상한보다 약하면 **릴이 먼저 미끄러진다** —
   * 요구 장력이 이 값에서 막혀 줄은 지키지만, 넘친 만큼(`dragSlipKg`) 고기가 줄을 끌고 나간다. 미지정 = 줄만 본다.
   */
  reelDragKg?: number;
  /** 222차 「드랙 제어」 — 텐션이 오르는 속도를 이 배수로 나눈다(1 = 그대로) */
  tensionResist?: number;
  /** 324차 — 대응만으로 채울 수 있는 제압도 상한(`fightSubdueBonusCap` · 미지정 = 100). 큰 고기는 나머지를 지치게 해서 채운다 */
  subdueBonusCap?: number;
  /** 210차 — 기어 배율(`reelGearK` — 한 바퀴 회수 길이 / 기준 릴). 감는 중 하중에 곱한다. 미지정 = 1 */
  reelGearK?: number;
}

/** 안정 텐션 구간 */
const SAFE_MIN = 30;
const SAFE_MAX = 80;
/** 패턴 간격 기본 (초) — 이전(2.5~6초)보다 완화 */
const PATTERN_BASE_MIN = 3.6;
const PATTERN_BASE_SPAN = 4.6;

export class FightingPhase {
  tension = 50;
  /** 랜딩 진행도 0~100 — 132차부터 거리 진행도(호출부 주입) 미러 */
  progress = 0;
  /** 제압도 0~100 — 피로 잔여 기저 + 대응 누적 */
  subdue = 0;
  /** 대응·릴링으로 쌓인 제압 보너스 (음수 가능 — 오대응 누적) */
  private subdueBonus = 0;
  pattern: FightPattern = 'none';
  /** 횡이동 러닝 방향 — lateral 패턴 추첨 시 좌/우 결정 */
  private lateralDir: -1 | 1 = 1;
  private patternTimer = 0;
  private nextPatternIn: number;
  private done = false;
  private slackTimer = 0;
  private slackRisk = 0;
  private lastDemandKg = 0;
  private lastFishPullKg = 0;
  /** 210차 — 릴 드랙 미끄럼(kg) · 지금 드랙(kg) */
  private lastDragSlipKg = 0;
  private lastDragKg = 0;
  /** 371(6) 지난 걸음의 노브 드랙(kg · 0 = 옛 규칙) */
  private knobDragKg = 0;
  private lastResponse: FightResponse = 'neutral';

  private readonly power: number;
  private readonly tackleA: number;
  private readonly baseEscape: number;
  private readonly weights: { jump: number; dive: number; lateral: number };
  private readonly intervalMult: number;
  private readonly fragility: number;
  /** 물리 모드 파라미터 (없으면 구 상수 모드) */
  private readonly weightKg: number;
  private readonly burst: number;
  private readonly lineCapKg: number;
  private readonly physical: boolean;
  /** 210차 — 릴 최대 드랙(kg, 0 = 줄만) · 기어 배율 */
  private readonly reelDragKg: number;
  private readonly tensionResist: number;
  private readonly subdueBonusCap: number;
  private readonly gearK: number;
  /** 체형 배수 (정적하중·추력·요동·바늘빠짐) */
  private readonly form: typeof TUNING.fightPhys.form[BodyFormKey];
  /** 요동 위상 (장어·리본형 텐션 출렁임) */
  private thrashPhase = Math.random() * Math.PI * 2;
  /** 324차 — 이번 틱의 충격 파단 임계(kg) */
  private lastShockCapKg = 0;

  constructor(fish: FightingFishSpec) {
    this.power = fish.powerFactor;
    this.tackleA = fish.tackleA ?? 0.7;
    this.baseEscape = fish.baseEscapePerSec ?? 0.05;
    this.weights = fish.patternWeights ?? { jump: 0.15, dive: 0.45, lateral: 0.4 };
    this.intervalMult = fish.intervalMult ?? 1.15;
    this.form = TUNING.fightPhys.form[fish.bodyForm ?? 'roundish'] ?? TUNING.fightPhys.form.roundish;
    this.fragility = (fish.mouthFragility ?? 0.15) * this.form.hookOff;
    this.weightKg = fish.weightKg ?? 0;
    this.burst = fish.burstMult ?? 2.2;
    this.lineCapKg = fish.lineCapacityKg ?? 0;
    this.physical = this.weightKg > 0 && this.lineCapKg > 0;
    this.reelDragKg = fish.reelDragKg ?? 0;
    this.tensionResist = Math.max(1, fish.tensionResist ?? 1);
    this.subdueBonusCap = Math.max(0, Math.min(100, fish.subdueBonusCap ?? 100));
    this.gearK = fish.reelGearK ?? 1;
    // 132차 — **첫 패턴은 챔질 직후**(훅셋 버스트). 구 구현은 첫 패턴까지 4.7~10.7초가 걸려
    //   가까운 거리에서 건 고기는 패턴을 한 번도 못 보고 끌려왔다(= 상호작용 없는 파이트).
    this.nextPatternIn = TUNING.fightPhys.firstPatternSec * (0.6 + Math.random() * 0.8);
  }

  /** 어종 가중치 기반 패턴 추첨 */
  private pickPattern(): FightPattern {
    const total = this.weights.jump + this.weights.dive + this.weights.lateral;
    if (total <= 0) return 'dive';
    let roll = Math.random() * total;
    roll -= this.weights.jump;
    if (roll <= 0) return 'jump';
    roll -= this.weights.dive;
    if (roll <= 0) return 'dive';
    return 'lateral';
  }

  /** 현재 패턴에 대한 대응 판정 — 텐션 감쇠/증폭과 탈출 배수가 공유 */
  private judgeResponse(holding: boolean, reeling: boolean, steer: -1 | 0 | 1, spoolOpen = false): FightResponse {
    // 줄 주기(스풀 개방)는 바늘털이 정대응 — 텐션을 빼 바늘 구멍이 벌어지지 않게 한다.
    // 반대로 여 박기(dive)에서는 줄을 내주면 고기가 그대로 여로 파고든다(오대응).
    switch (this.pattern) {
      case 'dive': return spoolOpen ? 'bad' : holding ? 'good' : 'bad';
      case 'jump': return (spoolOpen || (!reeling && !holding)) ? 'good' : 'bad';
      case 'lateral':
        if (holding) return 'bad';
        if (steer === this.lateralDir) return 'good';
        return 'neutral';
      default: return 'neutral';
    }
  }

  /**
   * 324차 — 제압된 큰 고기가 다시 힘을 쓴다(되살아남). 대응 몫을 덜어 내고 패턴 하나를 바로 일으킨다.
   * 지친 고기는 뛰어오르지 못한다 — 여 박기 · 횡이동만(그 어종의 패턴 가중대로 뽑는다).
   * @returns 일으킨 패턴
   */
  revive(bonusDrop: number, patternSec: number, rnd: () => number = Math.random): FightPattern {
    if (this.done) return 'none';
    this.subdueBonus = Math.max(-40, this.subdueBonus - Math.max(0, bonusDrop));
    const d = Math.max(0, this.weights.dive), l = Math.max(0, this.weights.lateral);
    this.pattern = d + l <= 0 || rnd() * (d + l) < d ? 'dive' : 'lateral';
    if (this.pattern === 'lateral') this.lateralDir = rnd() < 0.5 ? -1 : 1;
    this.patternTimer = Math.max(0.5, patternSec);
    this.slackTimer = 0;
    this.slackRisk = 0;
    return this.pattern;
  }

  update(input: FightInput): FightStatus {
    if (this.done) return this.status('none', 0);
    const { dtSec, holding, reeling } = input;
    const steer = input.steerDir ?? 0;

    // ── 패턴 스케줄링 ──
    if (this.pattern === 'none') {
      this.nextPatternIn -= dtSec;
      if (this.nextPatternIn <= 0) {
        this.pattern = this.pickPattern();
        this.patternTimer = 1.6 + Math.random() * 1.4;
        if (this.pattern === 'lateral') this.lateralDir = Math.random() < 0.5 ? -1 : 1;
      }
    } else {
      this.patternTimer -= dtSec;
      if (this.patternTimer <= 0) {
        this.pattern = 'none';
        this.nextPatternIn = (PATTERN_BASE_MIN + Math.random() * PATTERN_BASE_SPAN) * this.intervalMult;
      }
    }

    const response = this.judgeResponse(holding, reeling, steer, !!input.spoolOpen);
    this.lastResponse = response;

    if (this.physical) {
      this.updateTensionPhysical(input, response);
    } else {
      this.updateTensionLegacy(input);
    }

    // ── 로드 스티어 밀당 (횡이동 러닝 중) — 제압도 쪽만 (텐션은 위 모델이 담당) ──
    if (this.pattern === 'lateral' && steer !== 0) {
      if (steer === this.lateralDir) this.subdueBonus += 4 * dtSec;    // 버티기 성공 — 하락분 상쇄
      else {
        this.subdueBonus += 7 * dtSec;                                 // 제압 — 위험을 감수한 전진
        if (!this.physical) this.tension += 19 * dtSec;
      }
    }

    this.tension = Math.max(0, Math.min(100, this.tension));

    // ── 제압도(subdue) 누적 — 132차: 랜딩(거리)과 분리된 "얼마나 굴복시켰나" 축 ──
    //  기저 = 피로 잔여의 역수(지칠수록 제압), 여기에 플레이어 대응 누적(보너스)을 더한다.
    //  "패턴/저항에 적절히 대처하면 제압 확률이 올라간다"(사용자 요구 3)를 이 누적이 담당.
    const P = TUNING.fightPhys;
    if (reeling) {
      const inSafe = this.tension >= this.safeMin() && this.tension <= SAFE_MAX;
      this.subdueBonus += (inSafe ? P.subdueReelRate : P.subdueReelRate * 0.28)
        * dtSec * (1.25 - this.power * 0.45);
    } else if (!holding) {
      this.subdueBonus -= P.subdueDecay * dtSec;
    }
    if (response === 'good') this.subdueBonus += P.subdueGoodRate * dtSec;
    else if (response === 'bad') this.subdueBonus -= P.subdueBadRate * dtSec;
    // 다이브 중 견제하지 않으면 여로 파고듦 (제압도 급락)
    if (this.pattern === 'dive' && !holding) this.subdueBonus -= P.subdueDiveLoss * dtSec;
    this.subdueBonus = Math.max(-40, Math.min(this.subdueBonusCap, this.subdueBonus));

    const fatigueRatio = input.fatigueRatio ?? 1;
    this.subdue = Math.max(0, Math.min(100,
      (1 - fatigueRatio) * 100 * P.subdueFatigueWeight + this.subdueBonus));

    // 랜딩 진행도 = 거리 진행도(호출부 주입). 미주입 시 구 동작(제압도 = 랜딩)으로 폴백.
    this.progress = input.landProgress !== undefined
      ? Math.max(0, Math.min(100, input.landProgress))
      : this.subdue;

    // ── 종료 판정: 텐션 한계 ──
    if (this.tension >= 100) return this.finish('line_break');
    if (this.physical) {
      // 물리 모드 — 느슨함이 지속돼야 바늘이 빠진다 (순간 0 = 즉사 아님).
      //  ⚠ 132차 수정: **게이지를 애초에 임계까지 올릴 수 없는 체급**에는 이 규칙이 성립하지
      //    않는다. 24g 복섬은 최대 요구 장력이 3kg 원줄의 2%라, 구 구현에서는 바늘털이(jump)에
      //    정대응(슬랙)하기만 하면 1.5초 뒤 **반드시** 바늘이 빠졌다(시뮬 실측 67%).
      //    "느슨하게 줬다"가 성립하려면 원래 걸 수 있는 장력이 임계보다 충분히 커야 한다.
      if (this.maxDemandPct() > P.slackHookOffBelow * 1.5) {
        if (this.tension < P.slackHookOffBelow) {
          // 136차 — **줄 주기(R)는 조작이지 실수가 아니다.** 의도적으로 내주는 동안에는
          //   초릿대·드랙이 최소 장력을 붙들고 있다고 보고 타이머를 천천히 채운다
          //   (1.5초 → 3.75초). 그래도 계속 주기만 하면 결국 바늘은 빠진다.
          this.slackTimer += dtSec * (input.spoolOpen ? P.slackOpenGraceMult : 1);
        } else this.slackTimer = 0;
        this.slackRisk = Math.min(1, this.slackTimer / P.slackHookOffSec);
        if (this.slackTimer >= P.slackHookOffSec) return this.finish('hook_off');
      } else { this.slackTimer = 0; this.slackRisk = 0; }
    } else if (this.tension <= 0) {
      return this.finish('hook_off');
    }
    if (this.progress >= 100) return this.finish('landed');

    // ── 입 연약도: 과텐션 시 바늘 빠짐 (전갱이 등) ──
    if (this.tension > 85 && Math.random() < this.fragility * 0.45 * dtSec) {
      return this.finish('hook_off');
    }

    // ── 탈출 공식 ──
    // 133차 — 안전대 하한은 **체급 보정**(safeMin). 못 거는 장력을 못 걸었다고 벌하지 않는다.
    const safeMin = this.safeMin();
    const tensionDeviation = this.tension < safeMin
      ? (safeMin - this.tension) / Math.max(1, safeMin)
      : this.tension > SAFE_MAX ? (this.tension - SAFE_MAX) / (100 - SAFE_MAX) : 0;
    const mTension = 1 + tensionDeviation * 2.5;
    let mPattern = 1;
    if (this.pattern === 'jump' && response === 'bad') mPattern = 3.0;      // 바늘털이 대응 실패
    if (this.pattern === 'dive' && response === 'bad') mPattern = 2.2;      // 여 박기 대응 실패
    if (this.pattern === 'lateral' && response === 'bad') mPattern = 2.4;   // 횡이동 중 강제 제동 → 쓸림
    // 132차 — 지친 고기는 바늘을 털지 못한다. 거리가 멀수록 파이트가 길어지는 만큼
    //   초당 일정 확률을 그대로 두면 **먼 거리 = 탈출 폭증**이 된다(30m 실측 30%).
    //   피로 잔여에 비례시켜 공방이 길어질수록 탈출 압력이 잦아들게 한다.
    const mFatigue = P.escapeFatigueFloor + (1 - P.escapeFatigueFloor) * fatigueRatio;
    const escapeProb = this.baseEscape * mTension * mPattern * mFatigue * (1 - this.tackleA);

    if (Math.random() < escapeProb * dtSec) {
      return this.finish('escaped');
    }

    return this.status('none', escapeProb);
  }

  /**
   * 물리 텐션 — 요구 장력(kgf)을 라인 강도로 나눠 게이지 목표를 만들고 부드럽게 추종한다.
   * 구조: 체중 × (정적 + 순간가속 × 패턴 × 피로 × 대응) → 입력 부하(릴링/버티기/슬랙) → 드랙 상한.
   */
  private updateTensionPhysical(input: FightInput, response: FightResponse): void {
    const P = TUNING.fightPhys;
    const { dtSec, holding, reeling } = input;
    const gate = input.thrustGate ?? 1;
    const patternMult = this.pattern === 'dive' ? P.pullDive
      : this.pattern === 'lateral' ? P.pullLateral
      : this.pattern === 'jump' ? P.pullJump
      : P.pullIdle;
    // 374(2) 옆 달림에 맞받아 눕히기(사이드 프레셔) — 머리를 돌려 빨리 제압하는 대신 하중이 조금 더 걸린다(드랙이 받아 낸다).
    //   따라 눕히기 = 정대응(×0.6 · 힘을 뺀다 — 고기는 계속 달리고 줄이 나간다). 둘 다 맞는 수(사용자 결정 「둘 다 맞는 수」).
    const counter = this.pattern === 'lateral' && (input.steerDir ?? 0) === -this.lateralDir;
    const respMult = response === 'good' ? P.goodResponseMult : response === 'bad' ? P.badResponseMult : counter ? P.counterSteerMult : 1;
    // 374(2) 대의 완충 — 곧게 겨누면 몸부림이 휨에 먹히지 않고 줄로 바로 간다
    const shockK = 1 + P.straightShockMult * (1 - Math.max(0, Math.min(1, input.rodCushion ?? 1)));
    // 133차 — 체형: 정적 하중 = 물살 받는 면적 / 순간 가속 = 직선 추력
    let demand = this.weightKg * (P.staticFrac * this.form.staticMult
      + this.burst * this.form.burst * patternMult * gate * respMult * shockK);
    // 몸을 비트는 어종(장어·리본형)은 요구 장력이 주기적으로 출렁인다 — 지치면(gate↓) 잦아든다
    if (this.form.thrashAmp > 0) {
      this.thrashPhase += dtSec * this.form.thrashHz * Math.PI * 2;
      demand *= 1 + Math.sin(this.thrashPhase) * this.form.thrashAmp * Math.min(1, gate);
    }
    this.lastFishPullKg = demand;
    // 210차 — 하이기어(한 바퀴에 많이 감는 릴)는 감는 동안 더 당긴다
    if (reeling) demand = demand * P.reelLoadMult + P.reelLoadKg * Math.pow(this.gearK, TUNING.reelFight.gearLoadExp);
    else if (!holding) demand *= P.slackMult;
    // 136차 — 스풀 개방: 줄이 나가는 동안에는 하중이 로드·라인에 실리지 않는다.
    //   릴링/홀드보다 **뒤에** 곱해야 "감으면서 스풀을 열어도 안전"이 성립하지 않는다.
    if (input.spoolOpen) demand *= TUNING.spool.fightOpenLoadMult;
    if (holding && this.pattern !== 'dive') demand *= P.holdStiffMult;
    // ── 드랙 (133차 재정의) ──
    //  드랙은 **릴을 감는 중에도** 미끄러진다(스풀 역회전) — 구 모델은 릴링 중 상한이 아예
    //  없어서 "감고 있으면 무조건 터지는" 상태였다(1.8kg 감성돔 + 1.5호 목줄 랜딩 0/300).
    //  대신 요구 장력이 라인 강도의 shockBreakFrac 배를 넘는 **충격 하중**은 드랙이 풀리는
    //  속도로 못 따라가 그대로 파단된다 — 라이트 채비 대물(116차 4.1)과 패턴 오대응이 여기서
    //  터진다. 일상적인 파단은 이제 "한계 텐션에서 릴링 강행"(과부하)이 담당한다.
    //  210차 — 릴 최대 드랙이 줄 쪽 상한보다 약하면 **릴이 먼저 미끄러진다**. 줄은 지키지만
    //  넘친 장력만큼(dragSlipKg) 고기가 줄을 끌고 나간다(거리 물리는 호출부). 충격 하중은 그대로 터진다.
    //  371(6) — 노브 드랙(`input.dragKg`)이 오면 그것이 드랙이다. 줄 세기 몫 상수는 옛 호출부만 쓴다.
    const knob = input.dragKg !== undefined && input.dragKg > 0;
    const lineDrag = knob ? input.dragKg! : this.lineCapKg * (reeling ? P.reelDragCapFrac : P.dragCapFrac);
    const dragKg = this.reelDragKg > 0 ? Math.min(lineDrag, this.reelDragKg) : lineDrag;
    this.lastDragKg = dragKg;
    this.lastDragSlipKg = 0;
    this.knobDragKg = knob ? dragKg : 0;
    //  324차 — 릴 드랙이 줄보다 훨씬 약하게 물린 채비(큰 고기 채비 — 합사 12호 108kg에 드랙 30kg)는
    //  스풀이 일찍 돌기 시작해 충격을 드랙이 먼저 받아 낸다. 충격 임계가 √(줄 쪽 상한 ÷ 릴 드랙)배로 는다.
    //  릴 드랙이 줄 쪽 상한 이상인 채비(대부분의 옛 채비)는 그대로다.
    //  371(6) 노브 드랙도 같은 이치 — 드랙을 풀어 둘수록 스풀이 일찍 돌아 충격을 먼저 받아 낸다.
    const lineDragBase = this.lineCapKg * P.dragCapFrac;
    const slipAt = knob ? dragKg : this.reelDragKg;
    const shockRelief = slipAt > 0 && slipAt < lineDragBase
      ? Math.pow(lineDragBase / slipAt, P.shockDragRelief) : 1;
    this.lastShockCapKg = this.lineCapKg * P.shockBreakFrac * shockRelief;
    if (demand <= this.lastShockCapKg) {
      if (knob ? demand > dragKg : (this.reelDragKg > 0 && this.reelDragKg < lineDrag && demand > this.reelDragKg)) {
        this.lastDragSlipKg = demand - (knob ? dragKg : this.reelDragKg);
      }
      demand = Math.min(demand, dragKg);
    }
    this.lastDemandKg = demand;
    const target = Math.max(0, Math.min(140, demand / this.lineCapKg * 100));
    const rate = target > this.tension ? P.tensionRiseRate / this.tensionResist : P.tensionFallRate;
    this.tension += (target - this.tension) * Math.min(1, dtSec * rate);
  }

  /**
   * 이 체급이 이 라인에 **걸 수 있는 최대 요구 장력**(게이지 %). 체급 게이트의 단일 소스 —
   * 슬랙 바늘 빠짐(132차)과 슬랙 탈출 가중(133차)이 함께 쓴다.
   */
  private maxDemandPct(): number {
    if (!this.physical) return 100;
    return this.weightKg
      * (TUNING.fightPhys.staticFrac * this.form.staticMult + this.burst * this.form.burst)
      / this.lineCapKg * 100;
  }

  /**
   * 체급 보정 안전대 하한 — 이 체급이 걸 수 있는 최대 장력의 safeFloorFrac (상한 SAFE_MIN).
   * 소형어가 영영 "느슨함" 판정을 받아 탈출·제압 지연을 겪던 것을 해소(133차).
   */
  private safeMin(): number {
    if (!this.physical) return SAFE_MIN;
    let floor = Math.min(SAFE_MIN, this.maxDemandPct() * TUNING.fightPhys.safeFloorFrac);
    // 324차 — 릴 드랙이 줄보다 훨씬 약하면(굵은 합사 + 드랙 한계) 드랙이 미끄러져 게이지를 안전대까지 올릴 수 없다.
    //   「못 거는 장력을 못 걸었다고 벌하지 않는다」(133차)와 같은 이치 — 드랙이 허락하는 장력의 80%를 하한으로 본다.
    if (this.reelDragKg > 0) floor = Math.min(floor, this.reelDragKg / this.lineCapKg * 100 * TUNING.fightPhys.safeDragFrac);
    //   371(6) 노브 드랙을 풀어 두었어도 같다 — 드랙이 허락하는 장력의 80%가 하한(풀어 둔 드랙을 「느슨함」으로 벌하지 않는다).
    if (this.knobDragKg > 0) floor = Math.min(floor, this.knobDragKg / this.lineCapKg * 100 * TUNING.fightPhys.safeDragFrac);
    return floor;
  }

  /** 구 상수 모드 (레거시 호출 호환) */
  private updateTensionLegacy(input: FightInput): void {
    const { dtSec, holding, reeling } = input;
    let fishPull = 14 + this.power * 34;
    if (this.pattern === 'dive') fishPull *= 1.7;
    if (this.pattern === 'lateral') fishPull *= 1.35;
    if (this.pattern === 'jump') fishPull *= 0.5;
    if (reeling) this.tension += (16 + fishPull * 0.45) * dtSec;
    if (holding) this.tension += (10 + fishPull * 0.3) * dtSec;
    if (!reeling && !holding) this.tension -= (24 + this.power * 10) * dtSec;
    if (this.pattern === 'jump' && (reeling || holding)) this.tension += 26 * dtSec;
    if (this.pattern === 'lateral' && holding) this.tension += 22 * dtSec;
    if (this.pattern === 'lateral' && (input.steerDir ?? 0) === this.lateralDir) this.tension -= 15 * dtSec;
  }

  private finish(event: FightEvent): FightStatus {
    this.done = true;
    return this.status(event, 0);
  }

  private status(event: FightEvent, escapeProbPerSec: number): FightStatus {
    return {
      tension: this.tension,
      progress: this.progress,
      subdue: this.subdue,
      pattern: this.pattern,
      patternTimeLeft: Math.max(0, this.patternTimer),
      event,
      escapeProbPerSec,
      lateralDir: this.lateralDir,
      demandKg: this.lastDemandKg,
      lineCapKg: this.lineCapKg,
      dragSlipKg: this.lastDragSlipKg,
      fishPullKg: this.lastFishPullKg,
      dragKg: this.lastDragKg,
      response: this.lastResponse,
      slackRisk: this.slackRisk,
      safeMinPct: this.physical ? this.safeMin() : SAFE_MIN,
    };
  }
}
