/**
 * @file KarmaStore.ts
 * @description 356 C — 보이지 않는 운(세이브에 숫자 하나 — `GameState` SaveData `karma`). 규칙은 core `rules/Karma.ts`.
 *
 * - 행실이 움직이고(`add`) 이야기 하루가 지날 때마다 1/4씩 0으로 돌아간다(`onStoryDay` — 잠으로 하루가 간다).
 * - 바뀌는 것은 날마다 둘 ~ 셋 갈래(`mult`) — 입질 · 드문 고기 · 큰 개체 · 장비 고장 · 밑걸림. 화면 어디에도 나오지 않는다.
 * - 꽃병: 싱싱한 꽃이 꽂힌 꽃병이 있으면 하룻밤 지날 때 한 번(여럿이어도 한 번 — 사용자 결정).
 */
import { karmaAdd, karmaAfterNights, karmaMults, karmaHint, type KarmaSource, type KarmaEffectKind } from '@tra/core';

export interface KarmaSave { v: number; day: number }

class KarmaStoreImpl {
  private v = 0;
  private day = 0;
  /** 꽃병 판정 — 집 상태가 넘겨준다(순환 import 회피) */
  vaseFresh: () => boolean = () => false;
  /** 캐릭터 씨앗(같은 날이라도 사람마다 갈래가 다르게) */
  seed: () => string = () => '';

  add(src: KarmaSource, times = 1): void { this.v = karmaAdd(this.v, src, times); }

  /** 이야기 하루가 바뀌었을 때 — 지난 밤만큼 0으로 돌아가고 꽃병이 한 번 쌓는다 */
  onStoryDay(day: number): void {
    if (day <= this.day) { this.day = day; return; }
    const nights = day - this.day;
    this.day = day;
    if (this.vaseFresh()) this.add('vase_night');
    this.v = karmaAfterNights(this.v, nights);
  }

  /** 오늘 그 갈래의 배율(듣지 않으면 1) */
  mult(kind: KarmaEffectKind): number { return karmaMults(this.v, this.day, this.seed())[kind]; }

  /** 노인의 한마디(운이 아주 높거나 낮을 때만) */
  hint(pick = Math.random()): readonly [string, string] | null { return karmaHint(this.v, pick); }

  /** dev · 검증 */
  get value(): number { return this.v; }
  devSet(v: number): void { this.v = Math.max(-1, Math.min(1, v)); }

  serialize(): KarmaSave { return { v: Math.round(this.v * 1000) / 1000, day: this.day }; }
  deserialize(s: KarmaSave | undefined): void {
    this.v = typeof s?.v === 'number' && Number.isFinite(s.v) ? Math.max(-1, Math.min(1, s.v)) : 0;
    this.day = typeof s?.day === 'number' ? s.day : 0;
  }
  reset(): void { this.v = 0; this.day = 0; }
}

export const KarmaStore = new KarmaStoreImpl();

// dev 하네스용 (verify-render 스킬 — 하네스의 import는 게임과 다른 모듈 인스턴스를 잡을 수 있다)
if (import.meta.env?.DEV) {
  (globalThis as unknown as { __KARMA?: unknown }).__KARMA = KarmaStore;
}
