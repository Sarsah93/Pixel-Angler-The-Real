/**
 * @file BoatTraffic.ts
 * @description 운항하는 배 — 바다 위를 물보라를 끌며 오가는 어선 (345차 · 스프라이트 쌓기 시범)
 *
 * 사용자 지시(2026-12-02) — 「정박해있는 배도 있겠지만, 운항 중인 배들도 보여지게 하고 싶어」 ·
 * 「움직이는 차와 운항하는 배를 먼저 쌓아서 보여줘」(시범 그림 확인 뒤 게임에 넣는다).
 *
 * 그림은 `StackArt.boatModel`(복셀 단면 → 32방향 각도 그림 — 처음 그 각도를 볼 때 한 장씩 굽는다).
 * 물에 잠긴 바닥 두 층은 그리지 않는다(`BOAT_WATERLINE`) — 물 위에 떠 보인다.
 *
 * 움직임(배경 연출 — 게임 판정에 쓰지 않는다):
 *  - 바다 칸 중 물가에서 6칸 넘게 떨어진 칸만 다닌다(`waterDist` — 청크가 구운 「물가까지 거리」).
 *  - 목적지(가까운 먼바다 칸)를 하나 정해 배 길이의 세 배 반지름으로 크게 돌며 다가가고(409(9)), 닿으면 다음 목적지를 고른다.
 *    뱃머리 앞 3칸이 물가에 가까우면 목적지를 바꾸고 더 세게 돈다.
 *  - 화면에서 멀리(90칸 넘게) 떨어진 배는 화면 밖 먼바다로 옮겨 놓는다 — 플레이어 근처에 늘 몇 척이 오간다.
 *  - 고물에서 물보라 점을 뿌리고, 점은 시간이 지나며 옆으로 퍼지고 옅어진다(V자 항적).
 * 난수는 시드를 받는다 — 같은 세션의 두 사람이 같은 배 무리로 시작한다(위치는 프레임 차이로 갈린다 — 차와 같다).
 *
 * 398 — 배와 낚시 줄(사용자 지시 「배가 낚시하는 걸 피해가도록 … 찌에 닿으면 그냥 회수」):
 *  - 씬이 물에 든 찌 목록(`floats` — 인물 · 나 · 거치대)을 넘긴다. 뱃머리 앞 10칸 · 뱃길 옆 3칸 안의 찌는 비켜 돈다
 *    (core `floatAvoidTurn` — 돌림 빠르기 한계는 그대로라 바로 앞에 떨어진 찌는 못 비킬 수 있다).
 *  - 선체(돌린 직사각형) + 반 칸 안에 찌가 들면 `onFloatHit` 한 번(core `hullGap` — 두 칸 멀어지면 다시 셀 수 있다).
 *  - 1인칭(필드가 멈춘 동안)은 씬이 `update`를 대신 불러 배가 계속 다니고, `views`로 3D 무대에 같은 배를 넘긴다.
 */

import Phaser from 'phaser';
import { BOAT_LANE, BOAT_RING_EVERY, boatLocal, floatAvoidTurn, hullGap, mpRng } from '@tra/core';
import { Y_SORT } from './YSort.js';
import { BOAT_WATERLINE, boatModel, cachedModel, stackAngleIndex, stackOrigin, stackTexture, type BoatLook } from './StackArt.js';
import { PRERENDER_VEHICLES } from '../../data/PrerenderVehicleArt.js';
import { vehicleFrame, vehicleSheetKey } from './VehicleArt.js';

/** PIXEL_GRID 3 — 배 모습 → 3D로 구운 띠 id(길이 · 폭은 옛 칸 × 2px) */
function boatSheetId(b: BoatLook): string {
  return `boat_${b.len * 2}_${b.beam * 2}_${b.hull.toString(16)}_${(b.keel ?? 0x9a3a30).toString(16)}_${Math.round((b.house ?? 0.4) * 100)}${b.lamps === false ? '_nolamp' : ''}`;
}

/** 배 모습 셋 — 푸른 채낚기 배 · 흰 소형 어선 · 붉은 선체 */
const LOOKS: BoatLook[] = [
  { len: 78, beam: 24, hull: 0x2f66b0 },
  { len: 62, beam: 20, hull: 0xe8eef2, keel: 0x2f66b0, house: 0.5 },
  { len: 70, beam: 22, hull: 0xb5403a, keel: 0x3a3f4a, house: 0.42, lamps: false },
];
const OPTS = { zMin: BOAT_WATERLINE };

