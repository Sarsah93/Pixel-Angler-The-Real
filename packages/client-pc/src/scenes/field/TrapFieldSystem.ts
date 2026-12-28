/**
 * @file TrapFieldSystem.ts
 * @description 인-맵 통발 필드 시스템 (121차) — 설치(아이템 소모·미끼 소모·실측 수심) · 부표 렌더 · 수거([F]) · 분실 · 반환.
 *
 * 레거시 TrapScene(별도 씬·추상 지도)을 대체한다. 통발은 **아이템으로 소유**(직판장 구매) → 물가에서 T 또는
 * 인벤 '통발 놓기' → 던질 수 있는 물 타일(플레이어 4타일 이내 · 육지 거리 ≤ 3타일)에 설치 → wall-clock 침지
 * (S14 §6 불변조건 — 게임 시계가 실시간) → [F] 수거. 수거 시 분실 롤(조류·침지·내구도 — core `rollTrapLoss`)
 * 1회, 살아 있으면 포획물을 쿨러/인벤으로 보내고 통발 아이템을 되돌려 준다(내구도 0이면 파손).
 * 산란기 도루묵(10~12월) 포획은 강원 조례 위반 → 적발 롤(채집과 같은 규칙).
 *
 * 408차 — 통발 손맛(사용자 답 넷 「던지고 줄 묶기 · 손 번갈아 당기기 · 1px 판에서 하나씩 · 부표 · 바닥 · 미끼 갈기」):
 *  - 클릭 놓기 대신 던지기 — C(또는 왼쪽 버튼)를 누른 만큼 고리가 발치에서 나가고, 떼면 아래로 휘둘러 던진다(core `trapThrowPlan`).
 *    줄은 던진 사람 발치 물가에 묶인다(매듭 · 말뚝) — 부표까지 줄이 물 위에 눕는다.
 *  - 떨어진 칸의 바닥(바위 · 모래 · 펄 — core `trapBottomAt`)이 드는 것과 걸림을 가른다.
 *  - 부표는 1px 그림 · 실측 파고만큼 흔들림 · 머리 위 글 대신 시계 칩(담근 몫 · 다 되면 초록).
 *  - [F] = 그 자리에서 숙여 손 번갈아 줄을 걷는다(408(2) — 탑다운 · `TrapHaulField`). 발치에 올리면 작은 3D 창(`ui/TrapPeekPanel`)에서
 *    통발을 돌려 보며 하나씩 꺼내 담거나 놓아주고, 미끼를 갈아 다시 던지거나 거둔다.
 */

import { LedgerStore } from '../../store/LedgerStore.js';
import { worldLabelStyle } from '../../ui/WorldLabel.js';
import { cv } from '../../ui/ColorAssist.js';
import { Pix } from '../../ui/ForageBoardArt.js';
import Phaser from 'phaser';
import {
  type DeployedTrap, type RegionTerrain, type SpotType, type TrapSpec, type TrapIndividual,
  getTrapById, getCreatureById, getFishById, resolveLegal, closedFor, trapCatchKind, type TrapDeploymentContext,
  rollTrapIndividuals, rollHideoutVisitors, rollTrapLoss, trapTideMult, averageTideFlow01, tideRegionK, validateTrapDeployment, getNextOptimalHarvestTime,
  trapSeasonViolations, rollEnforcement, GANGWON_FORAGE_ORDINANCE,
  calculateTideInfo, TUNING,
  trapThrowPlan, trapMassKg, trapBottomAt, trapSortMistakes, TrapHaul, type TrapHaulInit,
  particle, trapSinkerOf, trapNeedsSinker, trapDriftShare, tideRegionFlowK, type TrapSinkerId, type BottomKind,
} from '@tra/core';
import { TrapHaulField, TRAP_SINKER_COLOR } from './TrapHaulField.js';
import { GuideTour, tourSeen, guideTipsEnabled } from '../../ui/GuideTour.js';
import { isHometownRegion, hometownBlockReasonKo, forageItemSpeciesId, type LiveTie } from '@tra/core';   // 305차
import { GameState } from '../../store/GameState.js';
import { MultiplayerClient } from '../../net/MultiplayerClient.js';
import { StoryStore } from '../../store/StoryStore.js';
import { InventoryStore, type InvItem } from '../../store/InventoryStore.js';
import { addItemOrMail } from '../../store/MailDeliver.js';   // 296차
import type { CoolerFishInput } from '../../store/CoolerStore.js';
import { DiscoveryStore } from '../../store/DiscoveryStore.js';
import { resolveFishTexture } from '../../data/FishTextures.js';
import { forageTexKey } from './ForageSystem.js';
import { playSfx } from '../../audio/SfxBank.js';
import { trapSinkerTemplate } from '../../data/ShopCatalog.js';
import type { TrapDeployCallbacks, TrapGauge } from '../../ui/TrapDeployPanel.js';
import { drawHungTrap, drawTie, feetWater, splashRings } from './HungNet.js';   // 410(5) — 발치에 매단 통발
import { LiveWellStore, type LiveKeepPick } from '../../store/LiveWellStore.js';   // 410 — 통발에 맡긴 것
import { creatureIdOf, isFishId, stowCatch } from '../../store/CatchTransfer.js';
import { shakeScreen } from '../../ui/ScreenShake.js';

export interface TrapHost {
  scene: Phaser.Scene;
  tr: number;
  cols: number;
  rows: number;
  regionId: string;
  mapKey: string;
  terrainAt: (c: number, r: number) => RegionTerrain | undefined;
  waterDistAt?: (c: number, r: number) => number;
  breakwaterClassAt?: (c: number, r: number) => number;
  isIsletAt?: (c: number, r: number) => boolean;
  /** 물 타일 실측 수심(m) — 육지 거리 × 수심 프로필 */
  depthAtWaterTile: (c: number, r: number) => number;
  player: () => { x: number; y: number };
  blocked: () => boolean;
  pushLog: (msg: string) => void;
  floatingHint: (msg: string) => void;
  /** 확인 팝업 — 씬의 openPopup(ConfirmDialog) 경유 */
  confirm: (message: string, onYes: () => void) => void;
  /** 통발 설치 패널 열기 — 씬의 openPopup 경유 */
  openDeployPanel: (onPick: TrapDeployCallbacks['onPick'], gauge: (spec: TrapSpec, sinker: TrapSinkerId | null) => TrapGauge) => void;
  /** 벌금을 낼 돈이 없을 때 — 씬의 파산 연출(채집 단속과 같은 길) */
  bankrupt?: (fineWon: number) => void;
  // ── 408차 던지기 · 당기기 ──
  /** 마우스가 가리키는 필드 좌표 */
  pointerWorld: () => { x: number; y: number };
  /** 필드 1px = 몇 m */
  metersPerPx: () => number;
  /** 이 낚시터의 바위 몫(0~1 — 밑걸림 위험) */
  rockShare: () => number;
  /** 출조 구역 id(바닥 진흙 몫) */
  areaId: () => string | null;
  /** 근력(던지는 거리 · 끌어 올리는 힘) */
  strength: () => number;
  /** 실측 파고(m) — 부표 흔들림 */
  waveM: () => number;
  /** 398 — 줄 자리 예약(매어 둔 배가 비켜 선다 · 부표가 배 밑에 깔리지 않게) */
  reserveLane?: (cells: number[]) => void;
  /** 408 — 그 점이 매어 둔 배 위인가 */
  boatAt?: (x: number, y: number) => boolean;
  /** 408(2) 줄 걷는 자세(바라볼 쪽 · 두 장 중 하나) — null이면 풀기 */
  setHaulPose: (p: { dx: number; dy: number; frame: 0 | 1 } | null) => void;
  /** 410(5) 서 있는 자리에서 줄을 묶을 데 · 물에 뜬 발판이 지금 내려간 만큼(px) · 데이터 지역(물높이) */
  tieAt: () => LiveTie;
  deckDy: (x: number, y: number) => number;
  dataRegion: string;
  /** 매단 통발 속을 본다(살림 창) */
  openHungTrap: (instanceId: string) => void;
  /** 408(2) 작은 3D 통발 창 — 하나씩 꺼내 담거나 놓아주고 미끼를 고른다. 끝나면 결과 */
  openPeek: (opts: TrapPeekOpen, onEnd: (r: TrapPeekResult) => void) => void;
}

/** 408(2) 통발 창에 넘기는 것 */
export interface TrapPeekOpen {
  spec: TrapSpec;
  catch: TrapIndividual[];
  regionId: string;
  sinker: TrapSinkerId | null;
}

