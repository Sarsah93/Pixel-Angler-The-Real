/**
 * @file TrafficSystem.ts
 * @description 심리스 필드 주행 차량 (101차 후속 — 사용자 지시 "차가 도로를 따라 이동 · 역주행 금지").
 *
 * roads.json(차도 중심선 폴리라인·폭·차로 수·일방통행/회전교차로 플래그)으로 **도로 그래프**를 만든다.
 *  ⚠ OSM way는 교차점에서 노드를 공유하지만 **관통 도로는 way가 쪼개지지 않는다**(T자 교차 = 한쪽 way의
 *    끝점이 다른 way의 *중간 정점*) → **모든 정점**을 노드로 등록한다.
 * 차량은 엔티티(물리 바디 없음):
 *  - **우측통행**: 진행 방향의 오른쪽 법선으로 첫 차로 중앙만큼 오프셋. 일방통행·회전교차로 링은 pts 순방향만.
 *  - 정점 도달 시 분기(직진 60% 선호). 일방통행 도로에는 끝점에서 거꾸로 진입하지 않는다.
 *  - **막다른 끝 = 페이드아웃 후 재등장**(U턴 보간은 "거꾸로 달리는 차"로 보였다).
 *  - **교통 규칙**: 앞차 정지(전방 원뿔 2.6타일) · 교차 정점 선진입 우선 · **회전교차로 링 위 차량이 우선**
 *    (진입 차량은 링 위 차가 노드 3타일 안이면 대기 — 규범도의 양보선) · 링 위 차량은 양보하지 않는다.
 *  - **플레이어**: 차가 지나갈 통로(앞 2타일 · 옆 0.95타일 — 277차) 안이거나 0.8타일 안이면 정지해 지나갈 때까지 대기 · 캐릭터가 차에 부딪히면
 *    hit 반환(씬이 넉백·HP 처리) + 차량은 **잠시 정지**(`ACCIDENT_HALT_SEC` — 277차 180초 → 20초).
 *  - **다른 도로의 차(277차)**: 앞 통로(차 길이 + 여유 · 차 폭 + 상대 반길이)에 다른 도로의 차가 있으면 기다린다 —
 *    교차로 안에서 서로 다른 도로의 차가 겹쳐 지나가던 것(사용자 리포트 — 백운포 사거리에서 차 셋이 엉킴).
 *    서로를 앞에 둔 두 차는 교차점에 더 가까운 쪽이 먼저 간다 · 10초 넘게 막히면 사라졌다 다른 곳에서 나온다(교착 풀기).
 *  - **모퉁이 · 가속(409(9))**: 갈 길을 선분에 들어설 때 미리 정하고(`Plan`), 정점 앞뒤 `r`칸을 차로 줄 두 개를 잇는 곡선으로 돈다
 *    (옛 차는 한 프레임에 90° 꺾이며 0.43칸 튀었다). 빠르기는 `vel` — 도는 반지름에 맞춰 미리 줄이고, 설 자리까지 제동 거리로 선다.
 * **난수 (145차)**: 시드를 받으면 초기 편성(차종·속도·배치 도로·분기 선택 순서)이 결정적이다 —
 * 같은 세션의 두 사람이 같은 차들로 시작한다. 다만 **시간이 지나면 위치는 갈린다**:
 * 차의 걸음은 프레임 dt가 밀어 올리는데 두 PC의 프레임 타이밍이 다르기 때문이다.
 * 완전히 맞추려면 차량 좌표를 계속 주고받아야 하는데, **배경 차량에 그만한 대역폭을 쓸 이유가 없다**
 * (게임플레이에 영향이 없다 — 부딪히면 넉백이 나지만 그건 각자 자기 화면의 차와만 일어난다).
 */

import Phaser from 'phaser';
import { Y_SORT } from './field/YSort.js';
import { mpRng, type RegionRoad, isUndrivableRoadClass } from '@tra/core';
import { CAR_TOPDOWN_KEYS } from '../data/TilesetManifest.js';
import { TRAFFIC_LOOKS, vehicleTexture, vehicleLookId, vehicleSheetKey, vehicleFrame, type CarDir, type CarLook } from './field/VehicleArt.js';
import { PRERENDER_VEHICLES } from '../data/PrerenderVehicleArt.js';
import { carModel, cachedModel, stackAngleIndex, stackOrigin, stackTexture } from './field/StackArt.js';

/**
 * 주행 차량 배율 (150차) — 원본 22×29px.
 * 329(2) — 캐릭터 키가 52 → 56px로 자라 1.82(차 길이 52.8px)가 다시 캐릭터보다 짧아졌다 → 정수 2배(58px · R8).
 */
