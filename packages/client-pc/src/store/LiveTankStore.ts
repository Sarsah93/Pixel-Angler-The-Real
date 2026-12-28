/**
 * @file LiveTankStore.ts
 * @description 412 보관 수조 저장소 — 마당에 놓은 업소용 활어 수조를 설치물 instanceId마다 들고 있는다. 규칙은 core `simulation/LiveTank`.
 *
 * 시간은 잠잘 때만 간다(`GameState.sleepRecover` → `night`). 바깥 사정(이야기 날짜 · 전기 · 놓인 수조 · 자격)은 GameState가 넣어 준다.
 */

import {
  addToTank, advanceTank, createTank, moveTankSide, pickTankSide, putDividerIn, readTank, takeDividerOut, takeFromTank, tankLotOf,
  type AquariumState, type CatchFish, type LedgerTankNight, type MpHomeTankFish, type TankBlock,
} from '@tra/core';

/** 못 넣는 까닭 — 짧은 말 */
export const TANK_WHY: Readonly<Record<TankBlock, string>> = {
  dark: '전기가 끊겨 새로 넣을 수 없다', weak: '너무 지쳐 옮기면 죽는다', full: '자리가 없다', long: '너무 길어 들어가지 않는다', heavy: '무게가 넘친다', clash: '함께 두면 다치는 사이다',
};

export interface LiveTankSaveState { ownerHomeId?: string; tanks: Record<string, AquariumState> }
export interface LiveTankHost { day: () => number; powered: () => boolean; placed: () => string[]; reportedFishery: () => boolean }

class LiveTankStoreImpl {
  private tanks = new Map<string, AquariumState>();
  host: LiveTankHost = { day: () => 0, powered: () => true, placed: () => [], reportedFishery: () => false };

  /** 그 수조(처음 보는 것은 빈 수조로) */
  tank(id: string): AquariumState {
    let T = this.tanks.get(id);
    if (!T) this.tanks.set(id, T = createTank(this.host.day()));
    return T;
  }
  get powered(): boolean { return this.host.powered(); }

  /** 넣을 쪽을 골라 넣는다. 못 넣으면 까닭 */
  put(id: string, fish: CatchFish, vigor: number): TankBlock | null {
    const T = this.tank(id), pick = pickTankSide(T, { fish, vigor, powered: this.powered });
    if ('why' in pick) return pick.why;
    addToTank(T, pick.side, { fish, vigor, lot: tankLotOf(fish, this.host.reportedFishery()) });
    return null;
  }
  take(id: string, uid: string): ReturnType<typeof takeFromTank> { return takeFromTank(this.tank(id), uid); }
  move(id: string, uid: string): 'full' | 'clash' | null { return moveTankSide(this.tank(id), uid); }

  /** 칸막이를 빼거나 끼운다. 못 하면 까닭 — atX는 고기가 가운데에서 떨어진 거리(3D 창이 안다) */
  setDivider(id: string, on: boolean, atX?: (uid: string) => number | undefined): 'long' | 'clash' | null {
    return on ? putDividerIn(this.tank(id), atX) : takeDividerOut(this.tank(id));
  }

  /** 빈 수조를 거둔다 — 속이 차 있으면 false */
  remove(id: string): boolean {
    if (this.tank(id).bodies.length) return false;
    this.tanks.delete(id);
    return true;
  }

  /** 하룻밤 — 놓인 수조를 오늘까지 흘리고 결산에 적을 것을 돌려준다(모두 비었으면 없다) */
  night(): LedgerTankNight | undefined {
    const powered = this.powered, out: LedgerTankNight = { alive: 0, revived: [], died: [], ...(powered ? {} : { dark: true }) };
    let any = false;
    for (const id of this.host.placed()) {
      const T = this.tank(id), n = advanceTank(T, this.host.day(), powered);
      any ||= T.bodies.length > 0;
      out.died.push(...n.died); out.revived.push(...n.revived); out.alive += T.bodies.filter((b) => !b.dead).length;
    }
    return any ? out : undefined;
  }

  /** 손님에게 보일 모습 — 그림에 드러나는 것만 */
  view(): Record<string, MpHomeTankFish[]> {
    return Object.fromEntries(this.host.placed().map((id) => [id, this.tank(id).bodies.map((b) => ({
      speciesId: b.fish.speciesId, lengthCm: b.fish.lengthCm, sex: b.fish.sex, side: b.side, ...(b.dead ? { dead: true } : {}),
    }))]));
  }

  /** 칸막이를 뺀 수조 */
  openIds(): string[] { return this.host.placed().filter((id) => this.tank(id).open); }

  serialize(): Omit<LiveTankSaveState, 'ownerHomeId'> { return { tanks: JSON.parse(JSON.stringify(Object.fromEntries(this.tanks))) as Record<string, AquariumState> }; }
  /** 이야기 날짜를 되살린 뒤에 부른다. 기록이 없던 옛 저장의 수조는 빈 수조로 시작한다 */
  deserialize(s: LiveTankSaveState | undefined | null): void {
    this.tanks = new Map(Object.entries(s?.tanks ?? {}).map(([id, T]) => [id, readTank(T, this.host.day())]));
  }
  resetAll(): void { this.tanks.clear(); }
}

export const LiveTankStore = new LiveTankStoreImpl();
if (import.meta.env.DEV) (globalThis as unknown as { __TANK: LiveTankStoreImpl }).__TANK = LiveTankStore;