/** 408(2) 통발 창의 끝 */
export interface TrapPeekResult {
  kept: TrapIndividual[];
  released: TrapIndividual[];
  /** 같은 통발에 이 미끼를 갈아 다시 던진다(null = 거둔다) */
  rebait: InvItem | null;
}

/** 408 걷기의 끝 */
interface TrapHaulResult {
  /** 'quit' = 당기다 그만둠(통발은 물에 그대로) · 'snapped' = 줄이 끊어짐 · 'done' = 올려서 골랐다 */
  outcome: 'quit' | 'snapped' | 'done';
  kept: TrapIndividual[];
  released: TrapIndividual[];
  /** 쓸린 줄(0~1) */
  wear01: number;
  /** 고른 뒤 — 같은 통발에 이 미끼를 갈아 다시 던진다(null = 거둔다) */
  rebait: InvItem | null;
}

/** 408 부표 그림(11 × 12 · 1px) — 주황 몸 · 흰 띠 · 짙은 테 · 위 꼭지 */
function ensureBuoyTexture(scene: Phaser.Scene): void {
  if (scene.textures.exists('trap_buoy_px')) return;
  const W = 11, H = 12, p = new Pix(W, H);
  const OUT = 0x2a1810, BODY = 0xf07a2c, LIT = 0xffa45a, DARK = 0xb4501c, BAND = 0xf4efe2;
  for (let y = 3; y < H; y++) for (let x = 0; x < W; x++) {
    const dx = (x - 5) / 5.2, dy = (y - 7.5) / 4.4;
    const r = dx * dx + dy * dy;
    if (r > 1) continue;
    const edge = r > 0.72;
    let c = edge ? OUT : y >= 6 && y <= 7 ? BAND : x <= 3 && y <= 6 ? LIT : x >= 7 || y >= 10 ? DARK : BODY;
    if (edge && y < 6) c = OUT;
    p.put(x, y, c);
  }
  p.rect(5, 0, 1, 3, OUT); p.put(4, 0, OUT); p.put(6, 0, OUT); p.put(5, 1, 0xd8c8a0);
  const tex = scene.textures.createCanvas('trap_buoy_px', W, H);
  if (!tex) return;
  const ctx = tex.getContext(), img = ctx.createImageData(W, H);
  img.data.set(p.d); ctx.putImageData(img, 0, 0); tex.refresh();
  tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
}

/** 408 날아가는 통발(필드 px) */
interface TrapFlight {
  sx: number; sy: number; ex: number; ey: number; t: number; dur: number;
  spec: TrapSpec; trapItem: InvItem; baitItem: InvItem | null; keep: LiveKeepPick[]; sinker: TrapSinkerId | null; tx: number; ty: number; distM: number;
  ax: number; ay: number; depthM: number;
  /** 410(5) 던지지 않고 발치에 매단다 — 묶은 자리 */
  tie?: LiveTie;
}

export class TrapFieldSystem {
  private host: TrapHost;
  private buoys = new Map<string, { c: Phaser.GameObjects.Container; rope: Phaser.GameObjects.Graphics; /** 매단 통발은 부표 · 시계 칩이 없다 */ chip?: Phaser.GameObjects.Graphics; img?: Phaser.GameObjects.Image; /** 매단 통발 — 줄을 그릴 때의 갑판 높이 */ dy?: number }>();
  /**
   * 남이 놓은 통발 (145차 — 사용자 지시 "설치하는 순간 다른 유저에게도 보이도록").
   * 같은 물 타일을 두 사람이 쓰기 때문에, 안 보이면 같은 자리에 겹쳐 놓으려다 충돌한다.
   * 보이기만 하고 **건드릴 수는 없다** — 포획물·분실 롤·조례 적발은 놓은 사람의 몫이다.
   */
  private peerBuoys = new Map<string, { c: Phaser.GameObjects.Container }>();
  private peerSyncAt = 0;
  private previewG?: Phaser.GameObjects.Graphics;
  private labelAcc = 0;
  /** 설치 모드 — 선택된 통발/미끼 아이템 */
  placing: { trapItem: InvItem; baitItem: InvItem | null; spec: TrapSpec; sinker: TrapSinkerId | null } | null = null;
  private nearTrap: DeployedTrap | null = null;
  /** 408 — C · 왼쪽 버튼을 누른 시간(초 · 음수 = 안 누름) */
  private aimHold = -1;
  private flight: TrapFlight | null = null;
  private flightG?: Phaser.GameObjects.Graphics;
  private bobT = 0;
  /** 408(2) 지금 걷고 있는 통발 */
  private haulF: TrapHaulField | null = null;

  constructor(host: TrapHost) {
    this.host = host;
    this.ensureTexture();
    this.renderAll();
  }

  // ═══════════════════════════════════════════════════
  // 이 맵의 통발
  // ═══════════════════════════════════════════════════

  private mine(): DeployedTrap[] {
    return GameState.deployedTraps.filter((t) => (t.mapId ?? t.spotId) === this.host.mapKey);
  }

  private ensureTexture(): void {
    ensureBuoyTexture(this.host.scene);
  }

  /** 담근 몫(0~1 — 최적 침지까지) · 다 됐나 · 지났나 */
  private soakOf(t: DeployedTrap): { frac: number; ready: boolean; over: boolean; canHarvest: boolean; soakH: number } {
    const soakH = (Date.now() - t.deployedAt.getTime()) / 3_600_000;
    const opt = getTrapById(t.trapSpecId)?.baitDurationHours ?? 8;
    return { frac: Math.min(1, soakH / opt), ready: soakH >= opt, over: soakH >= opt * 2, canHarvest: soakH >= TUNING.trap.minSoakHours, soakH };
  }

  /** 묶은 자리(구세이브 = 통발 칸 쪽 가장 가까운 뭍) */
  private anchorOf(t: DeployedTrap): { x: number; y: number } {
    if (t.anchorX !== undefined && t.anchorY !== undefined) return { x: t.anchorX, y: t.anchorY };
    const tr = this.host.tr;
    for (let r = 1; r <= 4; r++) for (const [dc, dr] of [[0, -1], [0, 1], [-1, 0], [1, 0], [-1, -1], [1, 1], [-1, 1], [1, -1]] as const) {
      const c = t.tileX + dc! * r, rr = t.tileY + dr! * r;
      const k = this.host.terrainAt(c, rr);
      if (k && k !== 'water') return { x: c * tr + tr / 2, y: rr * tr + tr / 2 };
    }
    return { x: t.tileX * tr + tr / 2, y: t.tileY * tr + tr / 2 };
  }