/** 먼바다로 볼 물가 거리(칸) · 뱃머리 앞을 볼 때 물러설 거리 */
const OPEN_SEA = 6;
const AHEAD_MIN = 3;
/** 409(9) 도는 반지름(배 길이의 배수 — 평소 · 급히 비킬 때는 늦추고 좁게) · 빨라지고 느려지는 정도(px/s²) · 키를 꺾는 데 걸리는 시간(초) */
const TURN_LEN = 3, TURN_LEN_HARD = 1.4, BOAT_ACCEL = 14, RUDDER_SEC = 1.4;
/** 뱃길 앞을 보는 거리(칸) */
const PROBES = [2, 4, 6, 8] as const;
/** 화면에서 이만큼(칸) 넘게 멀어지면 옮겨 놓는다 */
const FAR_TILES = 90;

interface Wake { x: number; y: number; nx: number; ny: number; age: number }
/** 398 물에 든 찌 하나(월드 px) — id는 씬이 닿은 뒤 누구 것인지 가른다 */
export interface BoatFloat { id: string; x: number; y: number }
/** 398 1인칭 3D 무대에 넘기는 배 — 자리 · 방향(월드 px · 라디안) · 길이 · 폭(px) · 선체 색 */
export interface BoatView { x: number; y: number; heading: number; len: number; beam: number; hull: number }
/** 398 1인칭이 받는 배 — 지도 칸 자리(소수) · 방향(라디안) · 길이 · 폭(m) · 선체 색 */
export interface FpTrafficBoat { tx: number; ty: number; heading: number; lenM: number; beamM: number; hull: number }
/** 398 배가 찌에 닿아 채비를 걷었을 때 남기는 말(필드 머리 위 · 일지) */
export const BOAT_PASS_KO = '배가 지나가서 채비를 걷었다';
interface Boat {
  x: number; y: number;
  /** 뱃머리 방향(라디안 · 0 = 위 · 시계 방향) */
  heading: number;
  speed: number;
  /** 409(9) 지금 빠르기(px/s) · 도는 빠르기(라디안/s) · 물가를 비켜 도는 쪽(0 = 안 비킴) */
  vel: number; yaw: number; shore: number;
  tx: number; ty: number;
  sprite: Phaser.GameObjects.Image;
  id: string;
  look: BoatLook;
  artNow: string;
  wake: Wake[];
  emit: number;
  /** MOTION_FX — 다음 파도 고리까지 남은 초 */
  ring: number;
  bob: number;
  fade: number;
  /** 398 이번에 닿은 찌(멀어지면 지운다) · 비키려고 목적지를 바꾼 찌 */
  hits: Set<string>;
  avoidId: string | null;
}

export class BoatTraffic {
  private boats: Boat[] = [];
  private readonly g: Phaser.GameObjects.Graphics;
  private readonly rnd: () => number;

  constructor(
    private readonly scene: Phaser.Scene,
    private readonly tr: number,
    private readonly cols: number,
    private readonly rows: number,
    private readonly waterDist: (c: number, r: number) => number,
    startX: number, startY: number,
    seed?: number,
  ) {
    this.rnd = seed !== undefined ? mpRng(seed ^ 0x5b0a7) : Math.random;
    this.g = scene.add.graphics().setDepth(19.5);
    // 배 수 — 시작 자리 둘레의 먼바다 칸 수로 정한다(바다가 없으면 0)
    let open = 0;
    for (let i = 0; i < 400; i++) {
      const c = Math.floor(startX / tr + (this.rnd() - 0.5) * 120), r = Math.floor(startY / tr + (this.rnd() - 0.5) * 120);
      if (this.waterDist(c, r) >= OPEN_SEA) open++;
    }
    const n = open < 12 ? 0 : Math.min(5, 1 + Math.floor(open / 60));
    for (let i = 0; i < n; i++) {
      const look = LOOKS[i % LOOKS.length];
      const id = `boat_${look.len}_${look.hull.toString(16)}`;
      // PIXEL_GRID 3 — 3D로 구운 1px 배(16방향 띠)가 먼저 · 못 실었으면 쌓은 그림
      const vid = boatSheetId(look), va = PRERENDER_VEHICLES[vid], sk = vehicleSheetKey(vid);
      let sprite: Phaser.GameObjects.Image, key: string;
      if (va && scene.textures.exists(sk)) {
        sprite = scene.add.image(0, 0, sk, 0).setOrigin(va.ax / va.fw, va.ay / va.fh); key = `${sk}#`;
      } else {
        const m = cachedModel(id, () => boatModel(look));
        const k0 = stackTexture(scene, id, () => boatModel(look), 0, OPTS);
        if (!k0) continue;
        const [ox, oy] = stackOrigin(m, OPTS);
        sprite = scene.add.image(0, 0, k0).setOrigin(ox, oy); key = k0;
      }
      const b: Boat = { x: 0, y: 0, heading: this.rnd() * Math.PI * 2, speed: 34 + this.rnd() * 26, vel: 0, yaw: 0, shore: 0, tx: 0, ty: 0, sprite, id, look, artNow: key, wake: [], emit: 0, ring: this.rnd() * 0.4, bob: this.rnd() * 6, fade: 1, hits: new Set(), avoidId: null };
      if (!this.place(b, startX, startY, 8, 60)) { sprite.destroy(); continue; }
      this.boats.push(b);
    }
  }

