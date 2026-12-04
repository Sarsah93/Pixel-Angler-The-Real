/**
 * @file FloraSystem.ts
 * @description 356차 — 필드의 들꽃 군락(사용자 결정 2026-12-04 — `.agents/FLORA_SPEC.md`).
 *
 * - **군락은 해마다 같은 자리**: 지형에서 자리 종류(모래언덕 · 갯바위 위 · 길가 · 들판 · 산자락) 칸을 고르고
 *   core `placeFlowerClusters`(푸아송 디스크 · 지역 씨앗)로 한 번 뽑는다. 철이 아니면 잎만 남는다.
 * - **[F] 꺾기**: 핀 포기 하나 = 한 송이(가방 「들꽃」 · 사흘에 걸쳐 시듦). 꺾은 포기는 하루 꺾인 모습 → 하루 봉오리 → 다시 핀다.
 *   동백은 나무 밑에 떨어진 꽃을 **줍는다**(사용자 결정 — 나무에서 꺾지 않는다).
 * - **실측 날씨**: 시간마다 기상청 실황 한 점을 `FloraStore`에 넣는다(기온 차이 → 개화 앞뒤 · 큰비 · 센 바람 → 덜 핌). 가상 날씨는 넣지 않는다.
 * - **나비 · 벌**: 꽃이 핀 군락 둘레, 맑은 낮에만(화면 둘레 군락만 띄운다).
 * - **처음 본 군락**: 가까이 가면 미니맵 · 전체 지도에 작은 꽃 표시로 남는다(`FloraStore.found`).
 * 그림 = `flora_<종 id>_<모습>`(356 B — 3D로 구운 포기). 없으면 여기서 작은 도트 포기를 굽는다(안전망).
 */
import Phaser from 'phaser';
import {
  TUNING, WILD_FLOWER_DATABASE, wildFlowerOf, placeFlowerClusters, flowersFor, plantLook, floraHash01, floraKstParts,
  type FloraCandidate, type FlowerCluster, type FlowerPlantLook, type FlowerSpotKind, type RegionTerrain, type WeatherKind,
} from '@tra/core';
import { FloraStore } from '../../store/FloraStore.js';
import { TitleStore } from '../../store/TitleStore.js';
import { InventoryStore } from '../../store/InventoryStore.js';
import { GameState } from '../../store/GameState.js';
import { ExternalDataStore } from '../../store/ExternalDataStore.js';
import { flowerItemTemplate } from '../../data/FlowerItems.js';
import { playSfx } from '../../audio/SfxBank.js';
import { Y_SORT } from './YSort.js';
import { PRERENDER_FLORA } from '../../data/PrerenderFloraArt.js';

/** 씬이 넘기는 접근자 */
export interface FloraHost {
  scene: Phaser.Scene;
  tr: number;
  cols: number;
  rows: number;
  regionId: string;
  /** 군락 씨앗 열쇠(데이터 지역 · 맵 id) */
  mapKey: string;
  terrainAt: (c: number, r: number) => RegionTerrain | undefined;
  player: () => { x: number; y: number };
  blocked: () => boolean;
  pushLog: (msg: string) => void;
  floatingHint: (msg: string) => void;
  /** 처음 본 군락이 생겼다(미니맵 다시 그리기) */
  onFound?: () => void;
}

/** 그 모습의 텍스처 키 */
export function floraTexKey(speciesId: string, look: FlowerPlantLook | 'tree' | 'tree_bare'): string { return `flora_${speciesId}_${look}`; }

/** 여기서 구운 대체 도트(구운 그림을 못 실었을 때) — 기준점은 아래 가운데 */
const FALLBACK_KEYS = new Set<string>();