const CAR_SCALE = 2;
/** 338차 — 회전 0 · 90 · 180 · 270도에 맞는 방향 그림(코드 차) */
const FACINGS = ['up', 'right', 'down', 'left'] as const;
/** 277차 — 캐릭터와 부딪힌 차의 정지 시간(초). 옛 180초는 사거리 한가운데 선 차가 3분 동안 길을 막았다 */
const ACCIDENT_HALT_SEC = 20;
/** 277차 — 다른 도로의 차를 앞에 두고 이만큼(초) 넘게 막히면 사라졌다 다시 나온다(교착 풀기) */
const CROSS_JAM_SEC = 10;
/** 345차 — 달리는 차를 쌓아 그린 그림으로(false = 338차 평면 그림) */
const STACK_CARS = true;

/** 409(9) — 가속 · 편한 제동 · 센 제동(칸/s²) · 옆으로 쏠려도 되는 정도(칸/s² — 모퉁이 빠르기) · 모퉁이 곡선이 정점 앞뒤로 차지하는 길이(칸) */
const ACCEL = 2.2, BRAKE = 3, BRAKE_HARD = 9, LATERAL = 3.4, CORNER_R = 1.5;

/** 다음 정점 뒤에 갈 선분 */
interface Plan { road: number; seg: number; dir: 1 | -1 }
/** 모퉁이 곡선 — 차로 줄 위 들머리 · 두 줄의 만나는 점 · 날머리(2차 베지어) · 정점 앞뒤 길이 r · 낼 수 있는 빠르기 */
interface Curve { ax: number; ay: number; cx: number; cy: number; bx: number; by: number; r: number; v: number }

interface Car {
  /** 409(9) 지금 빠르기(칸/s) */
  vel: number;
  /** 다음 갈 곳(null = 막다른 끝) · 앞 모퉁이 · 방금 돈 모퉁이(나머지 절반) */
  plan?: Plan | null;
  ahead?: Curve | null;
  tail?: Curve | null;
  road: number;
  /** 184차 — 고가 상판 위를 달리는 중 (깊이·플레이어 충돌 층) */
  deck?: boolean;
  dir: 1 | -1;
  seg: number;
  t: number;
  speed: number;
  sprite: Phaser.GameObjects.Image;
  px: number; py: number; ux: number; uy: number;
  fade: number;
  waiting: boolean;
  /** 사고 정지 잔여 초 (캐릭터 충돌 — `ACCIDENT_HALT_SEC`) */
  halt: number;
  /** 추월 횡 오프셋 (타일 — 0 = 차로 정위치, 음수 = 왼쪽 차로) · lat은 latTarget으로 스무딩 */
  lat: number;
  latTarget: number;
  /** 277차 — 다른 도로의 차에 막혀 기다린 초(교착 풀기) */
  jam?: number;
  /** 338차 — 코드로 찍은 차(큰 지도): 방향 넷 + 돌려 쓰는 그림의 텍스처 키 · 지금 쓰는 키 */
  art?: Record<CarDir | 'rot', string>;
  artNow?: string;
  /** 345차 — 쌓아 그린 차(스프라이트 쌓기): 모형 id · 모습. 각도 그림은 처음 볼 때 한 장씩 굽는다 */
  stack?: { id: string; look: CarLook };
  /** PIXEL_GRID 3 — 3D로 구운 띠(16방향)의 지금 칸 */
  vehFrame?: number;
}

export interface TrafficHit {
  /** 차 → 플레이어 단위 벡터 (월드) */
  dx: number; dy: number;
}

export class TrafficSystem {
  private roads: RegionRoad[];
  private tr: number;
  private cars: Car[] = [];
  private nodes = new Map<string, { road: number; idx: number }[]>();
  private drivable: boolean[] = [];
  private drivableList: number[] = [];

  private nodeKey(p: [number, number]): string {
    return `${Math.round(p[0] * 10)},${Math.round(p[1] * 10)}`;
  }

  /** 시드 난수 (145차) — 주지 않으면 종전대로 `Math.random` */
  private rnd: () => number = Math.random;

  private readonly scene: Phaser.Scene;