  get count(): number { return this.boats.length; }

  /**
   * MOTION_FX 1단계 — 배가 움직이며 고물에서 파도 고리를 낸다(씬이 core `WaveField.emit`으로 넘긴다).
   * 큰 배(길이 70 이상) = boat_large · 그 밖 = boat_small. heading = 뱃머리 방향(V자 두 갈래만 퍼진다).
   */
  onRing?: (x: number, y: number, large: boolean, heading: number) => void;
  /** MOTION_FX — 그 자리 파도 높이(배가 다른 배 항적 · 너울에 들썩인다). 없으면 혼자 출렁인다 */
  waveAt?: (x: number, y: number) => number;
  /** 398 물에 든 찌(매 프레임 — 작은 목록) */
  floats?: () => readonly BoatFloat[];
  /** 398 선체가 찌에 닿았다(찌마다 한 번) */
  onFloatHit?: (id: string) => void;

  /** 먼바다 칸 하나를 (cx, cy) 둘레 min ~ max 칸 안에서 고른다 */
  private pickOpen(cx: number, cy: number, min: number, max: number): [number, number] | null {
    for (let k = 0; k < 60; k++) {
      const a = this.rnd() * Math.PI * 2, d = min + this.rnd() * (max - min);
      const c = Math.floor(cx / this.tr + Math.cos(a) * d), r = Math.floor(cy / this.tr + Math.sin(a) * d);
      if (c < 2 || r < 2 || c >= this.cols - 2 || r >= this.rows - 2) continue;
      if (this.waterDist(c, r) >= OPEN_SEA) return [(c + 0.5) * this.tr, (r + 0.5) * this.tr];
    }
    return null;
  }

  private place(b: Boat, cx: number, cy: number, min: number, max: number): boolean {
    const at = this.pickOpen(cx, cy, min, max);
    if (!at) return false;
    [b.x, b.y] = at;
    b.wake = [];
    b.vel = b.speed; b.yaw = 0; b.shore = 0;
    b.hits.clear(); b.avoidId = null;
    this.retarget(b);
    return true;
  }

  private retarget(b: Boat): void {
    const t = this.pickOpen(b.x, b.y, 10, 30);
    if (t) { [b.tx, b.ty] = t; }
    else { b.tx = b.x - Math.sin(b.heading) * this.tr * 10; b.ty = b.y + Math.cos(b.heading) * this.tr * 10; }
  }

  private distAt(x: number, y: number): number {
    return this.waterDist(Math.floor(x / this.tr), Math.floor(y / this.tr));
  }

  /** 409(9) 뱃길 왼쪽(−1) · 오른쪽(+1) 중 물이 더 트인 쪽 */
  private openSide(b: Boat): number {
    const room = (s: number): number => {
      let sum = 0;
      for (const a of [0.6, 1.2, 1.8]) for (const d of [3, 6]) sum += this.distAt(b.x + Math.sin(b.heading + s * a) * this.tr * d, b.y - Math.cos(b.heading + s * a) * this.tr * d);
      return sum;
    };
    return room(-1) > room(1) ? -1 : 1;
  }

  /** 398 찌를 비켜 가려고 목적지를 그 반대쪽 먼바다로(못 찾으면 돌림만) */
  private retargetAway(b: Boat, sign: number): void {
    const a = b.heading + sign * 0.9, d = this.tr * 20;
    const x = b.x + Math.sin(a) * d, y = b.y - Math.cos(a) * d;
    if (this.distAt(x, y) >= OPEN_SEA) { b.tx = x; b.ty = y; }
  }