/** 그림을 그 텍스처로 바꾸고 밑동(구운 그림의 기준점)을 포기 자리에 맞춘다 — 대체 도트는 아래 가운데 */
function setFloraTex(img: Phaser.GameObjects.Image, key: string): void {
  if (img.texture.key !== key) img.setTexture(key);
  const a = PRERENDER_FLORA[key];
  if (a && !FALLBACK_KEYS.has(key)) img.setOrigin(a.ax / a.w, a.ay / a.h);
  else img.setOrigin(0.5, 1);
}

/** 포기 하나 */
interface PlantView {
  cl: FlowerCluster;
  k: number;
  key: string;
  x: number;
  y: number;
  img: Phaser.GameObjects.Image;
  look: FlowerPlantLook;
}

/** 나비 · 벌 하나 */
interface Flyer { img: Phaser.GameObjects.Image; cx: number; cy: number; ph: number; sp: number; rx: number; ry: number; bee: boolean }

const MONTH_KO = ['1월', '2월', '3월', '4월', '5월', '6월', '7월', '8월', '9월', '10월', '11월', '12월'];

export class FloraSystem {
  private host: FloraHost;
  private clusters: FlowerCluster[] = [];
  private plants: PlantView[] = [];
  private trees = new Map<number, Phaser.GameObjects.Image>();
  private flyers = new Map<number, Flyer[]>();
  private near: PlantView | null = null;
  private lookAcc = 0;
  private wxAcc = 0;
  private foundAcc = 0;
  /** dev — 날짜를 옮긴다(꽃 철 검증 · `__FIELD.flora.devNowMs = Date.UTC(2026, 9, 15, 3)`) */
  devNowMs: number | null = null;

  constructor(host: FloraHost) {
    this.host = host;
    ensureFloraTextures(host.scene);
    ensureFlyerTextures(host.scene);
    const t0 = performance.now();
    const cands = this.computeCandidates();
    const seed = Math.floor(floraHash01(`flora|${host.mapKey}`) * 0xffffffff);
    this.clusters = placeFlowerClusters(cands, { cols: host.cols, rows: host.rows, regionId: host.regionId, seed });
    this.render();
    this.sampleWeather();
    if (import.meta.env.DEV) console.info(`[들꽃] 후보 ${cands.length}칸 · 군락 ${this.clusters.length} · 포기 ${this.plants.length} · ${Math.round(performance.now() - t0)}ms`);
  }

  private now(): number { return this.devNowMs ?? Date.now(); }

  // ═══════════════════════════════════════════════════
  // 자리 종류 — 지형 규칙
  // ═══════════════════════════════════════════════════