  constructor(
    scene: Phaser.Scene, roads: RegionRoad[], tr: number, count: number,
    cols: number, rows: number, seed?: number,
  ) {
    if (seed !== undefined) this.rnd = mpRng(seed);
    this.scene = scene;
    this.roads = roads;
    this.tr = tr;
    // 301차 — 농로(track) · 공사 중(construction)에는 차를 올리지 않는다(core `isUndrivableRoadClass`)
    this.drivable = roads.map((rd) =>
      rd.w >= 2 && rd.pts.length >= 2 && !isUndrivableRoadClass(rd.cls) &&
      rd.pts.every(([x, y]) => x >= 1 && y >= 1 && x <= cols - 1 && y <= rows - 1));
    roads.forEach((rd, i) => {
      if (!this.drivable[i]) return;
      rd.pts.forEach((p, idx) => {
        const k = this.nodeKey(p);
        const list = this.nodes.get(k);
        if (list) list.push({ road: i, idx }); else this.nodes.set(k, [{ road: i, idx }]);
      });
    });
    this.drivableList = roads.map((_r, i) => (this.drivable[i] ? i : -1)).filter((i) => i >= 0);
    if (this.drivableList.length === 0) return;
    for (let n = 0; n < count; n++) {
      const pick = this.rnd();   // 그림 고르기 — 난수 한 번(옛 그림 · 코드 그림이 같은 순서를 쓴다)
      // 338차 — 큰 지도(타일 64px)는 코드로 찍은 차를 1배로. 방향 넷은 미리 굽고, 비스듬한 길에서만 돌린다
      // 345차 — 큰 지도는 쌓아 그린 차(돌아도 빛 · 지붕 · 유리가 제자리). 각도 32장 중 가까운 것
      // PIXEL_GRID 3 — 3D로 구운 1px 차(16방향 띠)가 먼저. 띠를 못 실었으면 아래 쌓은 그림으로
      if (tr >= 48) {
        const look = TRAFFIC_LOOKS[Math.floor(pick * TRAFFIC_LOOKS.length) % TRAFFIC_LOOKS.length];
        const vid = vehicleLookId(look), va = PRERENDER_VEHICLES[vid], sk = vehicleSheetKey(vid);
        if (va && scene.textures.exists(sk)) {
          const sprite = scene.add.image(0, 0, sk, 0).setOrigin(va.ax / va.fw, va.ay / va.fh).setVisible(false);
          const car: Car = { road: 0, dir: 1, seg: 0, t: 0, speed: 3 + this.rnd() * 2.5, sprite, px: 0, py: 0, ux: 0, uy: -1, vel: 0, fade: 0, waiting: false, halt: 0, lat: 0, latTarget: 0, vehFrame: 0 };
          this.respawn(car);
          this.cars.push(car);
          continue;
        }
      }
      if (tr >= 48 && STACK_CARS) {
        const look = TRAFFIC_LOOKS[Math.floor(pick * TRAFFIC_LOOKS.length) % TRAFFIC_LOOKS.length];
        const id = `car_${look.kind}_${look.paint.toString(16)}${look.taxi ? 't' : ''}${look.cargo && look.cargo !== 'none' ? `_${look.cargo}` : ''}`;
        const m = cachedModel(id, () => carModel(look));
        const key = stackTexture(scene, id, () => carModel(look), 0);
        if (key) {
          const [ox, oy] = stackOrigin(m);
          const sprite = scene.add.image(0, 0, key).setOrigin(ox, oy).setVisible(false);
          const car: Car = { road: 0, dir: 1, seg: 0, t: 0, speed: 3 + this.rnd() * 2.5, sprite, px: 0, py: 0, ux: 0, uy: -1, vel: 0, fade: 0, waiting: false, halt: 0, lat: 0, latTarget: 0, stack: { id, look }, artNow: key };
          this.respawn(car);
          this.cars.push(car);
          continue;
        }
      }
      const art = tr >= 48 ? this.bakeArt(scene, pick) : undefined;
      if (art) {
        const sprite = scene.add.image(0, 0, art.up).setOrigin(0.5, 0.5).setVisible(false);
        const car: Car = { road: 0, dir: 1, seg: 0, t: 0, speed: 3 + this.rnd() * 2.5, sprite, px: 0, py: 0, ux: 0, uy: -1, vel: 0, fade: 0, waiting: false, halt: 0, lat: 0, latTarget: 0, art, artNow: art.up };
        this.respawn(car);
        this.cars.push(car);
        continue;
      }
      const tex = CAR_TOPDOWN_KEYS[Math.floor(pick * CAR_TOPDOWN_KEYS.length)];
      if (!scene.textures.exists(tex)) continue;
      // 크기(150차) — 구 1.3은 차 길이 29×1.3 = 37.7px로 **캐릭터(52px)보다 작아** 이질감이 났다.
      //   ×1.4 = 1.82 → 52.8px로 가장 작은 차가 캐릭터 세로를 넘어선다(사용자 지정 1.2~1.4배 밴드 상단).
      //   329(2) — 캐릭터가 56px이 되어 2배(58px)로 올렸다.
      const sprite = scene.add.image(0, 0, tex).setOrigin(0.5, 0.5).setScale(CAR_SCALE * (tr >= 48 ? Math.round(tr / 32) : 1)).setVisible(false);   // 336 — 지도가 2배면 차도 2배
      const car: Car = { road: 0, dir: 1, seg: 0, t: 0, speed: 3 + this.rnd() * 2.5, sprite, px: 0, py: 0, ux: 0, uy: -1, vel: 0, fade: 0, waiting: false, halt: 0, lat: 0, latTarget: 0 };
      this.respawn(car);
      this.cars.push(car);
    }
  }

  /** 338차 — 난수 하나로 차 모습을 고르고 방향 넷 + 돌려 쓰는 그림을 굽는다(이미 구운 것은 키만 돌려준다) */
  private bakeArt(scene: Phaser.Scene, pick: number): Record<CarDir | 'rot', string> | undefined {
    const look = TRAFFIC_LOOKS[Math.floor(pick * TRAFFIC_LOOKS.length) % TRAFFIC_LOOKS.length];
    const keys = (['up', 'down', 'left', 'right', 'rot'] as const).map((d) => vehicleTexture(scene, look, d));
    if (keys.some((k) => !k)) return undefined;
    return { up: keys[0]!, down: keys[1]!, left: keys[2]!, right: keys[3]!, rot: keys[4]! };
  }

