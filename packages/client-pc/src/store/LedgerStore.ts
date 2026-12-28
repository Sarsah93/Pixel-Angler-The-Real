/**
 * @file LedgerStore.ts
 * @description 하루 기록 장부 (211차 — 하루 결산).
 *
 * 게임 안에서 일어나는 변화(돈 · 어획 · 아이템 · 이야기 · 우호도 · 성장 · 도감 · 타이틀 · 생활 · 장비 · 다닌 곳)를
 * **지금 장(page)** 에 쌓는다. 장은 침대에서 잠들 때(`closeForSleep`) 또는 하루 경계(KST 새벽 4시 — 213차)를 넘길 때 닫힌다.
 * 닫힌 장은 최대 `KEEP_PAGES`장 보관하고 세이브에 함께 저장한다.
 *
 * ⚠ 다른 스토어를 import하지 않는다(순환 참조 방지) — 지금 가진 돈은 GameState가 `coinsOf`로 주입한다.
 * ⚠ 세이브 불러오기 · 새 게임 중에는 `suspend`로 기록을 멈춘다(불러오며 다시 쌓이는 발견 · 타이틀 · 시드 아이템이 오늘 일로 잡히지 않게).
 */

import {
  logicalYmd, newLedgerPage, normalizeLedgerPage,
  type CoinReason, type DayLedgerPage, type LedgerCatch, type LedgerTankNight,
} from '@tra/core';

const KEEP_PAGES = 14;

export interface LedgerSaveState {
  current: DayLedgerPage | null;
  history: DayLedgerPage[];
  counter: number;
  /** 결산을 이미 보여 준 마지막 장 번호 */
  shownNo: number;
}

class LedgerStoreImpl {
  private current: DayLedgerPage | null = null;
  private history: DayLedgerPage[] = [];
  private counter = 0;
  private shownNo = 0;
  private suspended = 0;
  /** 지금 가진 돈 — GameState가 주입 */
  coinsOf: () => number = () => 0;
  /** 214차 — 지금 이야기 날짜(잠 횟수) — GameState가 주입(StoryStore를 직접 import하지 않는다) */
  storyDayOf: () => number = () => 0;
  /** dev — 하네스가 날짜를 넘긴다(실시간 시계를 기다릴 수 없다) */
  private ymdOverride: string | null = null;

  /** 213차 C — 하루 경계는 새벽 4시(`logicalYmd`) — 밤낚시가 자정에 쪼개지지 않는다 */
  private ymd(): string { return this.ymdOverride ?? logicalYmd(Date.now()); }

  /** 기록 멈춤/재개 — 중첩 가능 */
  suspend(on: boolean): void { this.suspended = Math.max(0, this.suspended + (on ? 1 : -1)); }
  get recording(): boolean { return this.suspended === 0; }

  /**
   * 지금 장을 돌려준다. 날짜가 바뀌었으면 자정에 닫고 새 장을 연다.
   * 기록 중이 아니면 null(아무것도 쌓지 않는다).
   */
  private page(pendingCoinDelta = 0): DayLedgerPage | null {
    if (!this.recording) return null;
    const today = this.ymd();
    // 날짜가 **앞으로** 넘어갔을 때만 닫는다(기기 시계 · 시간대가 뒤로 가도 장을 쪼개지 않는다)
    if (this.current && today > this.current.openedYmd) this.close('midnight');
    if (!this.current) {
      // 214차 — 돈이 들고 난 **뒤에** 첫 기록으로 장이 열리면 시작 잔액이 이미 바뀐 값이었다(그날 수지 ±0) → 이번 변동을 빼고 시작한다
      this.current = newLedgerPage(++this.counter, today, Date.now(), this.coinsOf() - pendingCoinDelta);
      this.current.storyDay = this.storyDayOf();
    }
    this.current.coinsEnd = this.coinsOf();
    return this.current;
  }