  /**
   * 칸마다 자리 종류(그 지역에 그 자리 꽃이 있을 때만 본다):
   *  - dune: 물과 한 칸 넘게 떨어진 모래 · 모래와 맞닿은 풀(모래언덕 뒤)
   *  - rock: 바위 · 벼랑과 맞닿은 풀 · 뭍(물과 맞닿지 않음 — 갯바위 위 틈)
   *  - roadside: 차도 · 보도와 맞닿은 풀(둘레 3×3에 건물 없음)
   *  - meadow: 5×5가 다 풀인 칸(숲 아님)
   *  - hill: 숲 가장자리(둘레 3×3에 숲 2 ~ 7칸 · 반지름 2 안에 길 없음)
   */
  private computeCandidates(): FloraCandidate[] {
    const { cols, rows, terrainAt, regionId } = this.host;
    const want = new Set<FlowerSpotKind>((['dune', 'rock', 'roadside', 'meadow', 'hill'] as FlowerSpotKind[]).filter((k) => flowersFor(regionId, k).length));
    if (!want.size) return [];
    const out: FloraCandidate[] = [];
    const at = (c: number, r: number): RegionTerrain | undefined => terrainAt(c, r);
    const n4 = [[0, -1], [0, 1], [1, 0], [-1, 0]] as const;
    for (let r = 2; r < rows - 2; r++) {
      for (let c = 2; c < cols - 2; c++) {
        const t = at(c, r);
        if (t !== 'sand' && t !== 'grass' && t !== 'land' && t !== 'wood' && t !== 'rock') continue;
        let water = false, building = false, sand4 = false, rock3 = false, road4 = false, wood3 = 0;
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const tt = at(c + dx, r + dy);
          if (tt === 'water' || tt === 'tidal') water = true;
          else if (tt === 'building') building = true;
          else if (tt === 'rock' || tt === 'cliff') rock3 = true;
          else if (tt === 'wood') wood3++;
        }
        for (const [dx, dy] of n4) {
          const tt = at(c + dx, r + dy);
          if (tt === 'sand') sand4 = true;
          if (tt === 'road' || tt === 'sidewalk') road4 = true;
        }
        let kind: FlowerSpotKind | null = null;
        if (want.has('dune') && !water && (t === 'sand' || (sand4 && t === 'grass'))) kind = 'dune';
        else if (want.has('rock') && !water && rock3 && (t === 'grass' || t === 'land' || t === 'rock')) kind = 'rock';
        else if (want.has('roadside') && t === 'grass' && road4 && !building) kind = 'roadside';
        else if (want.has('hill') && (t === 'grass' || t === 'wood') && wood3 >= 2 && wood3 <= 7 && this.noRoadWithin(c, r, 2)) kind = 'hill';
        else if (want.has('meadow') && t === 'grass' && this.allGrass(c, r)) kind = 'meadow';
        if (kind) out.push({ c, r, kind });
      }
    }
    return out;
  }

  private noRoadWithin(c: number, r: number, rad: number): boolean {
    for (let dy = -rad; dy <= rad; dy++) for (let dx = -rad; dx <= rad; dx++) {
      const tt = this.host.terrainAt(c + dx, r + dy);
      if (tt === 'road' || tt === 'sidewalk' || tt === 'building' || tt === 'paved') return false;
    }
    return true;
  }

  private allGrass(c: number, r: number): boolean {
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) if (this.host.terrainAt(c + dx, r + dy) !== 'grass') return false;
    return true;
  }

  // ═══════════════════════════════════════════════════
  // 그리기
  // ═══════════════════════════════════════════════════

  private render(): void {
    const { scene, tr } = this.host;
    for (const cl of this.clusters) {
      const sp = wildFlowerOf(cl.speciesId)!;
      const fallen = sp.pickMode === 'fallen';
      cl.plants.forEach((p, k) => {
        if (fallen && k === 0) {
          // 동백 — 군락 가운데 = 나무 한 그루(꽃은 그 밑에 떨어진다)
          const x = p.x * tr, y = p.y * tr;
          const img = scene.add.image(x, y, floraTexKey(sp.id, 'tree')).setDepth(20 + y * Y_SORT.k);
          setFloraTex(img, floraTexKey(sp.id, 'tree'));
          if (floraHash01(`${cl.idx}|flip`) < 0.5) img.setFlipX(true);
          this.trees.set(cl.idx, img);
          return;
        }
        // 동백 — 떨어진 꽃은 나무 갓 밑(군락 가운데 쪽으로 당긴다 — 포기 자리는 같은 종류 칸 안이라 걷는 땅이다)
        const pull = fallen ? 0.45 : 1;
        const x = (cl.cx + (p.x - cl.cx) * pull) * tr, y = (cl.cy + (p.y - cl.cy) * pull) * tr + (fallen ? tr * 0.15 : 0);
        const img = scene.add.image(x, y, floraTexKey(sp.id, 'leaf')).setDepth(20 + y * Y_SORT.k);
        setFloraTex(img, floraTexKey(sp.id, 'leaf'));
        if (floraHash01(`${cl.idx}|${k}|flip`) < 0.5) img.setFlipX(true);
        this.plants.push({ cl, k, key: FloraStore.plantKey(this.host.regionId, cl.idx, k), x, y, img, look: 'leaf' });
      });
    }
    this.refreshLooks();
  }

  /** 포기마다 지금 모습으로 그림을 바꾼다(0.5초마다 · 꺾은 뒤 바로) */
  private refreshLooks(): void {
    const now = this.now();
    const shift = FloraStore.shiftDays(this.host.regionId);
    const stormy = FloraStore.stormy(this.host.regionId, now);
    for (const p of this.plants) {
      const sp = wildFlowerOf(p.cl.speciesId)!;
      const look = plantLook({ sp, nowMs: now, shiftDays: shift, plantKey: p.key, pickedAtMs: FloraStore.pickedAt(p.key), stormy });
      if (look === p.look) continue;
      p.look = look;
      if (sp.pickMode === 'fallen') {
        // 떨어진 꽃은 핀 철에만 땅에 있다(줍거나 철이 아니면 비어 있다)
        p.img.setVisible(look === 'bloom');
        setFloraTex(p.img, floraTexKey(sp.id, 'bloom'));
      } else {
        setFloraTex(p.img, floraTexKey(sp.id, look));
      }
    }
    // 동백 나무 — 철이면 꽃 단 나무 · 아니면 잎만
    for (const [idx, img] of this.trees) {
      const cl = this.clusters.find((c) => c.idx === idx)!;
      const sp = wildFlowerOf(cl.speciesId)!;
      const look = plantLook({ sp, nowMs: now, shiftDays: shift, plantKey: `${this.host.regionId}|${idx}|tree` });
      const key = floraTexKey(sp.id, look === 'leaf' ? 'tree_bare' : 'tree');
      if (img.texture.key !== key) setFloraTex(img, key);
    }
  }

  // ═══════════════════════════════════════════════════
  // 갱신
  // ═══════════════════════════════════════════════════

  update(deltaMs: number): void {
    this.lookAcc += deltaMs;
    this.wxAcc += deltaMs;
    this.foundAcc += deltaMs;
    if (this.lookAcc >= 500) { this.lookAcc = 0; this.refreshLooks(); }
    if (this.wxAcc >= 60_000) { this.wxAcc = 0; this.sampleWeather(); }
    const p = this.host.player();
    // 가장 가까운 핀 포기(손 닿는 곳)
    const reach = TUNING.flora.reachPx;
    let best: PlantView | null = null, bd = reach;
    if (!this.host.blocked()) {
      for (const pl of this.plants) {
        if (pl.look !== 'bloom') continue;
        const d = Math.hypot(pl.x - p.x, pl.y - p.y);
        if (d < bd) { bd = d; best = pl; }
      }
    }
    this.near = best;
    if (this.foundAcc >= 400) { this.foundAcc = 0; this.checkFound(p); this.updateFlyerSet(); }
    this.tickFlyers(deltaMs);
  }

  /** 가까이 간 군락은 「처음 본 군락」(미니맵 꽃 표시) */
  private checkFound(p: { x: number; y: number }): void {
    const tr = this.host.tr;
    let any = false;
    for (const cl of this.clusters) {
      if (Math.hypot(cl.cx * tr - p.x, cl.cy * tr - p.y) > tr * 6) continue;
      if (FloraStore.markFound(this.host.regionId, cl.idx)) {
        any = true;
        const sp = wildFlowerOf(cl.speciesId)!;
        this.host.pushLog(`[들꽃] ${sp.nameKo} 군락을 찾았다`);
      }
    }
    if (any) { GameState.markDirty(); this.host.onFound?.(); }
  }

  /** 시간마다 실측 한 점(가상 날씨면 아무것도 넣지 않는다) */
  private sampleWeather(): void {
    const card = ExternalDataStore.localWeatherCard(this.host.regionId);
    if (!card) return;
    FloraStore.sample(this.host.regionId, card.airC, card.rainMm, card.windMs);
  }

  // ═══════════════════════════════════════════════════
  // [F] 꺾기 · 줍기
  // ═══════════════════════════════════════════════════

  /** 손 닿는 곳의 핀 포기 이름(없으면 null) — 씬의 [F] 선택지 */
  get nearName(): string | null { return this.near ? wildFlowerOf(this.near.cl.speciesId)!.nameKo : null; }
  /** 꺾기 · 줍기 */
  get nearVerb(): string { return this.near && wildFlowerOf(this.near.cl.speciesId)!.pickMode === 'fallen' ? '줍기' : '꺾기'; }

  /** [F] — 손 닿는 핀 포기 한 송이를 가방에. 했으면 true */
  pick(): boolean {
    const pl = this.near;
    if (!pl || pl.look !== 'bloom') return false;
    const sp = wildFlowerOf(pl.cl.speciesId)!;
    const tpl = flowerItemTemplate(sp.id);
    if (!tpl) return false;
    if (!InventoryStore.addItem({ ...tpl, conditionSinceMs: Date.now(), originRegion: GameState.originRegionId }, 1)) {
      playSfx('deny');
      this.host.floatingHint('가방이 가득 찼습니다');
      return true;
    }
    FloraStore.markPicked(pl.key, this.now());
    if (FloraStore.markSeen(sp.id)) TitleStore.syncFlowers(FloraStore.seenCount());   // 356 C — 칭호 「꽃구경꾼」 · 「꽃지기」
    GameState.markDirty();
    playSfx('forage_get');
    GameState.addActivityXp('forage');
    this.host.floatingHint(`${sp.nameKo} 한 송이`);
    this.host.pushLog(`[들꽃] ${sp.nameKo} 한 송이 — 가방`);
    this.near = null;
    this.refreshLooks();
    return true;
  }

  // ═══════════════════════════════════════════════════
  // 미니맵 · 전체 지도
  // ═══════════════════════════════════════════════════

  /** 처음 본 군락의 지도 표시(아이콘 `mm_flower`) */
  miniMarkers(): { wx: number; wy: number; icon: string; priority: number; label: string; sub: string }[] {
    const tr = this.host.tr;
    const now = this.now();
    const shift = FloraStore.shiftDays(this.host.regionId);
    const out: { wx: number; wy: number; icon: string; priority: number; label: string; sub: string }[] = [];
    for (const cl of this.clusters) {
      if (!FloraStore.isFound(this.host.regionId, cl.idx)) continue;
      const sp = wildFlowerOf(cl.speciesId)!;
      const blooming = this.plants.some((p) => p.cl === cl && p.look === 'bloom');
      const look = plantLook({ sp, nowMs: now, shiftDays: shift, plantKey: `${this.host.regionId}|${cl.idx}|mark` });
      const sub = blooming ? '꽃이 피어 있다' : look === 'bud' ? '봉오리가 맺혔다' : `${MONTH_KO[Math.floor(sp.bloomFrom / 100) - 1]}에 핀다`;
      out.push({ wx: cl.cx * tr, wy: cl.cy * tr, icon: 'mm_flower', priority: 1, label: `${sp.nameKo} 군락`, sub });
    }
    return out;
  }

  // ═══════════════════════════════════════════════════
  // 나비 · 벌 — 맑은 낮 · 꽃이 핀 군락 · 화면 둘레만
  // ═══════════════════════════════════════════════════

  private flyWeather(): boolean {
    const h = floraKstParts(this.now()).hour;
    if (h < 7 || h >= 18) return false;
    const k: WeatherKind = ExternalDataStore.getWeatherKind(this.host.regionId);
    return k === 'clear' || k === 'partly';
  }

  private updateFlyerSet(): void {
    const { scene, tr } = this.host;
    const cam = scene.cameras.main.worldView;
    const ok = this.flyWeather();
    const want = new Set<number>();
    if (ok) {
      for (const cl of this.clusters) {
        const x = cl.cx * tr, y = cl.cy * tr;
        if (x < cam.x - 200 || x > cam.right + 200 || y < cam.y - 200 || y > cam.bottom + 200) continue;
        if (!this.plants.some((p) => p.cl === cl && p.look === 'bloom')) continue;
        want.add(cl.idx);
      }
    }
    for (const [idx, list] of this.flyers) if (!want.has(idx)) { for (const f of list) f.img.destroy(); this.flyers.delete(idx); }
    for (const idx of want) {
      if (this.flyers.has(idx)) continue;
      const cl = this.clusters.find((c) => c.idx === idx)!;
      const sp = wildFlowerOf(cl.speciesId)!;
      const n = 1 + Math.floor(floraHash01(`${idx}|fly`) * 2);
      const list: Flyer[] = [];
      for (let i = 0; i < n; i++) {
        const bee = floraHash01(`${idx}|${i}|bee`) < (sp.color === 0xf4d43a || sp.id === 'flower_haedanghwa' ? 0.6 : 0.3);
        const tint = bee ? 0xffffff : [0xf4f0e8, 0xf2d24a, 0xe8a040, 0xb8c8f0][Math.floor(floraHash01(`${idx}|${i}|c`) * 4)]!;
        const img = scene.add.image(cl.cx * tr, cl.cy * tr - 20, bee ? 'flora_bee_0' : 'flora_fly_0').setTint(tint);
        list.push({ img, cx: cl.cx * tr, cy: cl.cy * tr - 18, ph: floraHash01(`${idx}|${i}|ph`) * 6.28, sp: 0.6 + floraHash01(`${idx}|${i}|sp`) * 0.6, rx: tr * (0.9 + i * 0.4), ry: tr * 0.45, bee });
      }
      this.flyers.set(idx, list);
    }
  }

  private tickFlyers(deltaMs: number): void {
    if (!this.flyers.size) return;
    const t = this.host.scene.time.now / 1000;
    for (const list of this.flyers.values()) {
      for (const f of list) {
        f.ph += (deltaMs / 1000) * f.sp * (f.bee ? 1.6 : 1);
        const x = f.cx + Math.sin(f.ph) * f.rx + Math.sin(f.ph * 2.3) * 6;
        const y = f.cy + Math.sin(f.ph * 1.7) * f.ry - Math.abs(Math.sin(f.ph * 3.1)) * (f.bee ? 4 : 10);
        f.img.setFlipX(Math.cos(f.ph) < 0).setPosition(Math.round(x), Math.round(y)).setDepth(20 + (f.cy + 30) * Y_SORT.k);
        const frame = Math.floor(t * (f.bee ? 20 : 8) + f.ph) % 2;
        f.img.setTexture(f.bee ? `flora_bee_${frame}` : `flora_fly_${frame}`);
      }
    }
  }

  // ═══════════════════════════════════════════════════
  // dev · 정리
  // ═══════════════════════════════════════════════════

  /** dev · 검증 — 군락 목록 */
  allClusters(): readonly FlowerCluster[] { return this.clusters; }
  /** dev — 지금 모습 다시 계산 */
  devRefresh(): void { this.refreshLooks(); this.updateFlyerSet(); }

  destroy(): void {
    for (const p of this.plants) p.img.destroy();
    for (const img of this.trees.values()) img.destroy();
    for (const list of this.flyers.values()) for (const f of list) f.img.destroy();
    this.plants = []; this.trees.clear(); this.flyers.clear(); this.near = null;
  }
}