  private isOneway(ri: number): boolean {
    const rd = this.roads[ri];
    return !!rd.oneway || !!rd.roundabout;
  }

  private respawn(car: Car): void {
    // 277차 — 다른 차 위에 나타나지 않게 몇 번 다시 뽑는다(다 겹치면 마지막 자리)
    for (let attempt = 0; attempt < 6; attempt++) {
      const road = this.drivableList[Math.floor(this.rnd() * this.drivableList.length)];
      const rd = this.roads[road];
      car.road = road;
      car.seg = Math.floor(this.rnd() * (rd.pts.length - 1));
      car.dir = this.isOneway(road) ? 1 : (this.rnd() < 0.5 ? 1 : -1);
      car.t = this.rnd() * this.segLen(road, car.seg);
      car.lat = 0;
      car.ahead = car.tail = null;
      this.place(car);
      if (!this.cars.some((o) => o !== car && o.fade <= 0 && Math.hypot(o.px - car.px, o.py - car.py) < 2.0)) break;
    }
    car.fade = 0;
    car.halt = 0;
    car.lat = 0;
    car.latTarget = 0;
    car.jam = 0;
    car.tail = null;
    this.planNext(car);
    car.vel = car.speed;
    car.sprite.setAlpha(1);
    this.place(car);
  }

  /** 이 도로에서 차로 1개 폭 (추월 시 왼쪽으로 옮기는 거리) */
  private laneWidth(ri: number): number {
    const rd = this.roads[ri];
    const lanes = Math.max(1, rd.lanes ?? 1);
    const edgeM = 0.35;
    return this.isOneway(ri) ? (rd.w - edgeM * 2) / lanes : (rd.w / 2 - edgeM) / lanes;
  }

  private segLen(road: number, seg: number): number {
    const p = this.roads[road].pts;
    return Math.hypot(p[seg + 1][0] - p[seg][0], p[seg + 1][1] - p[seg][1]);
  }

  private segDir(car: Plan): [number, number] {
    const p = this.roads[car.road].pts;
    let dx = p[car.seg + 1][0] - p[car.seg][0], dy = p[car.seg + 1][1] - p[car.seg][1];
    const len = Math.hypot(dx, dy) || 1;
    dx /= len; dy /= len;
    return car.dir === 1 ? [dx, dy] : [-dx, -dy];
  }

  /** 차량이 향하고 있는 다음 정점의 노드 키. 교차로 대기 판정은 이 키가 같은 차만 비교한다. */
  private nextNodeKey(car: Car): string | null {
    const rd = this.roads[car.road];
    const idx = car.dir === 1 ? car.seg + 1 : car.seg;
    return idx >= 0 && idx < rd.pts.length ? this.nodeKey(rd.pts[idx]) : null;
  }

  /** 다음 정점까지 남은 거리(타일). */
  private distanceToNextNode(car: Car): number {
    return this.segLen(car.road, car.seg) - car.t;   // 409(9) t는 늘 들어온 쪽에서 잰다(거꾸로 가는 차가 남은 거리를 반대로 알던 것)
  }

  /** 차로 가운데가 중심선에서 오른쪽으로 떨어진 칸 */
  private laneOffset(ri: number): number {
    const rd = this.roads[ri], lanes = Math.max(1, rd.lanes ?? 1), edgeM = 0.35;
    // 일방통행은 전 폭이 한 방향 — 오른쪽 차로 중앙 = 중심선에서 (halfW − edgeM − laneW/2) 오른쪽
    return this.isOneway(ri)
      ? (rd.w / 2 - edgeM) - ((rd.w - edgeM * 2) / lanes) * 0.5
      : ((rd.w / 2 - edgeM) / lanes) * 0.5;
  }

  /** 409(9) 이 선분 끝에서 갈 곳을 정하고 모퉁이 곡선을 만든다 */
  private planNext(car: Car): void {
    const plan = car.plan = this.choose(car);
    car.ahead = null;
    if (!plan) return;
    const [ux, uy] = this.segDir(car), [wx, wy] = this.segDir(plan);
    const turn = Math.acos(Math.max(-1, Math.min(1, ux * wx + uy * wy)));
    if (turn < 0.01) return;
    const r = Math.min(CORNER_R, this.segLen(car.road, car.seg) / 2, this.segLen(plan.road, plan.seg) / 2);
    if (r < 0.02) return;
    const v = this.roads[car.road].pts[car.dir === 1 ? car.seg + 1 : car.seg], o1 = this.laneOffset(car.road), o2 = this.laneOffset(plan.road);
    const ax = v[0] - ux * r - uy * o1, ay = v[1] - uy * r + ux * o1, bx = v[0] + wx * r - wy * o2, by = v[1] + wy * r + wx * o2;
    // 두 차로 줄이 만나는 점 — 들머리 앞 · 날머리 뒤에 있을 때만(거의 곧은 길 · 되돌아 꺾이는 길은 가운데 점)
    const det = ux * wy - uy * wx, k = det ? ((bx - ax) * wy - (by - ay) * wx) / det : -1, m = det ? ((bx - ax) * uy - (by - ay) * ux) / det : 1;
    const meet = k > 0 && m < 0 && k < r * 3;
    const cx = meet ? ax + ux * k : (ax + bx) / 2, cy = meet ? ay + uy * k : (ay + by) / 2;
    car.ahead = { ax, ay, cx, cy, bx, by, r, v: Math.sqrt((LATERAL * r) / Math.tan(turn / 2)) };
  }