  /** 398 1인칭 3D 무대에 넘길 배(out을 비우고 채운다) */
  views(out: BoatView[]): BoatView[] {
    out.length = this.boats.length;
    for (let i = 0; i < this.boats.length; i++) {
      const b = this.boats[i]!, o = (out[i] ??= { x: 0, y: 0, heading: 0, len: 0, beam: 0, hull: 0 });
      o.x = b.x; o.y = b.y; o.heading = b.heading; o.len = b.look.len * 2; o.beam = b.look.beam * 2; o.hull = b.look.hull;
    }
    return out;
  }

  update(dtMs: number, camX: number, camY: number): void {
    const dt = Math.min(0.1, dtMs / 1000);
    this.g.clear();
    const floats = this.floats?.() ?? [];
    const look = BOAT_LANE.lookTiles * this.tr, lane = BOAT_LANE.laneTiles * this.tr;
    const hitPx = BOAT_LANE.hitTiles * this.tr, clearPx = BOAT_LANE.clearTiles * this.tr;
    for (const b of this.boats) {
      // 너무 멀면 화면 밖 먼바다로 옮긴다(옅게 사라졌다가 나타난다)
      if (Math.hypot(b.x - camX, b.y - camY) > FAR_TILES * this.tr) { if (!this.place(b, camX, camY, 22, 50)) continue; }
      // 목적지로 천천히 돈다 · 앞이 물가면 목적지를 바꾸고 더 세게 돈다
      const want = Math.atan2(b.tx - b.x, -(b.ty - b.y));
      let diff = Math.atan2(Math.sin(want - b.heading), Math.cos(want - b.heading));
      const fx = Math.sin(b.heading), fy = -Math.cos(b.heading), lenPx = b.look.len * 2;
      let turn = b.vel / (TURN_LEN * lenPx), hard = false;
      const near = PROBES.some((k) => this.distAt(b.x + fx * this.tr * k, b.y + fy * this.tr * k) < AHEAD_MIN);
      if (near) {
        // 앞이 물가 — 더 트인 쪽을 한 번 정해 그쪽으로 좁게 돈다(정한 쪽은 앞이 트일 때까지 바꾸지 않는다)
        if (!b.shore) { b.shore = this.openSide(b); this.retarget(b); }
        diff = b.shore * Math.PI / 2; hard = true; turn = b.vel / (TURN_LEN_HARD * lenPx);
      } else if (floats.length) {
        // 398 뱃머리 앞 찌 — 가장 센 돌림 하나로 비킨다(물가 비키기가 먼저)
        let best = 0, bestId: string | null = null;
        for (const f of floats) {
          const l = boatLocal(b, f.x, f.y), k = floatAvoidTurn(l.ahead, l.side, look, lane);
          if (Math.abs(k) > Math.abs(best)) { best = k; bestId = f.id; }
        }
        if (best !== 0) {
          if (b.avoidId !== bestId) { b.avoidId = bestId; this.retargetAway(b, Math.sign(best)); }
          diff = Math.sign(best) * Math.PI / 2; turn = b.vel / (TURN_LEN_HARD * lenPx) * Math.abs(best);
        } else b.avoidId = null;
      }
      if (!near) b.shore = 0;
      // 409(9) 배는 제자리에서 돌지 않는다 — 도는 빠르기 = 나아가는 빠르기 ÷ 반지름 · 키는 천천히 먹는다 · 크게 돌 때는 늦춘다
      const wantYaw = Phaser.Math.Clamp(diff * 0.6, -turn, turn);
      b.yaw += Phaser.Math.Clamp(wantYaw - b.yaw, -turn / RUDDER_SEC * dt * (hard ? 2.5 : 1), turn / RUDDER_SEC * dt * (hard ? 2.5 : 1));
      b.heading += b.yaw * dt;
      const slow = hard ? 0.55 : Math.abs(diff) > 1.2 ? 0.7 : 1;
      b.vel += Phaser.Math.Clamp(b.speed * slow - b.vel, -BOAT_ACCEL * dt, BOAT_ACCEL * dt);
      b.x += Math.sin(b.heading) * b.vel * dt;
      b.y -= Math.cos(b.heading) * b.vel * dt;
      if (Math.hypot(b.tx - b.x, b.ty - b.y) < Math.max(this.tr * 2, TURN_LEN * lenPx)) this.retarget(b);
      if (this.distAt(b.x, b.y) < 1) { this.place(b, b.x, b.y, 4, 30); continue; }   // 뭍에 닿으면(지도 끝 · 좁은 물) 다른 먼바다로
      // 398 선체가 찌에 닿았다 — 찌마다 한 번(두 칸 멀어지면 다시 셀 수 있다)
      for (const f of floats) {
        const gap = hullGap(b, b.look.len, b.look.beam, f.x, f.y);
        if (gap < hitPx && !b.hits.has(f.id)) { b.hits.add(f.id); this.onFloatHit?.(f.id); }
        else if (gap > clearPx) b.hits.delete(f.id);
      }
      if (b.hits.size) for (const id of b.hits) if (!floats.some((f) => f.id === id)) b.hits.delete(id);   // 거둔 찌는 잊는다(다시 던지면 새로 센다)
      // 물보라 — 고물에서 점을 뿌린다
      b.emit -= dt;
      const sternK = b.look.len;   // 칸 하나 = 2px · 길이의 절반이 고물
      if (b.emit <= 0) {
        b.emit = 0.07;
        b.wake.push({ x: b.x - fx * sternK, y: b.y - fy * sternK, nx: -fy, ny: fx, age: 0 });
        if (b.wake.length > 60) b.wake.shift();
      }
      b.ring -= dt * (b.vel / b.speed);
      if (b.ring <= 0 && this.onRing) { b.ring = BOAT_RING_EVERY; this.onRing(b.x - fx * sternK * 0.6, b.y - fy * sternK * 0.6, b.look.len >= 70, b.heading); }
      for (const w of b.wake) w.age += dt;
      while (b.wake.length && b.wake[0].age > 3.2) b.wake.shift();
      // 그림 — 가는 쪽 각도의 그림(32장 중 하나) · 물결에 한 칸 들썩
      if (b.artNow.endsWith('#')) {
        // PIXEL_GRID 3 — 구운 띠: 뱃머리 쪽 칸(16개 중 하나)
        const f = vehicleFrame(b.heading);
        if (b.sprite.frame.name !== String(f)) b.sprite.setFrame(f);
      } else {
        const idx = stackAngleIndex(b.heading);
        const key = stackTexture(this.scene, b.id, () => boatModel(b.look), idx, OPTS);
        if (key && key !== b.artNow) { b.sprite.setTexture(key); b.artNow = key; }
      }
      b.bob += dt * 1.7;
      // MOTION_FX — 물 상태가 있으면 그 자리 파도 높이로(다른 배 항적이 오면 들썩인다 · 1px 단위)
      const bobY = this.waveAt ? Math.round(Math.max(-2, Math.min(2, this.waveAt(b.x, b.y) * 1.6))) : Math.round(Math.sin(b.bob)) * 1;
      // PIXEL_GRID — 그릴 때 한 번만 맞춘다(roundPixels). 옛 2px 격자 맞춤은 뺐다(1px 그림)
      b.sprite.setPosition(b.x, b.y + bobY).setDepth(20 + b.y * Y_SORT.k);
      const seen = Math.abs(b.x - camX) < 1600 && Math.abs(b.y - camY) < 1100;
      b.sprite.setVisible(seen);
      if (seen) this.drawWake(b);
    }
  }

  /** V자 항적 — 점은 시간이 지나며 옆으로 퍼지고 옅어진다(2px 입자) */
  private drawWake(b: Boat): void {
    for (const w of b.wake) {
      const s = 1 - w.age / 3.2;
      if (s <= 0) continue;
      const spread = 6 + w.age * 18;
      for (const sg of [-1, 1]) {
        const x = Math.round((w.x + w.nx * spread * sg) / 2) * 2, y = Math.round((w.y + w.ny * spread * sg) / 2) * 2;
        this.g.fillStyle(0xe6f4fa, 0.7 * s);
        this.g.fillRect(x - 2, y - 1, 4, 2);
      }
      if (w.age < 1.2) {
        this.g.fillStyle(0xd8eef6, 0.55 * (1 - w.age / 1.2));
        this.g.fillRect(Math.round(w.x / 2) * 2 - 4, Math.round(w.y / 2) * 2 - 1, 8, 2);
      }
    }
  }

  destroy(): void {
    for (const b of this.boats) b.sprite.destroy();
    this.boats = [];
    this.g.destroy();
  }
}