// ═══════════════════════════════════════════════════
// 텍스처 — 구운 그림(356 B)이 없을 때의 작은 도트 포기 · 나비 · 벌
// ═══════════════════════════════════════════════════

/** 356 B의 구운 포기가 없으면 작은 도트 포기를 굽는다(안전망 — 종 색만 다르다) */
export function ensureFloraTextures(scene: Phaser.Scene): void {
  for (const sp of WILD_FLOWER_DATABASE) {
    for (const look of ['bloom', 'bud', 'leaf', 'picked'] as const) {
      const key = floraTexKey(sp.id, look);
      if (scene.textures.exists(key)) continue;
      const g = scene.make.graphics({ x: 0, y: 0 }, false);
      const W = 22, H = 18;
      const leaf = [0x2e5a24, 0x3f7f31, 0x5aa046];
      for (let i = 0; i < 26; i++) {
        const x = 3 + Math.floor(floraHash01(`${sp.id}|l|${i}`) * (W - 6)), y = 8 + Math.floor(floraHash01(`${sp.id}|ly|${i}`) * (H - 9));
        g.fillStyle(leaf[i % 3]!, 1).fillRect(x, y, 2, 2);
      }
      if (look === 'bloom' || look === 'bud') {
        const n = look === 'bloom' ? 6 : 4;
        for (let i = 0; i < n; i++) {
          const x = 3 + Math.floor(floraHash01(`${sp.id}|f|${i}`) * (W - 7)), y = 2 + Math.floor(floraHash01(`${sp.id}|fy|${i}`) * 8);
          g.fillStyle(0x3f7f31, 1).fillRect(x + 1, y + 2, 1, 5);
          if (look === 'bloom') { g.fillStyle(sp.color, 1).fillRect(x, y, 3, 3); g.fillStyle(0xf2d24a, 1).fillRect(x + 1, y + 1, 1, 1); }
          else g.fillStyle(0x6aa050, 1).fillRect(x + 1, y + 1, 1, 2);
        }
      }
      g.generateTexture(key, W, H);
      g.destroy();
      FALLBACK_KEYS.add(key);
    }
    if (sp.pickMode === 'fallen') {
      for (const look of ['tree', 'tree_bare'] as const) {
        const key = floraTexKey(sp.id, look);
        if (scene.textures.exists(key)) continue;
        const g = scene.make.graphics({ x: 0, y: 0 }, false);
        g.fillStyle(0x6e5846, 1).fillRect(20, 40, 6, 22);
        g.fillStyle(0x24502a, 1).fillEllipse(23, 26, 40, 36);
        g.fillStyle(0x2f6a34, 1).fillEllipse(20, 22, 30, 26);
        if (look === 'tree') for (let i = 0; i < 14; i++) {
          g.fillStyle(sp.color, 1).fillRect(6 + Math.floor(floraHash01(`db|${i}`) * 32), 10 + Math.floor(floraHash01(`dby|${i}`) * 28), 3, 3);
        }
        g.generateTexture(key, 46, 62);
        g.destroy();
        FALLBACK_KEYS.add(key);
      }
    }
  }
}