  private place(car: Car): void {
    const rd = this.roads[car.road];
    const p = rd.pts;
    let [ux, uy] = this.segDir(car);
    const from = car.dir === 1 ? p[car.seg] : p[car.seg + 1];
    const edgeM = 0.35, laneOff = this.laneOffset(car.road);
    // 추월 횡 오프셋 합산 — 도로 폭 밖으로는 나가지 않는다
    const half = rd.w / 2 - edgeM;
    const off = Math.max(-half, Math.min(half, laneOff + car.lat));
    let x = from[0] + ux * car.t - uy * off, y = from[1] + uy * car.t + ux * off;
    // 409(9) 모퉁이 — 정점 앞 r칸(들머리 절반) · 뒤 r칸(날머리 절반)은 곡선 위
    const left = this.segLen(car.road, car.seg) - car.t;
    const cv = car.ahead && left < car.ahead.r ? car.ahead : car.tail && car.t < car.tail.r ? car.tail : null;
    if (cv) {
      const u = cv === car.ahead ? 0.5 - left / (2 * cv.r) : 0.5 + car.t / (2 * cv.r), w = 1 - u;
      const dx = w * (cv.cx - cv.ax) + u * (cv.bx - cv.cx), dy = w * (cv.cy - cv.ay) + u * (cv.by - cv.cy), d = Math.hypot(dx, dy);
      if (d > 1e-6) { ux = dx / d; uy = dy / d; }
      const side = off - laneOff;
      x = w * w * cv.ax + 2 * w * u * cv.cx + u * u * cv.bx - uy * side;
      y = w * w * cv.ay + 2 * w * u * cv.cy + u * u * cv.by + ux * side;
    }
    car.px = x; car.py = y; car.ux = ux; car.uy = uy;
    // 184차 — 고가 위 차량은 상판(30) 위에, 밑을 지나는 차량은 지면 깊이에 그린다
    car.deck = this.elevatedAt?.(x, y) ?? false;
    let rot = Math.atan2(uy, ux) + Math.PI / 2;
    if (car.vehFrame !== undefined) {
      // PIXEL_GRID 3 — 구운 차는 돌리지 않는다. 가는 쪽 각도의 칸(16개 중 하나) — 빛은 늘 왼쪽 위
      const f = vehicleFrame(rot);
      if (f !== car.vehFrame) { car.sprite.setFrame(f); car.vehFrame = f; }
      rot = 0;
    } else if (car.stack) {
      // 345차 — 쌓아 그린 차는 돌리지 않는다. 가는 쪽 각도의 그림(32장 중 하나)을 고른다
      const st = car.stack;
      const key = stackTexture(this.scene, st.id, () => carModel(st.look), stackAngleIndex(rot));
      if (key && key !== car.artNow) { car.sprite.setTexture(key); car.artNow = key; }
      rot = 0;
    } else if (car.art) {
      // 가로 · 세로에 가까운 길(±12도)은 그 방향 그림을 돌리지 않고 쓴다 — 칸이 또렷하고 빛이 늘 왼쪽 위다
      const q = Math.round(rot / (Math.PI / 2));
      const near = Math.abs(rot - q * (Math.PI / 2)) < 0.21;
      const want = near ? car.art[FACINGS[((q % 4) + 4) % 4]!] : car.art.rot;
      if (want !== car.artNow) { car.sprite.setTexture(want); car.artNow = want; }
      if (near) rot = 0;
    }
    car.sprite.setPosition(x * this.tr, y * this.tr).setRotation(rot)
      .setDepth(car.deck ? this.deckDepth + 0.3 + y * this.tr * (Y_SORT.k * 0.01) : 20 + y * this.tr * Y_SORT.k);
  }