  private close(by: 'sleep' | 'midnight'): DayLedgerPage | null {
    const p = this.current;
    if (!p) return null;
    p.closedBy = by;
    p.closedAtMs = Date.now();
    p.closedYmd = by === 'midnight' ? p.openedYmd : this.ymd();
    if (by === 'sleep') p.coinsEnd = this.coinsOf();
    this.history.push(p);
    if (this.history.length > KEEP_PAGES) this.history.splice(0, this.history.length - KEEP_PAGES);
    this.current = null;
    return p;
  }

  // ── 기록 ────────────────────────────────────────────

  coin(amount: number, reason: CoinReason): void {
    const p = this.page(amount);
    if (!p || amount === 0) return;
    const bag = amount > 0 ? p.earned : p.spent;
    bag[reason] = (bag[reason] ?? 0) + Math.abs(amount);
  }

  fish(c: LedgerCatch): void {
    const p = this.page();
    if (!p) return;
    p.catches.push(c);
    if (p.catches.length > 80) p.catches.shift();
  }

  /** 방금 보관으로 적은 고기 n마리를 놓아줌으로 고친다(결정 창에서 놓아주기) */
  /** 373 D 막 적은 고기에 성향 한 줄을 붙인다(마지막에 적은 같은 어종) */
  persona(speciesId: string, line: string): void {
    const p = this.page(); if (!p || !line) return;
    for (let i = p.catches.length - 1; i >= 0; i--) if (p.catches[i]!.speciesId === speciesId) { p.catches[i]!.persLine = line; return; }
  }

  released(n: number): void {
    const p = this.page();
    if (!p) return;
    for (let i = p.catches.length - 1; i >= 0 && n > 0; i--) {
      if (p.catches[i]!.fate === 'kept') { p.catches[i]!.fate = 'released'; n--; }
    }
  }

  lost(kind: keyof DayLedgerPage['lost']): void {
    const p = this.page();
    if (p) p.lost[kind]++;
  }

  gained(name: string, qty: number): void {
    const p = this.page();
    if (p && qty > 0) p.gained[name] = (p.gained[name] ?? 0) + qty;
  }

  used(name: string, qty: number): void {
    const p = this.page();
    if (p && qty > 0) p.used[name] = (p.used[name] ?? 0) + qty;
  }

  questAccepted(title: string): void {
    const p = this.page();
    if (p && !p.questsAccepted.includes(title)) p.questsAccepted.push(title);
  }

  questDone(title: string): void {
    const p = this.page();
    if (p && !p.questsDone.includes(title)) p.questsDone.push(title);
  }

  objective(): void {
    const p = this.page();
    if (p) p.objectivesDone++;
  }

  affinity(npcId: string, d: number): void {
    const p = this.page();
    if (p && d !== 0) p.affinity[npcId] = (p.affinity[npcId] ?? 0) + d;
  }

  xp(amount: number, levelUps: number): void {
    const p = this.page();
    if (!p) return;
    p.xp += Math.max(0, amount);
    p.levelUps += levelUps;
  }

  private pushUnique(arr: string[], v: string): void { if (!arr.includes(v)) arr.push(v); }
  profUp(name: string): void { const p = this.page(); if (p) this.pushUnique(p.profUps, name); }
  skill(name: string): void { const p = this.page(); if (p) this.pushUnique(p.skills, name); }
  title(name: string): void { const p = this.page(); if (p) this.pushUnique(p.titles, name); }

  discovery(kind: string, name: string): void {
    const p = this.page();
    if (p && !p.discoveries.some((d) => d.kind === kind && d.name === name)) p.discoveries.push({ kind, name });
  }

  life(key: keyof DayLedgerPage['life'], n = 1): void {
    const p = this.page();
    if (p) p.life[key] += n;
  }

  gear(line: string): void {
    const p = this.page();
    if (p) { p.gear.push(line); if (p.gear.length > 20) p.gear.shift(); }
  }