  /** 시계 칩 — 7 × 7 1px 원 · 담근 몫만큼 시계 방향으로 찬다 · 다 되면 초록 · 오래 두면 바랜 빨강 */
  private drawChip(g: Phaser.GameObjects.Graphics, t: DeployedTrap): void {
    g.clear();
    const s = this.soakOf(t);
    const fill = cv(s.over ? 0xc86a5a : s.ready ? 0x4af2a1 : 0xe5b84a);
    const R = 3.5;
    for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) {
      const dx = x + 0.5 - R, dy = y + 0.5 - R, r = Math.hypot(dx, dy);
      if (r > R) continue;
      if (r > R - 1) { g.fillStyle(0x1a1410, 1).fillRect(x - 3, y - 3, 1, 1); continue; }
      const ang = (Math.atan2(dx, -dy) + Math.PI * 2) % (Math.PI * 2);
      g.fillStyle(ang <= s.frac * Math.PI * 2 ? fill : 0xf4efe2, 1).fillRect(x - 3, y - 3, 1, 1);
    }
  }

  /** 줄 — 묶은 자리에서 부표까지 물 위에 눕는다(가운데가 조금 처짐 · 1px 점) · 매듭 · 말뚝 */
  private drawRope(g: Phaser.GameObjects.Graphics, ax: number, ay: number, bx: number, by: number, alpha = 1): void {
    g.clear();
    const len = Math.hypot(bx - ax, by - ay);
    const sag = Math.min(6, len * 0.06);
    const n = Math.max(2, Math.ceil(len));
    g.fillStyle(0xe2d6b6, 0.9 * alpha);
    for (let i = 0; i <= n; i++) {
      const u = i / n;
      const x = ax + (bx - ax) * u, y = ay + (by - ay) * u + Math.sin(u * Math.PI) * sag;
      g.fillRect(Math.round(x), Math.round(y), 1, 1);
    }
    // 매듭 · 말뚝(발치 물가)
    const kx = Math.round(ax), ky = Math.round(ay);
    g.fillStyle(0x2a1a10, alpha).fillRect(kx - 2, ky - 4, 4, 6);
    g.fillStyle(0x7a5232, alpha).fillRect(kx - 1, ky - 3, 2, 4);
    g.fillStyle(0xe2d6b6, alpha).fillRect(kx - 2, ky - 1, 4, 1);
  }

  /** 398과 같은 길 — 묶은 자리에서 부표 칸(둘레 한 칸)까지를 줄 자리로 잡아 매어 둔 배를 비킨다 */
  private reserveRopeLane(ax: number, ay: number, tx: number, ty: number): void {
    if (!this.host.reserveLane) return;
    const tr = this.host.tr, cells = new Set<number>();
    const bx = tx * tr + tr / 2, by = ty * tr + tr / 2, n = Math.max(1, Math.ceil(Math.hypot(bx - ax, by - ay) / (tr / 2)));
    for (let i = 0; i <= n; i++) cells.add(Math.floor((ay + (by - ay) * (i / n)) / tr) * this.host.cols + Math.floor((ax + (bx - ax) * (i / n)) / tr));
    for (let dr = -1; dr <= 1; dr++) for (let dc = -1; dc <= 1; dc++) cells.add((ty + dr) * this.host.cols + tx + dc);
    this.host.reserveLane([...cells]);
  }

  renderAll(): void {
    const alive = new Set<string>();
    const tr = this.host.tr;
    for (const t of this.mine()) {
      alive.add(t.instanceId);
      if (this.buoys.has(t.instanceId)) continue;
      const x = t.tileX * tr + tr / 2, y = t.tileY * tr + tr / 2;
      const a = this.anchorOf(t);
      this.reserveRopeLane(a.x, a.y, t.tileX, t.tileY);
      if (t.tie) {
        const c = this.host.scene.add.container(x, y).setDepth(6.7), g = this.host.scene.add.graphics();
        drawHungTrap(g); c.add(g);
        this.buoys.set(t.instanceId, { c, rope: this.host.scene.add.graphics().setDepth(t.tie === 'raft' ? 19.46 : 6.75), dy: NaN });
        continue;
      }
      const rope = this.host.scene.add.graphics().setDepth(6.75);
      this.drawRope(rope, a.x, a.y, x, y);
      const c = this.host.scene.add.container(x, y).setDepth(6.8);
      const img = this.host.scene.add.image(0, 0, 'trap_buoy_px').setOrigin(0.5, 1);
      const chip = this.host.scene.add.graphics();
      chip.setPosition(0, -17);
      c.add([img, chip]);
      this.buoys.set(t.instanceId, { c, chip, rope, img });
    }
    for (const [id, b] of this.buoys) if (!alive.has(id)) { b.c.destroy(); b.rope.destroy(); this.buoys.delete(id); }
    this.refreshLabels();
  }

  private refreshLabels(): void {
    for (const t of this.mine()) {
      const b = this.buoys.get(t.instanceId);
      if (b?.chip) this.drawChip(b.chip, t);
    }
  }

  // ═══════════════════════════════════════════════════
  // 설치
  // ═══════════════════════════════════════════════════

  /** T 키 / 인벤 '통발 놓기' */
  openDeploy(preselect?: InvItem): void {
    if (!GameState.hasLicense('trap_basic')) {
      this.host.floatingHint('통발 조업 기본 면허가 필요합니다 — L 면허 창');
      return;
    }
    const traps = InventoryStore.items.filter((i) => i.trapSpecId && i.qty > 0);
    if (traps.length === 0) {
      this.host.floatingHint('통발이 없습니다 — 직판장에서 구매');
      return;
    }
    this.host.openDeployPanel((trapItem, baitItem, sinker, keep) => (keep.length ? this.hangTrap(trapItem, sinker, keep) : this.startAim(preselect ?? trapItem, baitItem, sinker)), (spec, sinker) => this.gaugeOf(spec, sinker));
  }

  /** 409(13) 통발 + 추의 무게(kg) */
  private massOf(spec: TrapSpec, sinker: TrapSinkerId | null | undefined): number {
    return trapMassKg(spec) + (sinker ? trapSinkerOf(sinker).massKg : 0);
  }

  /** 담근 동안 바닥에서 쓸려 간 몫(0~1) */
  private driftOf(spec: TrapSpec, sinker: TrapSinkerId | null, o: { bottom: BottomKind; depthM: number; waveM: number; fromMs: number; toMs: number }): number {
    return trapDriftShare({ spec, trapMassKg: trapMassKg(spec), sinker, flowK: tideRegionFlowK(this.host.regionId), ...o });
  }

  /**
   * 그 자리에 닿는 파고(m) — 실측 파고는 먼바다 부이 값이다. 열두 쪽으로 400m를 훑어 뭍에 막히지 않은 쪽만큼만 친다(항 안쪽 0.2배 ~ 트인 바다 0.8배).
   */
  private waveAt(x: number, y: number): number {
    const tr = this.host.tr, c0 = x / tr, r0 = y / tr, far = 400 / (this.host.metersPerPx() * tr);
    let open = 0;
    for (let k = 0; k < 12; k++) {
      const a = (k / 12) * Math.PI * 2, dx = Math.cos(a), dy = Math.sin(a);
      let d = 3, c = 0, r = 0;
      do { d += 2; c = Math.floor(c0 + dx * d); r = Math.floor(r0 + dy * d); } while (d < far && (this.host.terrainAt(c, r) ?? 'water') === 'water');
      if (d >= far) open++;
    }
    return this.host.waveM() * (0.2 + 0.6 * Math.min(1, open / 6));   // 트인 바닷가도 등 뒤 절반은 뭍이다
  }

  /** 설치 창 막대 셋 — 끝까지 눌러 던진 거리 · 오늘 물살(다 담글 때까지)을 버티는 몫 · 끌어 올릴 무게 */
  private gaugeOf(spec: TrapSpec, sinker: TrapSinkerId | null): TrapGauge {
    const now = Date.now(), kg = this.massOf(spec, sinker), a = this.anchorPoint();
    const drift = this.driftOf(spec, sinker, { bottom: 'sand', depthM: 5, waveM: this.waveAt(a.x, a.y), fromMs: now, toMs: now + spec.baitDurationHours * 3_600_000 });
    return { throwM: trapThrowPlan(1.1, this.host.strength(), kg).distM, hold01: 1 - drift, massKg: kg };
  }

  /** 408 — 던질 통발 · 미끼를 들고 겨누기 시작(누르는 동안 고리가 나간다) */
  startAim(trapItem: InvItem, baitItem: InvItem | null, sinker: TrapSinkerId | null = null): void {
    const spec = getTrapById(trapItem.trapSpecId ?? '');
    if (!spec) return;
    this.placing = { trapItem, baitItem, spec, sinker: trapNeedsSinker(spec) ? sinker : null };
    this.aimHold = -1;
    if (!this.previewG) this.previewG = this.host.scene.add.graphics().setDepth(48);
    this.host.floatingHint('통발 던지기');
  }

  /** 줄을 묶을 자리 — 던지는 사람 발치(물가여야 한다) */
  private anchorPoint(): { x: number; y: number } {
    const p = this.host.player();
    return { x: Math.round(p.x), y: Math.round(p.y + 8) };
  }

  /** 발치 둘레 2칸 안에 물이 있나(물가에서만 던진다) */
  private atShore(): boolean {
    const a = this.anchorPoint(), tr = this.host.tr;
    const c0 = Math.floor(a.x / tr), r0 = Math.floor(a.y / tr);
    if (this.host.terrainAt(c0, r0) === 'water') return false;
    for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) if (this.host.terrainAt(c0 + dc, r0 + dr) === 'water') return true;
    return false;
  }

  /** 겨눈 쪽 · 누른 시간 → 떨어질 자리 */
  private aimLanding(wx: number, wy: number, holdSec: number): { x: number; y: number; tx: number; ty: number; distM: number; over01: number; power01: number } | null {
    if (!this.placing) return null;
    const a = this.anchorPoint();
    const dx = wx - a.x, dy = wy - a.y, len = Math.hypot(dx, dy);
    if (len < 1) return null;
    const plan = trapThrowPlan(holdSec, this.host.strength(), this.massOf(this.placing.spec, this.placing.sinker));
    const px = plan.distM / this.host.metersPerPx();
    const x = a.x + (dx / len) * px, y = a.y + (dy / len) * px;
    const tr = this.host.tr;
    return { x, y, tx: Math.floor(x / tr), ty: Math.floor(y / tr), distM: plan.distM, over01: plan.over01, power01: plan.power01 };
  }

  /** 떨어질 칸 판정 — 물 · 배 · 겹침 · 물가에서 던지나 */
  private placeCheck(tx: number, ty: number): { ok: boolean; reason?: string } {
    if (!this.atShore()) return { ok: false, reason: '물가에서 던진다' };
    if (this.host.terrainAt(tx, ty) !== 'water') return { ok: false, reason: '물에 닿지 않는다' };
    const tr = this.host.tr;
    if (this.host.boatAt?.(tx * tr + tr / 2, ty * tr + tr / 2)) return { ok: false, reason: '배가 있다' };
    if (this.mine().some((t) => t.tileX === tx && t.tileY === ty)) return { ok: false, reason: '이미 통발이 있습니다' };
    // 145차 — 남의 통발도 자리를 차지한다(서버가 거절하기 전에 여기서 막아 아이템 소모를 피한다)
    const peer = MultiplayerClient.peerTraps(this.host.mapKey).find((t) => t.tileX === tx && t.tileY === ty);
    if (peer) return { ok: false, reason: `${peer.ownerName} 님의 통발이 있습니다` };
    return { ok: true };
  }

  /** 408 — C · 왼쪽 버튼을 누르기 시작 */
  beginHold(): void {
    if (!this.placing || this.flight) return;
    this.aimHold = 0;
  }

  /** 408 — 뗐다 = 던진다 */
  releaseHold(): void {
    if (this.aimHold < 0) return;
    const hold = this.aimHold;
    this.aimHold = -1;
    const w = this.host.pointerWorld();
    this.throwToward(w.x, w.y, hold);
  }

  get aiming(): boolean { return this.aimHold >= 0; }

  /** 누르는 동안 — 줄 고리(발치 → 떨어질 자리 점선) · 떨어질 자리 고리 · 못 가는 자리는 붉은 고리 */
  private drawAim(): void {
    const g = this.previewG;
    if (!g || !this.placing) return;
    g.clear();
    if (this.flight) return;
    const w = this.host.pointerWorld();
    const hold = this.aimHold >= 0 ? this.aimHold : 0;
    const land = this.aimLanding(w.x, w.y, hold);
    if (!land) return;
    const a = this.anchorPoint();
    const chk = this.placeCheck(land.tx, land.ty);
    const col = cv(chk.ok ? (land.over01 > 0.05 ? 0x8a8478 : 0xc8963c) : 0xff5a4a);
    // 줄 점선(4px마다 1px)
    const len = Math.hypot(land.x - a.x, land.y - a.y), n = Math.floor(len / 4);
    g.fillStyle(0xffffff, 0.75);
    for (let i = 1; i < n; i++) g.fillRect(Math.round(a.x + (land.x - a.x) * (i / n)), Math.round(a.y + (land.y - a.y) * (i / n)), 1, 1);
    // 떨어질 자리 고리(1px 점 원) — 헛힘이면 떨린다
    const jit = land.over01 * 3 * Math.sin(this.host.scene.time.now / 25);
    const cx = Math.round(land.x + jit), cy = Math.round(land.y);
    const R = 7;
    for (let k = 0; k < 28; k++) {
      const ang = (k / 28) * Math.PI * 2;
      const x = Math.round(cx + Math.cos(ang) * R), y = Math.round(cy + Math.sin(ang) * R * 0.75);
      g.fillStyle(0xffffff, 1).fillRect(x, y - 1, 1, 1);
      g.fillStyle(col, 1).fillRect(x, y, 1, 1);
    }
    if (!chk.ok) { g.fillStyle(col, 1); for (let i = -3; i <= 3; i++) { g.fillRect(cx + i, cy + i, 1, 1); g.fillRect(cx + i, cy - i, 1, 1); } }
  }

  /** 놓을 수 있는지(면허 · 수심 · 개수) 보고 통발 1 · 미끼 1 · 추 1을 가방에서 뺀다. 안 되면 까닭을 띄우고 뺀 것을 돌려놓는다 */
  private takeGear(spec: TrapSpec, trapItem: InvItem, baitItem: InvItem | null, sinker: TrapSinkerId | null, tx: number, ty: number, depthM: number): boolean {
    const no = (m: string): boolean => { this.host.floatingHint(m); return false; };
    const tide = calculateTideInfo(), now = new Date();
    const v = validateTrapDeployment(spec.id, {
      spotType: this.spotTypeAt(tx, ty), depthM, tide, month: now.getMonth() + 1, day: now.getDate(), regionId: this.host.regionId, currentStrength: tide.currentStrength,
    }, GameState.deployedTraps.filter((t) => !t.isLostOrDamaged).length, GameState.hasLicense('commercial_trap'), GameState.hasLicense('trap_advanced'));
    if (!v.valid) return no(v.reason ?? '설치 불가');
    if (!InventoryStore.removeQty(trapItem.id, 1)) return no('통발이 없습니다');
    if (baitItem && !InventoryStore.removeQty(baitItem.id, 1)) { InventoryStore.recoverPlaceable(trapItem.id); return no('미끼가 없습니다'); }
    if (sinker && !InventoryStore.removeQty(trapSinkerOf(sinker).itemId, 1)) {
      InventoryStore.recoverPlaceable(trapItem.id); if (baitItem) InventoryStore.giveBack(baitItem, 1);
      return no('추가 없습니다');
    }
    return true;
  }

  /** 305차 — 남의 집 홈타운 마당에는 놓지 않는다(내 세이브에 들면 내 마당으로 간다) */
  private blockedYard(): boolean {
    if (!isHometownRegion(this.host.mapKey.split(':')[0]) || GameState.canInHometown('place')) return false;
    this.host.floatingHint(hometownBlockReasonKo('place'));
    return true;
  }

  /**
   * 410(5) 산 것을 맡긴 통발 — 던지지 않는다. 두 입구를 끈으로 졸라매고 발치에 묶어 물속에 내린다(던지면 고기가 다치고, 입구로 새 나간다).
   * 곁에 있으면 [F]로 언제든 속을 본다.
   */
  hangTrap(trapItem: InvItem, sinker: TrapSinkerId | null, keep: LiveKeepPick[]): boolean {
    const spec = getTrapById(trapItem.trapSpecId ?? '');
    if (!spec || this.blockedYard()) return false;
    const mine = this.mine(), peers = MultiplayerClient.peerTraps(this.host.mapKey);
    const at = feetWater(this.host, (c, r) => [...mine, ...peers].some((t) => t.tileX === c && t.tileY === r));
    if (!at) { playSfx('deny'); this.host.floatingHint('물가에 바짝 서야 한다'); return false; }
    const weight = trapNeedsSinker(spec) ? sinker : null;
    if (!this.takeGear(spec, trapItem, null, weight, at.c, at.r, at.depthM)) return false;
    this.land({
      sx: at.ax, sy: at.ay, ex: at.x, ey: at.y, t: 0, dur: 0, spec, trapItem, baitItem: null, keep, sinker: weight, tx: at.c, ty: at.r,
      distM: Math.hypot(at.x - at.ax, at.y - at.ay) * this.host.metersPerPx(), ax: at.ax, ay: at.ay, depthM: at.depthM, tie: this.host.tieAt(),
    });
    return true;
  }

  /** 408 — 겨눈 쪽으로 누른 시간만큼 던진다(하네스는 바로 부른다) */
  throwToward(worldX: number, worldY: number, holdSec: number): boolean {
    if (!this.placing || this.flight) return false;
    if (this.blockedYard()) { this.cancelPlacement(); return false; }
    const land = this.aimLanding(worldX, worldY, holdSec);
    if (!land) return false;
    const chk = this.placeCheck(land.tx, land.ty);
    if (!chk.ok) { playSfx('deny'); this.host.floatingHint(chk.reason ?? '여기에는 던질 수 없다'); return false; }
    const { spec, trapItem, baitItem, sinker } = this.placing;
    const depthM = this.host.depthAtWaterTile(land.tx, land.ty);
    if (!this.takeGear(spec, trapItem, baitItem, sinker, land.tx, land.ty, depthM)) { this.cancelPlacement(); return false; }
    const a = this.anchorPoint();
    const p = this.host.player();
    this.flight = {
      sx: p.x, sy: p.y - 18, ex: land.tx * this.host.tr + this.host.tr / 2, ey: land.ty * this.host.tr + this.host.tr / 2,
      t: 0, dur: 0.45 + land.distM * 0.035, spec, trapItem, baitItem, keep: [], sinker, tx: land.tx, ty: land.ty, distM: land.distM, ax: a.x, ay: a.y, depthM,
    };
    this.previewG?.clear();
    playSfx('item_move', { gain: 0.6 });
    return true;
  }

  /** 날아가는 통발 — 포물선 · 뒤따르는 줄 · 닿으면 물보라 · 바닥 소리 */
  private stepFlight(dt: number): void {
    const f = this.flight;
    if (!f) { this.flightG?.clear(); return; }
    const g = (this.flightG ??= this.host.scene.add.graphics().setDepth(49));
    g.clear();
    f.t += dt;
    const u = Math.min(1, f.t / f.dur);
    const x = f.sx + (f.ex - f.sx) * u, y = f.sy + (f.ey - f.sy) * u - Math.sin(u * Math.PI) * Math.max(14, Math.hypot(f.ex - f.sx, f.ey - f.sy) * 0.35);
    // 줄(묶은 자리 → 통발)
    const len = Math.hypot(x - f.ax, y - f.ay), n = Math.max(2, Math.ceil(len / 2));
    g.fillStyle(0xe2d6b6, 0.9);
    for (let i = 0; i <= n; i++) g.fillRect(Math.round(f.ax + (x - f.ax) * (i / n)), Math.round(f.ay + (y - f.ay) * (i / n)), 1, 1);
    // 통발(7 × 5 그물 상자)
    const bx = Math.round(x) - 3, by = Math.round(y) - 2;
    g.fillStyle(0x1e2a22, 1).fillRect(bx, by, 7, 5);
    g.fillStyle(0x4a7a5a, 1).fillRect(bx + 1, by + 1, 5, 3);
    g.fillStyle(0x1e2a22, 1).fillRect(bx + 3, by + 1, 1, 3);
    if (f.sinker) g.fillStyle(0x1a1612, 1).fillRect(bx + 1, by + 5, 5, 3).fillStyle(TRAP_SINKER_COLOR[f.sinker], 1).fillRect(bx + 2, by + 5, 3, 2);
    g.fillStyle(0x000000, 0.25).fillRect(Math.round(f.sx + (f.ex - f.sx) * u) - 3, Math.round(f.sy + 20 + (f.ey - f.sy - 20) * u), 7, 2);
    if (u < 1) return;
    g.clear();
    this.flight = null;
    this.land(f);
  }

  /** 닿았다 — 통발을 세계에 놓는다 */
  private land(f: TrapFlight): void {
    const bottom = trapBottomAt(f.tx, f.ty, this.host.mapKey, this.host.rockShare(), this.host.areaId(), this.host.regionId);
    splashRings(this.host.scene, f.ex, f.ey);
    playSfx('plop', { gain: 0.8 });
    // 바닥에 닿는 소리 — 바위는 덜컹(높게) · 모래 · 펄은 털썩(낮게)
    if (!f.tie) this.host.scene.time.delayedCall(260 + Math.round(f.depthM * 40), () => playSfx('trap_place', { gain: 0.7, pitch: bottom === 'reef' ? 1.35 : bottom === 'mud' ? 0.75 : 0.9 }));
    const now = new Date();
    const trap: DeployedTrap = {
      instanceId: `trap_${now.getTime().toString(36)}_${Math.random().toString(36).slice(2, 6)}`,
      trapSpecId: f.spec.id,
      spotId: this.host.mapKey,
      mapId: this.host.mapKey,
      tileX: f.tx, tileY: f.ty,
      deployedAt: now,
      nextCheckAt: new Date(now.getTime() + f.spec.baitDurationHours * 3_600_000),
      baitItemId: f.baitItem?.id ?? '',
      baitRemainingRatio: f.baitItem ? 1 : 0,
      catchInside: [],
      isLostOrDamaged: false,
      depthM: f.depthM, lossRolled: false, durability: f.spec.durability,
      anchorX: f.ax, anchorY: f.ay, distM: f.distM, bottom, ropeWear01: 0, sinker: f.sinker, waveM: this.waveAt(f.ex, f.ey), ...(f.tie ? { tie: f.tie } : {}),
    };
    GameState.deployTrap(trap);
    // 410 — 미끼 없는 통발은 살림망이다: 맡긴 것(없으면 빈 채)을 살림 저장소가 든다
    if (!f.baitItem) LiveWellStore.loadTrap(trap.instanceId, this.host.regionId, f.keep, f.tie && { tie: f.tie, regionId: this.host.regionId, dataRegion: this.host.dataRegion, depthM: f.depthM });
    GameState.markDirty();
    // 145차 — 세션에 알린다. 닿지 못해도(싱글·서버 없음) 내 통발은 그대로다(다음 접속 때 대조가 맞춘다).
    // 234차 — 서버가 **거절**하면(같은 칸에 남의 통발이 먼저 · 상한) 설치를 되돌리고 통발 · 미끼를 돌려준다.
    void MultiplayerClient.placeTrap({
      instanceId: trap.instanceId, mapKey: this.host.mapKey,
      tileX: f.tx, tileY: f.ty, trapSpecId: f.spec.id, deployedAtMs: now.getTime(),
    }).then((r) => {
      if (r.ok || !GameState.deployedTraps.some((x) => x.instanceId === trap.instanceId)) return;
      GameState.removeTrap(trap.instanceId);
      const w = LiveWellStore.traps.get(trap.instanceId);
      if (w) { for (const q of LiveWellStore.livingIn(w)) stowCatch(q.fish); LiveWellStore.traps.delete(trap.instanceId); }
      InventoryStore.giveBack(f.trapItem, 1);
      if (f.baitItem) InventoryStore.giveBack(f.baitItem, 1);
      this.returnSinker(f.sinker);
      GameState.markDirty();
      this.renderAll();
      const why = r.reasonKo ?? '그 자리에는 놓을 수 없습니다.';
      this.host.floatingHint(why);
      this.host.pushLog(`[통발] ${why} — 통발과 미끼를 돌려받았습니다`);
    });
    const bottomKo = bottom === 'reef' ? '바위' : bottom === 'mud' ? '펄' : '모래';
    if (f.tie) this.host.pushLog(`[통발] ${f.spec.nameKo}에 ${f.keep.length}마리를 맡겨 발치에 매달았다 — 수심 ${f.depthM.toFixed(1)}m`);
    else this.host.pushLog(`[통발] ${f.spec.nameKo}을(를) ${f.distM.toFixed(1)}m 던졌다 — 수심 ${f.depthM.toFixed(1)}m ${bottomKo} 바닥 · ${f.baitItem ? `미끼 ${f.baitItem.name}` : '미끼 없이'} · 걷기 좋은 때 ${getNextOptimalHarvestTime(trap).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit' })}`);
    this.renderAll();
    // 같은 통발 · 미끼가 남아 있으면 계속 던질 수 있다
    const remain = InventoryStore.find(f.trapItem.id);
    const bait = f.baitItem && InventoryStore.find(f.baitItem.id);
    if (!remain || remain.qty <= 0 || !bait || bait.qty <= 0 || (f.sinker && !InventoryStore.find(trapSinkerOf(f.sinker).itemId))) this.cancelPlacement();
  }

  /** dev · 하네스 — 그 자리로 끝까지 눌러 던진다(옛 클릭 놓기와 같은 이름) */
  confirmAt(worldX: number, worldY: number): void {
    this.throwToward(worldX, worldY, 1.1);
  }

  /** 설치 스팟 타입 — 포획 판정(생물 서식지)용 */
  private spotTypeAt(tx: number, ty: number): SpotType {
    const near = (fn: (c: number, r: number) => boolean): boolean =>
      [[0, -1], [0, 1], [1, 0], [-1, 0]].some(([dc, dr]) => fn(tx + dc!, ty + dr!));
    if (near((c, r) => (this.host.breakwaterClassAt?.(c, r) ?? 0) > 0 || this.host.terrainAt(c, r) === 'pier')) return 'breakwater';
    if (near((c, r) => this.host.terrainAt(c, r) === 'sand')) return 'beach';
    return 'rocky_shore';
  }

  cancelPlacement(): void {
    this.placing = null;
    this.aimHold = -1;
    this.previewG?.clear();
  }

  // ═══════════════════════════════════════════════════
  // 근접 · 수거
  // ═══════════════════════════════════════════════════

  update(deltaMs: number): void {
    const dt = deltaMs / 1000;
    this.labelAcc += deltaMs;
    if (this.labelAcc > 20_000) { this.labelAcc = 0; this.refreshLabels(); }
    this.peerSyncAt += deltaMs;
    if (this.peerSyncAt > 1_000) { this.peerSyncAt = 0; this.renderPeerTraps(); }
    // 408 — 누르는 동안 힘이 찬다 · 겨눔 · 날아가는 통발
    if (this.aimHold >= 0) this.aimHold += dt;
    if (this.placing) this.drawAim();
    this.stepFlight(dt);
    this.haulF?.update(deltaMs);
    // 부표 — 실측 파고만큼 위아래(1px 단위)
    this.bobT += dt;
    const amp = Math.max(1, Math.min(3, Math.round(this.host.waveM() * 1.5)));
    for (const [id, b] of this.buoys) {
      const ph = (id.charCodeAt(id.length - 1) % 7) * 0.9;
      if (!b.img || !b.chip) continue;
      b.img.y = Math.round(Math.sin(this.bobT * 2.2 + ph) * amp);
      b.chip.y = -17 + b.img.y;
    }
    const p = this.host.player();
    const tr = this.host.tr;
    let best: DeployedTrap | null = null;
    let bestD = tr * 2.6, hung: string | null = null, hungD = tr * 6;   // 410(5) 매단 통발 — 낚시하는 자리에서 몇 걸음
    for (const t of this.mine()) {
      // 부표 · 묶은 자리 어느 쪽에서든 걷는다
      const a = this.anchorOf(t);
      const d = Math.min(Math.hypot(t.tileX * tr + tr / 2 - p.x, t.tileY * tr + tr / 2 - p.y), Math.hypot(a.x - p.x, a.y - p.y));
      if (d < bestD) { bestD = d; best = t; }
      if (!t.tie) continue;
      if (d < hungD) { hungD = d; hung = t.instanceId; }
      const b = this.buoys.get(t.instanceId), dy = this.host.deckDy(a.x, a.y);
      if (b && b.dy !== dy) { b.dy = dy; b.rope.clear(); drawTie(b.rope, t.tie, a.x, a.y + dy, t.tileX * tr + tr / 2, t.tileY * tr + tr / 2); }
    }
    LiveWellStore.nearTrap = hung;
    this.nearTrap = best;
    if (best && !this.host.blocked() && !this.placing && !this.haulF) {
      const spec = getTrapById(best.trapSpecId);
      // 186차 — 머리 위 문구는 씬의 [F] 안내 하나로 합친다 · 408 — 담근 몫은 부표 위 시계 칩이 보인다
      this.nearHint = best.tie ? '[F] 매단 통발 보기' : best.isLostOrDamaged ? `[F] ${spec?.nameKo ?? '통발'} 정리` : `[F] ${spec?.nameKo ?? '통발'} 걷기`;
    } else {
      this.nearHint = null;
    }
  }

  /** 씬 keydown-F — 소비했으면 true (122차) */
  /** 178차 — 상호작용 겹침 판정용 프로브 */
  get hasNearTrap(): boolean { return this.nearTrap !== null; }
  /** 186차 — 가까운 통발의 안내 문장 (씬의 머리 위 [F] 안내가 쓴다) */
  get nearHintKo(): string | null { return this.nearHint; }
  private nearHint: string | null = null;

  onInteractKey(): boolean {
    const t = this.nearTrap;
    if (!t) return false;
    if (t.tie) { this.host.openHungTrap(t.instanceId); return true; }
    const spec = getTrapById(t.trapSpecId);
    if (t.isLostOrDamaged) {
      this.host.confirm(`${spec?.nameKo ?? '통발'}이(가) 분실/파손되었습니다.\n부표를 정리하시겠습니까? (통발은 되돌아오지 않습니다)`, () => {
        this.dropTrap(t.instanceId); GameState.markDirty(); this.renderAll();
        this.host.pushLog('[통발] 분실된 통발을 정리했습니다');
      });
      return true;
    }
    this.beginHaul(t);
    return true;
  }

  /** 408 — 줄을 잡는다: 분실 롤(한 번) → 든 것 굴림 → 당기기 창 */
  private beginHaul(t: DeployedTrap): void {
    const spec = getTrapById(t.trapSpecId);
    if (!spec) return;
    const tide = calculateTideInfo();
    const soak = this.soakOf(t);
    if (!t.lossRolled) {
      const drift = this.driftOf(spec, t.sinker === undefined ? 'stone' : t.sinker, { bottom: t.bottom ?? 'sand', depthM: t.depthM ?? 5, waveM: Math.max(t.waveM ?? 0, this.waveAt(t.tileX * this.host.tr, t.tileY * this.host.tr)), fromMs: t.deployedAt.getTime(), toMs: Date.now() });
      const lost = rollTrapLoss(t, tide.currentStrength, soak.soakH, drift, Math.random, GameState.skillMult('trap_loss'));   // 스킬 매듭법(122차)
      GameState.updateTrap(t.instanceId, { lossRolled: true, isLostOrDamaged: lost });
      if (lost) {
        this.dropTrap(t.instanceId); GameState.markDirty(); this.renderAll();
        shakeScreen(this.host.scene, 180, 0.005);
        // 가벼워서 쓸려 갔으면 그렇게 말한다 — 다음에는 추를 달 까닭
        this.host.floatingHint(drift > 0.2 ? (t.sinker ? '추째로 물살에 쓸려 갔다…' : '가벼워서 물살에 쓸려 갔다…') : '줄만 딸려 왔다…');
        this.host.pushLog(`[통발] ${spec.nameKo} 분실 — 조류 ${Math.round(tide.currentStrength * 100)}% · 침지 ${soak.soakH.toFixed(1)}h`);
        return;
      }
    }
    // 205차 — 담가 둔 동안 물살이 고르게 흘렀을수록 미끼 냄새가 멀리 퍼져 많이 든다(0.85~1.15 · 동해는 물살이 약하다) — 408부터 시도 수로
    const tideMult = trapTideMult(averageTideFlow01(t.deployedAt.getTime(), Date.now()), tideRegionK(this.host.regionId));
    const ctx: TrapDeploymentContext = {
      spotType: this.spotTypeAt(t.tileX, t.tileY), depthM: t.depthM ?? 5, tide,
      month: new Date().getMonth() + 1, day: new Date().getDate(), regionId: this.host.regionId, currentStrength: tide.currentStrength,
      baitDurationMult: GameState.skillMult('trap_bait_duration'),   // 222차 「미끼 절약」
      extraAttempts: GameState.skillBonus('trap_attempts') + Math.round((tideMult - 1) * 10),   // 222차 「통발 운」
    };
    const caught = LiveWellStore.traps.has(t.instanceId) ? this.settleKeep(t, ctx) : soak.canHarvest ? rollTrapIndividuals(t, ctx, soak.soakH, Math.random, t.bottom) : [];
    const a = this.anchorOf(t), tr = this.host.tr;
    const distM = t.distM ?? Math.hypot(t.tileX * tr + tr / 2 - a.x, t.tileY * tr + tr / 2 - a.y) * this.host.metersPerPx();
    const haul: TrapHaulInit = {
      distM, depthM: t.depthM ?? 5, massKg: this.massOf(spec, t.sinker),
      catchKg: caught.reduce((s2, i) => s2 + i.weightG, 0) / 1000,
      bottom: t.bottom ?? 'sand',
      lively: caught.reduce((m, i) => Math.max(m, i.lively), 0),
      strength: this.host.strength(), wear01: t.ropeWear01 ?? 0,
    };
    playSfx('trap_haul', { gain: 0.5 });
    // 408(2) — 그 자리에서 숙여 손 번갈아 걷는다(탑다운). 부표 · 묶은 줄은 걷는 동안 감춘다(손에서 통발까지 줄을 다시 그린다)
    const b = this.buoys.get(t.instanceId);
    b?.c.setVisible(false); b?.rope.setVisible(false);
    const core = new TrapHaul(haul);
    this.haulF = new TrapHaulField({
      scene: this.host.scene, tr, player: this.host.player, floatingHint: this.host.floatingHint,
      setPose: (p) => this.host.setHaulPose(p),
    }, {
      haul: core, spec, start: { x: t.tileX * tr + tr / 2, y: t.tileY * tr + tr / 2 }, catchKg: haul.catchKg, massKg: haul.massKg, sinker: t.sinker ?? null,
      onEnd: (outcome) => {
        if (outcome === 'quit') {
          this.haulF = null;
          b?.c.setVisible(true); b?.rope.setVisible(true);
          this.finishHaul(t, spec, soak.soakH, tide.currentStrength, { outcome, kept: [], released: [], wear01: core.chafe01, rebait: null });
          return;
        }
        if (outcome === 'snapped') {
          this.haulF = null;
          this.finishHaul(t, spec, soak.soakH, tide.currentStrength, { outcome, kept: [], released: [], wear01: 1, rebait: null });
          return;
        }
        // 발치에 올렸다 — 작은 창에서 돌려 보며 고른다. 창이 닫히면 발치 통발을 치운다
        const landed = this.haulF;
        this.host.openPeek({ spec, catch: caught, regionId: this.host.regionId, sinker: t.sinker ?? null }, (r) => {
          landed?.destroy();
          if (this.haulF === landed) this.haulF = null;
          this.finishHaul(t, spec, soak.soakH, tide.currentStrength, { outcome: 'done', ...r, wear01: core.chafe01 });
        });
      },
    });
    this.maybeHaulTour();
  }

  /** 408(2) 첫 걷기 — 머리 옆 마우스 그림을 가리킨다(세상 안 말풍선 — 입력을 막지 않는다) */
  private maybeHaulTour(): void {
    const id = 'trap_haul_4082';
    if (!guideTipsEnabled() || tourSeen(id)) return;
    const sc = this.host.scene;
    const rect = (): Phaser.Geom.Rectangle | null => {
      const pt = this.haulF?.hintPoint;
      if (!pt) return null;
      const cam = sc.cameras.main, z = cam.zoom;
      return new Phaser.Geom.Rectangle((pt.x - cam.worldView.x - 8) * z, (pt.y - cam.worldView.y - 10) * z, 16 * z, 18 * z);
    };
    GuideTour.request(sc, () => ({
      id, alive: () => !!this.haulF?.active,
      steps: [{ text: '왼쪽 오른쪽 번갈아', target: rect, passive: true, wait: () => (this.haulF?.strokeCount ?? 0) >= 4 }],
    }), { preempt: true });
  }

  /** 408(2) — 걷는 중(이동 · 던지기를 막는다) */
  get hauling(): boolean { return !!this.haulF?.active; }
  /** 손 하나로 당긴다(왼쪽 · 오른쪽 버튼 · ← → · A D) */
  haulInput(side: 'L' | 'R'): void { this.haulF?.input(side); }
  /** 걸렸을 때 마우스를 좌우로 흔든 양 */
  haulShake(dxPx: number): void { this.haulF?.shake(dxPx); }
  /** 당기다 놓는다(ESC) */
  quitHaul(): void { this.haulF?.quit(); }
  /** 가이드가 가리킬 자리(필드 px) */
  get haulHintPoint(): { x: number; y: number } | null { return this.haulF?.active ? this.haulF.hintPoint : null; }

  /** 통발을 세계에서 지운다 — 로컬 + 세션 (145차) */
  private dropTrap(instanceId: string): void {
    GameState.removeTrap(instanceId);
    LiveWellStore.traps.delete(instanceId);
    void MultiplayerClient.removeTrap(instanceId);
  }

  /** 남이 놓은 통발 부표 — 이름만 띄우고 상호작용은 없다 (145차) */
  private renderPeerTraps(): void {
    // 154차 — 화구도 같은 채널을 탄다(kind 'stove'). 통발 부표로 그리지 않는다.
    const list = MultiplayerClient.peerTraps(this.host.mapKey).filter((t) => (t.kind ?? 'trap') === 'trap');
    const tr = this.host.tr;
    const alive = new Set<string>();
    for (const t of list) {
      alive.add(t.instanceId);
      if (this.peerBuoys.has(t.instanceId)) continue;
      const c = this.host.scene.add.container(t.tileX * tr + tr / 2, t.tileY * tr + tr / 2).setDepth(6.7);
      const img = this.host.scene.add.image(0, 0, 'trap_buoy_px').setOrigin(0.5, 1).setAlpha(0.75).setTint(0x9fd8ff);
      const label = this.host.scene.add.text(0, -14, t.ownerName, worldLabelStyle(10)).setOrigin(0.5, 1);
      c.add([img, label]);
      this.host.scene.tweens.add({ targets: img, y: { from: -1, to: 1 }, duration: 900, yoyo: true, repeat: -1, ease: 'Sine.easeInOut' });
      this.peerBuoys.set(t.instanceId, { c });
    }
    for (const [id, b] of this.peerBuoys) if (!alive.has(id)) { b.c.destroy(); this.peerBuoys.delete(id); }
  }

  private returnTrapItem(spec: TrapSpec | undefined, t: DeployedTrap): InvItem | null {
    if (!spec) return null;
    if ((t.durability ?? spec.durability) <= 0) { this.host.pushLog(`[통발] ${spec.nameKo} 파손 — 회수 불가`); return null; }
    const id = `inv_trap_${spec.id}`;
    if (InventoryStore.recoverPlaceable(id)) return InventoryStore.find(id) ?? null;
    {
      // 296차 — 가방이 가득하면 사라지던 것(하모니 F-0009)을 집 우편함으로 보낸다
      const where = addItemOrMail({
        id, name: spec.nameKo, icon: '', iconTexture: `art_${spec.id}`, category: 'etc', subCategory: '통발',
        basePrice: Math.round(spec.priceWon * 0.8), equippable: false, trapSpecId: spec.id,
      }, 1, { from: '통발', title: `걷은 ${spec.nameKo}을(를) 집으로 보냈다`, body: '가방이 가득해 걷은 통발을 집 우편함으로 보냈다. 집 앞 우편함에서 받아 간다.' });
      if (where === 'mail') { this.host.pushLog(`[통발] 가방이 가득해 ${spec.nameKo}을(를) 집 우편함으로 보냈다`); return null; }
      return InventoryStore.find(id) ?? null;
    }
  }

  /** 408 — 당기기 창이 끝났다: 그만둠 · 끊어짐 · 골라 담기(+ 다시 던지기 · 거두기) */
  private finishHaul(t: DeployedTrap, spec: TrapSpec, soakH: number, currentStrength: number, r: TrapHaulResult): void {
    if (r.outcome === 'quit') {
      // 당기다 놓았다 — 통발은 물에 그대로 · 줄은 쓸린 만큼 닳는다
      GameState.updateTrap(t.instanceId, { ropeWear01: r.wear01 });
      GameState.markDirty();
      return;
    }
    LedgerStore.life('trap');   // 211차 — 하루 기록(걷은 횟수 · 잃어도 한 번 걷은 것)
    if (r.outcome === 'snapped') {
      this.dropTrap(t.instanceId); GameState.markDirty(); this.renderAll();
      shakeScreen(this.host.scene, 200, 0.006);
      this.host.pushLog(`[통발] 줄이 쓸려 끊어졌다 — ${spec.nameKo}을(를) 잃었다`);
      return;
    }
    // 담은 것 → 쿨러(활어) 우선, 가득이면 가방
    const month = new Date().getMonth() + 1;
    const mistakes = trapSortMistakes(r.kept);
    const viol = trapSeasonViolations(r.kept.map((k) => ({ creatureId: k.creatureId, isFishSpecies: k.isFishSpecies })), month);
    let confiscated = new Set<TrapIndividual>();
    if (mistakes > 0 || viol.length) {
      // 바다 평판이 나쁘면(전에 걸린 적이 있으면) 더 자주 걸린다
      const enf = rollEnforcement(GameState.player.inventory.coins, Math.random, GameState.repeatOffenderMult());
      const bad = r.kept.filter((k) => k.undersized || k.berried || k.closed || viol.includes(k.creatureId));
      const names = [...new Set(bad.map((k) => k.nameKo))].join(', ');
      if (enf.caught) {
        confiscated = new Set(bad);
        this.host.scene.cameras.main.flash(260, 200, 40, 40);
        // 벌금을 다 낼 수 있을 때만 깎인다. 모자라면 파산(채집 단속과 같은 길)
        if (enf.fineWon > 0 && !GameState.addCoins(-enf.fineWon, false, 'fine')) {
          this.host.pushLog(`[단속] 통발 ${names} 적발 — 압수 · 벌금 ${enf.fineWon.toLocaleString()}원. 낼 돈이 없다`);
          if (this.host.bankrupt) { this.host.bankrupt(enf.fineWon); return; }
        }
        const repLine = GameState.applyEnforcementRep();
        this.host.floatingHint(`단속 적발! ${names} 압수 · 벌금 ${enf.fineWon.toLocaleString()}원`);
        this.host.pushLog(`[단속] 돌려보내야 할 ${names}을(를) 담았다 — 압수 · 벌금 ${enf.fineWon.toLocaleString()}원${viol.length ? ` (산란기 ${GANGWON_FORAGE_ORDINANCE.sandfishSpawnMonths.join('·')}월 도루묵)` : ''}`);
        this.host.pushLog(repLine);
      } else {
        this.host.pushLog(`[주의] 돌려보내야 할 ${names}을(를) 담았다 — 적발되면 압수 · 벌금`);
      }
    }
    const stored: string[] = [];
    let coolerCount = 0;
    for (const it of r.kept) {
      if (confiscated.has(it)) continue;
      const placed = this.storeCatch(it, t.instanceId);
      if (placed === 'cooler' || placed === 'well') coolerCount++;
      stored.push(`${it.nameKo} ${it.sizeCm}cm${placed === 'none' ? '(공간 없음·방류)' : ''}`);
      if (placed !== 'none') DiscoveryStore.record(it.isFishSpecies ? 'fish' : 'creature', it.creatureId, 'trap');
    }
    const dead = this.storeDead(t.instanceId);
    if (dead.length) { this.host.floatingHint(`맡긴 ${particle(dead[0]!, '이', '가')}${dead.length > 1 ? ` 등 ${dead.length}마리가` : ''} 죽어 있었다`); this.host.pushLog(`[통발] 맡긴 것 가운데 ${dead.join(', ')} — 죽어 있었다`); }
    for (const it of r.released) DiscoveryStore.record(it.isFishSpecies ? 'fish' : 'creature', it.creatureId, 'trap');
    // 내구도 — 담근 시간 · 물살(옛 `harvestTrap`과 같은 식)
    const dur = Math.max(0, (t.durability ?? spec.durability) - Math.round((soakH / 24) * 5 + currentStrength * 10));
    this.dropTrap(t.instanceId);
    StoryStore.event({ kind: 'trap' });   // 134차 — 통발 수거 목표
    GameState.addProficiency('trap');     // 140차 — 매듭법 숙련
    GameState.markDirty();
    this.renderAll();
    playSfx('forage_get', { gain: 0.7 });
    this.host.pushLog(`[통발] ${spec.nameKo} 걷음 — 침지 ${soakH.toFixed(1)}h · ${stored.length ? stored.join(', ') : '담은 것 없음'}${r.released.length ? ` · 돌려보냄 ${r.released.length}` : ''} · 내구도 ${dur}/${spec.maxDurability}`);
    if (stored.length) this.host.floatingHint(`${stored.length}마리 담음${coolerCount ? ` (통에 ${coolerCount})` : ''}`);
    // 거두기 · 다시 던지기 — 통발을 가방으로 돌리고, 미끼를 골랐으면 그 자리에서 곧장 다시 겨눈다
    const trapItem = this.returnTrapItem(spec, { ...t, durability: dur });
    const sinker = this.returnSinker(t.sinker);
    if (r.rebait && trapItem && InventoryStore.find(r.rebait.id)) this.startAim(trapItem, r.rebait, sinker);
  }

  /** 410(5) 매단 통발을 거둔다 — 안이 비어야 한다(살림 창 「거두기」) */
  takeDown(instanceId: string): void {
    const t = this.mine().find((x) => x.instanceId === instanceId), w = LiveWellStore.traps.get(instanceId), spec = t && getTrapById(t.trapSpecId);
    if (!t || !spec || w?.state.bodies.some((b) => !b.eaten)) return;
    const dur = Math.max(0, (t.durability ?? spec.durability) - Math.round(this.soakOf(t).soakH / 24 * 5));
    this.dropTrap(instanceId);
    playSfx('forage_get', { gain: 0.6 });
    this.returnTrapItem(spec, { ...t, durability: dur }); this.returnSinker(t.sinker);
    GameState.markDirty(); this.renderAll();
    this.host.pushLog(`[통발] 매달아 둔 ${spec.nameKo}을(를) 거뒀다`);
  }

  /** 묶었던 추를 푼다 — 가방이 가득하면 돌은 물가에 두고, 산 추는 집 우편함으로. 가방에 들었으면 그 추(다시 던질 때 그대로 묶는다) */
  private returnSinker(id: TrapSinkerId | null | undefined): TrapSinkerId | null {
    if (!id) return null;
    const tpl = trapSinkerTemplate(id);
    if (id === 'stone') return InventoryStore.addItem(tpl, 1, { silent: true }) ? id : null;
    return addItemOrMail(tpl, 1, { from: '통발', title: `걷은 ${tpl.name}을(를) 집으로 보냈다`, body: '가방이 가득해 통발에 묶었던 추를 집 우편함으로 보냈다. 집 앞 우편함에서 받아 간다.' }) === 'bag' ? id : null;
  }

  /** 통발에 든 한 마리 → 어창 · 살림통 꼴(잰 크기 · 무게 · 암수 그대로) */
  private catchOf(it: TrapIndividual): CoolerFishInput {
    const fish = it.isFishSpecies ? getFishById(it.creatureId) : undefined, creature = it.isFishSpecies ? undefined : getCreatureById(it.creatureId);
    const lengthCm = Math.round(it.sizeCm * 10) / 10, sex = it.sex ?? 'F';
    // 378 — 갯것은 어종 id로(통발 돌문어 → 돌문어) · 채집물 표식
    return {
      speciesId: fish ? it.creatureId : forageItemSpeciesId(it.creatureId), nameKo: it.nameKo, lengthCm, weightG: it.weightG, sex, catchMethod: 'trap', originRegion: GameState.originRegionId,
      iconTexture: fish ? resolveFishTexture(fish.id, lengthCm, sex) : creature ? forageTexKey(creature) : undefined, ...(fish ? {} : { forage: true }),
    };
  }

  // ── 410 미끼 없는 통발(살림망 · 숨을 곳) ──
  /** 지금 걷는 통발에서 맡겼던 것 — 창의 한 마리 → 살림 저장소의 누구 */
  private keptUid = new Map<TrapIndividual, string>();
  /** 담근 동안을 흘리고(제 발로 든 것까지) 창에 보일 것을 만든다. 죽은 것은 창에 넣지 않고 걷을 때 함께 담는다 */
  private settleKeep(t: DeployedTrap, ctx: TrapDeploymentContext): TrapIndividual[] {
    const w = LiveWellStore.traps.get(t.instanceId)!, now = Date.now(), from = w.seenMs ?? t.deployedAt.getTime(), hours = (now - from) / 3_600_000;
    const visitors = rollHideoutVisitors(t, ctx, hours, Math.random, t.bottom, w.state.bodies.some((b) => b.dead));
    LiveWellStore.settleTrap(w, this.host.regionId, visitors.map(({ ind, atHour }) => ({ fish: this.catchOf(ind), at01: atHour / Math.max(1e-6, hours) })));
    this.keptUid.clear();
    return LiveWellStore.livingIn(w).map(({ uid, body, fish }) => {
      const id = creatureIdOf(fish.speciesId), isFish = isFishId(fish.speciesId), sp = isFish ? getFishById(id) : getCreatureById(id), legal = sp ? resolveLegal(sp, this.host.regionId).minLegalSizeCm : 0;
      const kind = trapCatchKind({ creatureId: id, isFishSpecies: isFish });
      const ind: TrapIndividual = {
        creatureId: id, nameKo: fish.nameKo, ...(isFish ? { isFishSpecies: true } : {}), sizeCm: isFish ? fish.lengthCm : body.cm, weightG: fish.weightG, sex: fish.sex,
        undersized: legal > 0 && fish.lengthCm <= legal, closed: sp ? closedFor(sp, ctx.month, ctx.day, this.host.regionId) : false,
        lively: (kind === 'octopus' || kind === 'eel' ? 0.9 : kind === 'crab' ? 0.5 : kind === 'fish' ? 0.75 : 0.15) * Math.max(0.2, body.vigor / 100),
      };
      this.keptUid.set(ind, uid);
      return ind;
    });
  }

  /** 408 — 한 마리를 담는다(산 것은 물 채운 살림통 → 쿨러 → 가방). 맡겼던 것은 그동안 지친 만큼 · 쓸린 만큼 그대로 */
  private storeCatch(it: TrapIndividual, trapId: string): ReturnType<typeof stowCatch> {
    const w = LiveWellStore.traps.get(trapId), uid = this.keptUid.get(it), got = w && uid ? LiveWellStore.take(w, uid) : null;
    return got ? stowCatch(got.fish, { condition: got.condition, airMin: (100 - got.body.vigor) / 6 }) : stowCatch(this.catchOf(it));
  }
  /** 맡긴 동안 죽은 것 — 고르지 않고 그대로 담는다 */
  private storeDead(trapId: string): string[] {
    const w = LiveWellStore.traps.get(trapId); if (!w) return [];
    return w.state.bodies.filter((b) => b.dead && !b.eaten).flatMap((b) => { const got = LiveWellStore.take(w, b.uid); if (!got) return []; stowCatch(got.fish, { condition: got.condition }); return [got.fish.nameKo]; });
  }

  /** dev/검증: 침지 시간 되감기 (deployedAt을 과거로) */
  devRewind(instanceId: string, hours: number): void {
    const t = GameState.deployedTraps.find((x) => x.instanceId === instanceId);
    if (!t) return;
    t.deployedAt = new Date(Date.now() - hours * 3_600_000);
    this.refreshLabels();
  }
  mineList(): DeployedTrap[] { return this.mine(); }

  destroy(): void {
    LiveWellStore.nearTrap = null;
    for (const b of this.buoys.values()) { b.c.destroy(); b.rope.destroy(); }
    this.buoys.clear();
    this.flightG?.destroy();
    this.haulF?.destroy(); this.haulF = null;
    for (const b of this.peerBuoys.values()) b.c.destroy();
    this.peerBuoys.clear();
    this.previewG?.destroy();
  }
}