  /** 이 선분 끝 정점에서 이어 갈 선분(null = 막다른 끝) */
  private choose(car: Car): Plan | null {
    const rd = this.roads[car.road];
    const vertexIdx = car.dir === 1 ? car.seg + 1 : car.seg;
    const nextSeg = car.seg + car.dir;
    const canStraight = nextSeg >= 0 && nextSeg < rd.pts.length - 1;
    const key = this.nodeKey(rd.pts[vertexIdx]);
    // 분기 후보 — 일방통행 도로는 끝점(last)에서 거꾸로 들어갈 수 없다
    const branches = (this.nodes.get(key) ?? []).filter((o) => {
      if (o.road === car.road) return false;
      if (this.isOneway(o.road) && o.idx === this.roads[o.road].pts.length - 1) return false;
      return true;
    });
    // 회전교차로 링 위에서는 링을 계속 도는 쪽을 선호(직진 55%) — 출구 분기는 나머지
    if (canStraight && (branches.length === 0 || this.rnd() < (rd.roundabout ? 0.55 : 0.6))) return { road: car.road, seg: nextSeg, dir: car.dir };
    if (branches.length > 0) {
      const pick = branches[Math.floor(this.rnd() * branches.length)];
      const last = this.roads[pick.road].pts.length - 1;
      let dir: 1 | -1;
      if (this.isOneway(pick.road) || pick.idx === 0) dir = 1;
      else if (pick.idx === last) dir = -1;
      else dir = this.rnd() < 0.5 ? 1 : -1;
      return { road: pick.road, dir, seg: dir === 1 ? Math.min(pick.idx, last - 1) : pick.idx - 1 };
    }
    // 링이 닫혀 있으면(첫 점 = 끝 점) 처음부터 다시
    if (rd.roundabout && this.nodeKey(rd.pts[0]) === this.nodeKey(rd.pts[rd.pts.length - 1])) return { road: car.road, seg: 0, dir: car.dir };
    return null;
  }

  private advance(car: Car, dist: number): void {
    car.t += dist;
    for (let guard = 0; guard < 8; guard++) {
      const len = this.segLen(car.road, car.seg);
      if (car.t < len) return;
      if (!car.plan) { car.t = len; car.vel = 0; car.fade = 0.6; return; }
      car.t -= len;
      Object.assign(car, car.plan);
      car.tail = car.ahead;
      this.planNext(car);
    }
  }

  /** 409(9) 이 빠르기에서 편하게 서는 데 드는 칸(상대가 같은 쪽으로 `other`로 가면 그만큼 덜) */
  private stopGap(car: Car, other = 0): number {
    return Math.max(0, car.vel * car.vel - other * other) / (2 * BRAKE);
  }

  /** 409(9) 이번 틱의 빠르기 — 앞 모퉁이에서 낼 수 있는 빠르기까지 미리 줄이고, 설 일이 있으면 제동한다 */
  private drive(car: Car, dt: number, hard: boolean): number {
    let want = car.waiting ? 0 : car.speed * (this.nearBump(car.px, car.py) ? 0.4 : 1);
    if (car.tail && car.t < car.tail.r) want = Math.min(want, car.tail.v);
    if (car.ahead) {
      const d = Math.max(0, this.segLen(car.road, car.seg) - car.t - car.ahead.r);
      want = Math.min(want, Math.sqrt(car.ahead.v * car.ahead.v + 2 * BRAKE * d));
    }
    if (want > car.vel) car.vel = Math.min(want, car.vel + ACCEL * dt);
    else car.vel = Math.max(want, car.vel - (hard ? BRAKE_HARD : BRAKE * 1.15) * dt);
    return car.vel * dt;
  }