function ensureFlyerTextures(scene: Phaser.Scene): void {
  if (scene.textures.exists('flora_fly_0')) return;
  // 나비 — 날개 펴기 · 접기(흰 바탕을 틴트로 물들인다)
  const wings = [
    ['1.1', '111', '1.1'],
    ['.1.', '111', '.1.'],
  ];
  wings.forEach((rows, f) => {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    rows.forEach((row, y) => [...row].forEach((ch, x) => { if (ch === '1') g.fillStyle(0xffffff, 1).fillRect(x * 2, y * 2, 2, 2); }));
    g.fillStyle(0x2a2a2a, 1).fillRect(2, 0, 2, 6);
    g.generateTexture(`flora_fly_${f}`, 6, 6);
    g.destroy();
  });
  // 벌 — 노랑 · 검정 줄무늬 몸 + 날개
  for (let f = 0; f < 2; f++) {
    const g = scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0xf2c030, 1).fillRect(0, 2, 4, 2);
    g.fillStyle(0x2a2418, 1).fillRect(1, 2, 1, 2).fillRect(3, 2, 1, 2);
    g.fillStyle(0xe8f0ff, 0.9).fillRect(f ? 0 : 1, 0, 2, 2);
    g.generateTexture(`flora_bee_${f}`, 4, 4);
    g.destroy();
  }
}