  region(id: string): void {
    const p = this.page();
    if (p && !p.regions.includes(id)) p.regions.push(id);
  }

  /** 노는 시간 — 필드 · 집 · 1인칭 update가 매 프레임 부른다 */
  playTick(ms: number): void {
    const p = this.page();
    if (p) p.playMs += Math.min(ms, 1000);
  }

  // ── 잠 · 결산 ──────────────────────────────────────

  /**
   * 잠들었다 — 지금 장을 닫고 돌려준다(결산 화면이 그린다). 장이 비어 있어도 닫는다.
   * 213차 — 잠이 하루를 닫는다: 새벽 4시 경계를 넘긴 채 깨어 있다 잠들어도 그 장 전체를 잠으로 닫는다(빈 장을 하나 더 만들지 않는다).
   * @param tank 412 — 그 밤 보관 수조(결산 한 줄)
   * @param shown false = 오프라인 잠(꺼 둔 사이) — 다음 진입 때 「지난 하루」로 보여 준다
   */
  closeForSleep(shown = true, tank?: LedgerTankNight): DayLedgerPage | null {
    if (!this.recording) return null;
    if (!this.current) {
      this.current = newLedgerPage(++this.counter, this.ymd(), Date.now(), this.coinsOf());
      // 잠(`sleepRecover`)은 이야기 날짜를 먼저 넘기고 장을 닫는다 — 빈 장을 여기서 만들면 그 하루는 한 칸 앞이다
      this.current.storyDay = Math.max(0, this.storyDayOf() - 1);
    }
    if (tank) this.current.tank = tank;
    const p = this.close('sleep');
    if (p && shown) this.shownNo = Math.max(this.shownNo, p.no);
    return p;
  }

  /** 아직 보여 주지 않은 지난 장(자정에 닫힌 것) — 가장 최근 것 하나 */
  unseenClosed(): DayLedgerPage | null {
    this.page();   // 날짜 넘김을 먼저 반영
    const last = this.history[this.history.length - 1];
    return last && last.no > this.shownNo ? last : null;
  }

  markShown(no: number): void { this.shownNo = Math.max(this.shownNo, no); }

  /** 지금 장(읽기 전용 복사) — 「오늘 하루」 미리보기 */
  peekCurrent(): DayLedgerPage | null {
    const p = this.page();
    return p ? JSON.parse(JSON.stringify(p)) as DayLedgerPage : null;
  }

  /** 닫힌 장들(오래된 → 최근) */
  closedPages(): DayLedgerPage[] { return [...this.history]; }

  // ── 세이브 ─────────────────────────────────────────

  serialize(): LedgerSaveState {
    if (this.current) this.current.coinsEnd = this.coinsOf();
    return { current: this.current, history: this.history, counter: this.counter, shownNo: this.shownNo };
  }

  /** 구세이브(필드 없음) = 빈 장부. 지금 장은 그대로 이어 쓴다(날짜가 지났으면 다음 기록 때 자정으로 닫힌다) */
  deserialize(s: LedgerSaveState | undefined): void {
    this.current = s?.current ? normalizeLedgerPage(s.current) : null;
    this.history = (s?.history ?? []).map((p) => normalizeLedgerPage(p));
    this.counter = s?.counter ?? Math.max(0, ...this.history.map((p) => p.no), this.current?.no ?? 0);
    this.shownNo = s?.shownNo ?? this.counter;   // 구세이브는 보여 줄 지난 장이 없다
  }

  resetAll(): void {
    this.current = null; this.history = []; this.counter = 0; this.shownNo = 0;
  }

  /** dev — 날짜를 바꾼다(null = 실제 한국 날짜) */
  devSetYmd(ymd: string | null): void { this.ymdOverride = ymd; }
}

export const LedgerStore = new LedgerStoreImpl();
if (import.meta.env.DEV) (globalThis as unknown as { __LEDGER: LedgerStoreImpl }).__LEDGER = LedgerStore;