  /**
   * 앞차·교차로·회전교차로·플레이어 — true면 이번 틱 정지.
   * **사고 차량(halt)은 대기 대상이 아니라 추월 대상** — 같은 차로 전방의 사고 차는 대향차 틈이
   * 있으면 `latTarget = -차로폭`(왼쪽 차로)으로 비켜 지나가고, 틈이 없으면 그때만 대기한다
   * 409(9) — 빠르기에 따라 서는 데 드는 거리(`stopGap`)만큼 더 멀리 본다. 코앞의 플레이어는 'hard'(급제동).
   * (101차 잔여 "사고 정체 해소 — 추월 없음" 해소).
   */
  private mustWait(car: Car, player: { x: number; y: number } | null): boolean | 'hard' {
    const FOLLOW = 2.6, CONE = 0.75;
    const rd = this.roads[car.road];
    const len = this.segLen(car.road, car.seg);
    const toVertex = len - car.t;
    const vIdx = car.dir === 1 ? car.seg + 1 : car.seg;
    const vp = rd.pts[vIdx];
    const nodeList = this.nodes.get(this.nodeKey(vp)) ?? [];
    const junction = toVertex < 1.5 + this.stopGap(car) && nodeList.some((o) => o.road !== car.road);
    const enteringRoundabout = !rd.roundabout && toVertex < 2.0 + this.stopGap(car) && nodeList.some((o) => o.road !== car.road && !!this.roads[o.road].roundabout);
    // 플레이어 — 지나갈 통로 안 또는 아주 가까우면 → 지나갈 때까지 대기
    //  184차 — 층이 다르면(상판 위 ↔ 밑) 서로 모른다
    //  277차 — 원뿔(1.6타일 · 앞 78°) 대신 **차가 지나갈 통로**만 본다: 앞 2타일 안 · 옆 0.95타일(차 반폭 + 사람 반폭 + 여유).
    //   길가에 바짝 붙은 가게 [F] 자리(연석)에 선 주인공 옆을 차가 멈추지 않고 지나간다(옛 원뿔은 옆 차로 차까지 세웠다).
    if (player && (car.deck ?? false) === this.playerOnDeck) {
      const dx = player.x - car.px, dy = player.y - car.py;
      if (Math.hypot(dx, dy) < 0.8) return 'hard';
      const ahead = dx * car.ux + dy * car.uy;
      if (ahead > 0 && ahead < 2.0 + this.stopGap(car) && Math.abs(dx * -car.uy + dy * car.ux) < 0.95) return ahead < 2.0 ? 'hard' : true;
    }
    // 추월 판정은 횡 오프셋을 뺀 "차로 기준" 위치로 잰다 (이미 비켜난 뒤에도 사고 차를 인지)
    const nx = -car.uy, ny = car.ux;
    const bx = car.px - nx * car.lat, by = car.py - ny * car.lat;
    const laneW = this.laneWidth(car.road);
    let wantOvertake = false;
    for (const o of this.cars) {
      if (o === car || o.fade > 0) continue;
      const accident = o.halt > 0;
      const fx = accident ? bx : car.px, fy = accident ? by : car.py;
      const dx = o.px - fx, dy = o.py - fy;
      const d = Math.hypot(dx, dy);
      const sameRoad = o.road === car.road;
      const sameLane = sameRoad && Math.abs(dx * nx + dy * ny) < laneW * 0.8;
      if (sameRoad && d < FOLLOW + (accident ? 0.8 + this.stopGap(car) : this.stopGap(car, o.vel))) {
        const dot = (dx * car.ux + dy * car.uy) / (d || 1);
        if (accident) {
          // 우리 차로 위의 사고 차만 추월 대상 (대향 차로 사고에 뛰어들지 않는다)
          const latD = Math.abs(dx * nx + dy * ny);
          if (dot > 0.45 && latD < laneW * 0.55) wantOvertake = true;
        } else if (sameLane && dot > CONE && (o.ux * car.ux + o.uy * car.uy) > 0.35) {
          return true;
        }
      }
      // 회전교차로 진입 — 링 위 차량이 노드 3타일 안이면 양보 (링 위 차량은 우선)
      if (enteringRoundabout && this.roads[o.road].roundabout) {
        if (this.nextNodeKey(o) === this.nodeKey(vp) && this.distanceToNextNode(o) < 3.0) return true;
      }
      if (junction && !rd.roundabout && !o.waiting
        && this.nextNodeKey(o) === this.nodeKey(vp)
        && this.distanceToNextNode(o) < 2.2 + this.stopGap(o)) {
        // 같은 교차로로 진입하는 차량끼리만 선진입 우선. 서로 다른 교차로의
        // 근접 차량을 비교하지 않아 화면 전체가 연쇄 정지하지 않는다.
        const carDist = this.distanceToNextNode(car);
        const otherDist = this.distanceToNextNode(o);
        if (carDist > otherDist + 0.15) return true;
      }
    }
    if (this.crossBlocked(car)) return true;
    if (wantOvertake) {
      // 반대 차로로 나가기 전 대향차 틈 확인 (일방통행은 대향차가 없어 항상 통과)
      for (const q of this.cars) {
        if (q === car || q.fade > 0 || q.halt > 0) continue;
        if ((q.ux * car.ux + q.uy * car.uy) >= -0.3) continue;
        const dx = q.px - car.px, dy = q.py - car.py;
        const ahead = dx * car.ux + dy * car.uy;
        if (ahead > -0.5 && ahead < 5.0 && Math.hypot(dx, dy) < 5.5) { car.latTarget = 0; return true; }
      }
      car.latTarget = -laneW;
    } else if (car.latTarget !== 0) {
      car.latTarget = 0;   // 사고 차를 지나쳤다 — 원 차로 복귀
    }
    return false;
  }

  /** 277차 — `o`가 `car`의 앞 통로 안인가. 통로 = 앞으로 0.2~2.1타일 · 옆으로 1.35타일(차 반폭 + 상대 반길이) */
  private inCorridor(car: Car, o: Car): { ahead: number } | null {
    const dx = o.px - car.px, dy = o.py - car.py;
    const ahead = dx * car.ux + dy * car.uy;
    if (ahead <= 0.2 || ahead >= 2.1 + this.stopGap(car)) return null;
    const side = Math.abs(dx * -car.uy + dy * car.ux);
    return side < 1.35 ? { ahead } : null;
  }

  /**
   * 277차 — 다른 도로의 차가 앞 통로를 막고 있는가. 같은 도로는 앞차 따라가기 · 추월 · 대향 차로 규칙이 맡는다.
   * 사고로 선 차 · 나를 보지 않는 차(멈췄든 지나가든)는 그대로 장애물이다.
   * 서로를 앞에 두면(동시에 모서리에 닿음) 교차점에 가까운 쪽(앞 거리가 짧은 쪽)이 간다 — 「상대가 기다리는 중」을
   * 장애물로 치면 서로 상대 때문에 기다리는 교착이 생긴다.
   * 마주 오는 차(진행 방향이 거의 반대 — 상 · 하행이 따로 그려진 도로)는 제 차로를 지나가므로 보지 않는다.
   */
  private crossBlocked(car: Car): boolean {
    for (const o of this.cars) {
      if (o === car || o.fade > 0 || o.road === car.road) continue;
      if ((o.deck ?? false) !== (car.deck ?? false)) continue;   // 고가 위 ↔ 밑은 서로 모른다
      if (o.ux * car.ux + o.uy * car.uy < -0.7) continue;
      const mine = this.inCorridor(car, o);
      if (!mine) continue;
      if (o.halt > 0) return true;
      const theirs = this.inCorridor(o, car);
      if (!theirs) return true;
      if (mine.ahead > theirs.ahead + 0.05) return true;
      if (Math.abs(mine.ahead - theirs.ahead) <= 0.05 && this.cars.indexOf(car) > this.cars.indexOf(o)) return true;
    }
    return false;
  }

  /**
   * 플레이어 상호작용 — 매 틱 호출. 차량 0.75타일 안에 들어오면(캐릭터가 차에 부딪힘) hit 반환 +
   * 그 차량 잠시 정지(`ACCIDENT_HALT_SEC`). 접근 대기는 mustWait가 처리.
   */
  /** 184차 — 타일 좌표가 고가 상판 위인가 (씬이 OverpassSystem으로 주입) */
  elevatedAt?: (x: number, y: number) => boolean;
  /** 184차 — 상판 깊이 (씬이 OverpassSystem에서 주입) */
  deckDepth = 30;
  /** 184차 — 플레이어가 상판 위에 있다 (씬이 매 프레임 갱신) */
  playerOnDeck = false;

  playerInteract(px: number, py: number): TrafficHit | null {
    let hit: TrafficHit | null = null;
    for (const car of this.cars) {
      if (car.fade > 0 || car.halt > 0) continue;
      if ((car.deck ?? false) !== this.playerOnDeck) continue;   // 184차 — 다른 층
      const dx = px - car.px, dy = py - car.py;
      const d = Math.hypot(dx, dy);
      if (d < 0.75) {
        car.halt = ACCIDENT_HALT_SEC;
        // 정확히 겹치면(d ≈ 0) 차량 진행 반대 방향으로 밀어낸다
        if (!hit) hit = d > 0.05 ? { dx: dx / d, dy: dy / d } : { dx: -car.ux, dy: -car.uy };
      }
    }
    return hit;
  }

  update(dtMs: number, viewX: number, viewY: number, player: { x: number; y: number } | null = null): void {
    const dt = Math.min(0.1, dtMs / 1000);
    const cull = 1800;
    for (const car of this.cars) {
      if (car.fade > 0) {
        car.fade -= dt;
        car.sprite.setAlpha(Math.max(0, car.fade / 0.6));
        if (car.fade <= 0) this.respawn(car);
      } else if (car.halt > 0) {
        car.halt -= dt;            // 사고 정지 — 제자리
        car.vel = 0;
        car.waiting = true;
      } else {
        const wait = this.mustWait(car, player);
        car.waiting = !!wait;
        // 277차 — 다른 도로의 차에 오래 막히면(교착) 사라졌다 다른 곳에서 나온다 — 막다른 끝과 같은 페이드
        car.jam = car.waiting && this.crossBlocked(car) ? (car.jam ?? 0) + dt : 0;
        if (car.jam > CROSS_JAM_SEC) { car.jam = 0; car.fade = 0.6; continue; }
        // 추월 횡 이동 스무딩 — 대기 중(대향차 틈 기다림)에도 차로 복귀는 진행한다
        const dLat = car.latTarget - car.lat;
        if (dLat !== 0) {
          const step = 2.5 * dt;
          car.lat += Math.abs(dLat) <= step ? dLat : Math.sign(dLat) * step;
        }
        // PIXEL_GRID 8 — 과속방지턱 앞뒤 1.5칸에서는 천천히(넘을 때 40%)
        const step = this.drive(car, dt, wait === 'hard');
        if (step > 0) this.advance(car, step);
        if (car.fade <= 0 && (step > 0 || dLat !== 0)) this.place(car);
      }
      const near = Math.abs(car.sprite.x - viewX) < cull && Math.abs(car.sprite.y - viewY) < cull;
      car.sprite.setVisible(near);
    }
  }

  /** PIXEL_GRID 8 — 과속방지턱 자리(칸 좌표 — 씬이 `SeamlessChunks.speedBumps()`로 넣는다) */
  bumps: { x: number; y: number }[] = [];
  private nearBump(x: number, y: number): boolean {
    for (const b of this.bumps) if (Math.abs(b.x + 0.5 - x) < 1.5 && Math.abs(b.y + 0.5 - y) < 1.5) return true;
    return false;
  }

  get count(): number { return this.cars.length; }

  destroy(): void {
    for (const c of this.cars) c.sprite.destroy();
    this.cars = [];
  }
}
