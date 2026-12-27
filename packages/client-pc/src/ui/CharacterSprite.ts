/**
 * @file CharacterSprite.ts
 * @description 바닐라 베이스 캐릭터 텍스처 굽기 + 걷기 애니메이션 (138차)
 *
 * 아트 정본은 core `art/CharacterArt.ts`(순수 래스터라이저). 여기서는 **굽기와 재생**만 한다.
 *  - 시트 = 방향 4행 x 프레임 15열(대기 · 걷기 4 · 달리기 4 · 앉기 · 낚시 5 — 345차). 셀 64x64 아트 px를 배율 1로 굽는다.
 *  - 텍스처는 게임 레벨 TextureManager에 등록되므로 씬 재시작에도 살아남는다(50차 전례).
 *  - 키 = `chr_<설정해시>_<배율>`. 장비를 갈아입으면 해시가 바뀌어 **새 시트가 자동으로 구워진다**.
 *
 * ⚠ 비정수 배율 금지 — `setDisplaySize`로 크기를 맞추면 그레인이 무너진다(구 캐릭터의 실패 원인).
 *   배치는 항상 `setScale(정수)` 또는 구운 배율 그대로.
 */
import Phaser from 'phaser';
import {
  CHAR_CELL, CHAR_DIRS, CHAR_FOOT_Y, CHAR_FRAMES, CHAR_RUN_SEQ, CHAR_SCALE, charCfgKey, renderCharSheet,
  renderFacePortrait, PORTRAIT_CELL,
  type CharConfig, type CharDir, type CharFrame,
} from '@tra/core';
import {
  canvasContextOf,
  destroyCanvasTexture,
  hasUsableTexture,
  refreshCanvasTexture,
} from './CanvasTextureGuard.js';
import { photoPortraitKey } from './FacePhoto.js';
import { VOX_CELL, VOX_COLS, VOX_RIDE, VOX_DIRS, VOX_SEQ, voxColorKey, voxRecolor } from '../vox/VoxChar.js';
import { paintUmbrella, takeRodTips, umbrellaOf, type UmbrellaTips } from '../vox/UmbrellaCanopy.js';
import { onVoxSheetReady, requestVoxSheet, voxDepthAt, voxPrebaked, voxSheetFailed, voxRideNow, voxSheetKey, voxSheetNow, type VoxSheet } from '../vox/VoxSheets.js';
import { DEPTH_COT } from '../vox/depth.js';
import { characterLook } from '../data/EquipOutfit.js';

/** 걷기 프레임 순서 — 접지 → 통과 → 접지(반대) → 통과 (144차 — 캐릭터 만들기 프리뷰가 공유) */
export const WALK_SEQ: CharFrame[] = [1, 2, 3, 4];
/** 프레임 간격(ms) */
export const CHAR_WALK_MS = 150;

function shortHash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}

/**
 * 생성 텍스처는 게임 전역 TextureManager에 등록된다. 씬 전환 중 같은 키를
 * remove → recreate하면 이전 씬의 Image가 폐기된 Frame을 계속 참조할 수 있으므로,
 * 이미 망가진 키는 삭제하지 않고 필요할 때만 새 세대 키를 발급한다.
 */
let generatedKeySerial = 0;
const generatedKeys = new Map<string, string>();

function textureKeyFor(scene: Phaser.Scene, baseKey: string, frameName: string): string | null {
  const cached = generatedKeys.get(baseKey);
  if (cached && hasUsableTexture(scene, cached, frameName)) return cached;
  if (hasUsableTexture(scene, baseKey, frameName)) {
    generatedKeys.set(baseKey, baseKey);
    return baseKey;
  }
  return null;
}

function freshTextureKey(scene: Phaser.Scene, baseKey: string): string {
  if (!scene.textures.exists(baseKey)) return baseKey;
  let key = `${baseKey}_g${++generatedKeySerial}`;
  while (scene.textures.exists(key)) key = `${baseKey}_g${++generatedKeySerial}`;
  return key;
}

export function charFrameName(dir: CharDir, frame: CharFrame): string {
  return `${dir}${frame}`;
}

/**
 * 캐릭터 시트를 (없으면) 굽고 텍스처 키를 돌려준다.
 * 프레임 이름은 `charFrameName(dir, frame)`.
 */
// ── 351차 — 복셀 캐릭터(8방향 × 22자세) ─────────────────────────────────────────────────────────────────────
/** 옛 4방향 이름 → 복셀 행(VOX_DIRS 차례) */
const ROW4: Record<CharDir, number> = { down: 0, right: 2, up: 4, left: 6 };
/** 옛 프레임(대기 0 · 걷기 1~4 · 달리기 5~8 · 앉기 9 · 낚시 10~14) → 복셀 열(`VOX_SEQ`에서) */
const COL_OF_LEGACY: number[] = [
  VOX_SEQ.idle[0],
  ...[0, 3, 6, 9].map((k) => VOX_SEQ.walk[0] + k),
  ...[0, 3, 6, 9].map((k) => VOX_SEQ.run[0] + k),
  VOX_SEQ.sit[0],
  ...[0, 1, 2, 3, 4].map((k) => VOX_SEQ.fish[0] + k),
];
const VOX_STEP_N = VOX_SEQ.walk[1];   // 걷기 · 달리기 한 바퀴 장수(같다)
/** 복셀 시트로 구운 텍스처 키 */
const VOX_TEX = new Set<string>();
/** 359(5) 우산 살 끝 자리 — 텍스처 → 프레임 이름 → 프레임 안 좌표(배율 적용 px). 빗방울이 여기서 떨어진다 */
const UMB_TIPS = new Map<string, Map<string, [number, number][]>>();
/** 그림이 지금 보이는 프레임의 우산 살 끝(프레임 안 px) — 우산을 펴지 않았으면 undefined */
export function umbrellaTipsAt(img: Phaser.GameObjects.Image): readonly [number, number][] | undefined {
  return UMB_TIPS.get(img.texture.key)?.get(img.frame.name);
}
/** 칸 번호별 살 끝(paintUmbrella) → 프레임 이름별(배율 s) */
function storeTips(key: string, tips: UmbrellaTips, cols: number, s: number, frames: [string, number, number][]): void {
  if (!tips.size) return;
  const m = new Map<string, [number, number][]>();
  for (const [name, r, c] of frames) {
    const t = tips.get(r * cols + c);
    if (t) m.set(name, t.map(([x, y]) => [x * s + s / 2, y * s + s / 2]));
  }
  UMB_TIPS.set(key, m);
}
/**
 * 361 세워 든 낚싯대의 대 끝 — 텍스처 → 프레임 이름 → 프레임 안 좌표(배율 적용 px) · 주인공의 텍스처인가.
 * 찌 · 루어를 여기에 매단다(`scenes/field/RodDangle.ts`).
 */
const ROD_TIPS = new Map<string, { player: boolean; at: Map<string, [number, number, number]> }>();
export function rodTipAt(img: Phaser.GameObjects.Image): { x: number; y: number; player: boolean } | undefined {
  const e = ROD_TIPS.get(img.texture.key), t = e?.at.get(img.frame.name);
  return e && t && t[2] === 0 ? { x: t[0], y: t[1], player: e.player } : undefined;
}
/**
 * 362 낚시 자세 칸의 쥔 손 자리(프레임 px) · 손이 몸 앞인가 · 8방향 행(0 아래 · 2 오른쪽 · 4 위 · 6 왼쪽 — 굽기 yaw = 행 × 45°).
 * 낚시 자세가 아니면(손 표시가 없는 칸) undefined.
 */
export function rodHandAt(img: Phaser.GameObjects.Image): { x: number; y: number; front: boolean; row: number } | undefined {
  const e = ROD_TIPS.get(img.texture.key), t = e?.at.get(img.frame.name);
  if (!e || !t || t[2] === 0) return undefined;
  const m = /^v(\d+)_/.exec(img.frame.name);
  return { x: t[0], y: t[1], front: t[2] === 1, row: m ? Number(m[1]) : 0 };
}
function storeRodTips(key: string, tips: Map<number, [number, number, number]>, cols: number, s: number, frames: [string, number, number][], player: boolean): void {
  if (!tips.size) return;
  const m = new Map<string, [number, number, number]>();
  for (const [name, r, c] of frames) {
    const t = tips.get(r * cols + c);
    if (t) m.set(name, [t[0] * s + s / 2, t[1] * s + s / 2, t[2]]);
  }
  ROD_TIPS.set(key, { player, at: m });
}
/**
 * 393 — 앉은 그림을 좌석에 붙인다. 좌석 윗면(seatY)에 엉덩이 줄을 맞춘다.
 * 복셀 앉은 자세(`VOX_SEQ.sit`)는 다리가 앞으로 나온 그림이라 자르지 않는다 — 정면은 정강이가 좌석 앞으로 늘어지고,
 * 옆모습은 허벅지가 좌석 위로 뻗는다. 등을 보이고 앉을 때(`back` — 등받이가 몸 앞)만 엉덩이 아래를 자른다.
 * 옛 2D 시트(굽는 동안 · 실패)는 345차 그대로 — 손 줄까지 남기고 자른다.
 * 엉덩이 줄은 64칸 앉은 그림을 잰 값이다(정면 50 · 옆 53 · 뒤 47). 칸이 위로 늘어난 시트(우산 80)도 있어 아래에서 센다.
 */
const VOX_SEAT_ROW: Record<CharDir, number> = { down: 50, up: 47, left: 53, right: 53 };
const LEGACY_SEAT_ROWS = 44;   // 옛 2D 시트 — (CHAR_HAND_Y + 1)
export function placeSeated(img: Phaser.GameObjects.Image, x: number, seatY: number, dir: CharDir, back: boolean): void {
  const fw = img.frame.width, fh = img.frame.height;
  const px = (fw / VOX_CELL) * img.scaleY;   // 그림 한 칸이 화면에서 몇 px인가
  if (isVoxTexture(img.texture.key)) {
    const fromBottom = (VOX_CELL - VOX_SEAT_ROW[dir]) * px;
    if (back) img.setCrop(0, 0, fw, fh - (VOX_CELL - VOX_SEAT_ROW[dir]) * (fw / VOX_CELL));
    else img.setCrop();
    img.setPosition(x, seatY + fromBottom);
    return;
  }
  const keep = LEGACY_SEAT_ROWS * (fw / CHAR_CELL);
  img.setCrop(0, 0, fw, keep);
  img.setPosition(x, seatY + (fh - keep) * img.scaleY);
}
export function isVoxTexture(key: string): boolean { return VOX_TEX.has(key); }
export function voxFrameName(row: number, col: number): string { return `v${row}_${col}`; }

/**
 * 351차 — 복셀로 그릴 사람인가. 주인공(지금 입은 차림의 설정)은 게임 안에서 굽고, 인물 · 행인은 미리 구운 파일(358 — 목록에 있는 키)을 싣는다.
 * 굽기 · 싣기 전 · 실패하면 옛 코드 그림이 대신 선다.
 */
function voxEnabledFor(cfg: CharConfig): boolean {
  const key = voxSheetKey(cfg);
  if (voxSheetNow(key)) return true;   // 351 ② 같은 모양 시트가 이미 있으면(옷 색만 다른 사람) 누구든
  if (voxPrebaked(key)) return true;   // 358 — 미리 구운 인물 · 행인(파일을 싣는 동안은 옛 그림)
  return isPlayerCfg(cfg);
}

/**
 * 358 — 다른 사람(인물 · 행인)의 텍스처는 가볍게: 4방향(아래 · 오른쪽 · 위 · 왼쪽) × 22자세(대기 · 걷기 · 앉기 · 낚시).
 * 8방향(대각선 걸음)은 주인공만 쓴다 — 대각선 · 달리기 프레임 이름은 가까운 칸을 가리키는 별칭으로 둔다(호출부는 그대로).
 * 사람마다 옷 색이 달라 텍스처가 사람 수만큼 생긴다 — 온 시트(2176 × 512 · 4.5MB)면 속초 행인 120명에 600MB였다.
 */
const LITE_ROWS = [0, 2, 4, 6];
const LITE_COLS = [
  ...Array.from({ length: VOX_SEQ.idle[1] }, (_, i) => VOX_SEQ.idle[0] + i),
  ...Array.from({ length: VOX_SEQ.walk[1] }, (_, i) => VOX_SEQ.walk[0] + i),
  VOX_SEQ.sit[0],
  ...Array.from({ length: VOX_SEQ.fish[1] }, (_, i) => VOX_SEQ.fish[0] + i),
];
/** 가벼운 텍스처에서 행 · 열 → 실제로 그린 칸(대각선은 옆으로 · 달리기는 걷기로) */
function liteCell(row: number, col: number): [number, number] {
  const r = LITE_ROWS.includes(row) ? row : row === 1 || row === 3 ? 2 : 6;
  const c = col >= VOX_SEQ.run[0] && col < VOX_SEQ.run[0] + VOX_SEQ.run[1] ? VOX_SEQ.walk[0] + (col - VOX_SEQ.run[0]) : col;
  return [LITE_ROWS.indexOf(r), LITE_COLS.indexOf(c)];
}
/** 주인공(지금 입은 차림)인가 — 주인공만 8방향 온 시트 */
function isPlayerCfg(cfg: CharConfig): boolean {
  try { return charCfgKey(cfg) === charCfgKey(characterLook()); } catch { return false; }
}

/** 구운 복셀 시트 → 텍스처(정수 배율) · 프레임 = 8방향 이름 + 옛 4방향 이름(옛 호출부가 그대로 쓴다) */
function ensureVoxTexture(scene: Phaser.Scene, vkey: string, sheet: VoxSheet, s: number, cfg: CharConfig): string | null {
  if (!isPlayerCfg(cfg)) return ensureVoxLiteTexture(scene, vkey, sheet, s, cfg);
  const baseKey = `chv_${vkey}_${voxColorKey(cfg)}_${s}`;
  const reusable = textureKeyFor(scene, baseKey, voxFrameName(0, 0));
  if (reusable) { notePlayerVox(cfg, s, reusable); return reusable; }
  const key = freshTextureKey(scene, baseKey);
  let canvas: Phaser.Textures.CanvasTexture | null = null;
  try { canvas = scene.textures.createCanvas(key, sheet.w * s, sheet.h * s); } catch { return null; }
  if (!canvas) return null;
  const ctx = canvasContextOf(canvas);
  if (!ctx) { destroyCanvasTexture(canvas); return null; }
  try {
    const img = ctx.createImageData(sheet.w, sheet.h);
    img.data.set(voxRecolor(sheet.data, cfg));   // 351 ② 옷 색 = 팔레트 교체
    const umb = umbrellaOf(cfg);   // 359(5) 우산 갓 — 칸 그림의 단계 픽셀을 우산 색으로 · 살 끝 자리(빗방울)
    const frames: [string, number, number][] = [];
    VOX_DIRS.forEach((_, r) => VOX_COLS.forEach((__, c) => frames.push([voxFrameName(r, c), r, c])));
    CHAR_DIRS.forEach((d) => CHAR_FRAMES.forEach((f) => frames.push([charFrameName(d, f), ROW4[d], COL_OF_LEGACY[f]!])));
    if (umb) {
      const tips = paintUmbrella(img.data, sheet.w, sheet.h, VOX_CELL, Math.round(sheet.h / VOX_DIRS.length), umb.color, umb.clear);
      storeTips(key, tips, VOX_COLS.length, s, frames);
    }
    if (cfg.outfit.held === 'rod') storeRodTips(key, takeRodTips(img.data, sheet.w, sheet.h, VOX_CELL, Math.round(sheet.h / VOX_DIRS.length)), VOX_COLS.length, s, frames, true);   // 361 대 끝(찌)
    if (s === 1) ctx.putImageData(img, 0, 0);
    else {
      const tmp = document.createElement('canvas'); tmp.width = sheet.w; tmp.height = sheet.h;
      const tctx = tmp.getContext('2d');
      if (!tctx) { destroyCanvasTexture(canvas); return null; }
      tctx.putImageData(img, 0, 0); ctx.imageSmoothingEnabled = false;
      ctx.drawImage(tmp, 0, 0, sheet.w, sheet.h, 0, 0, sheet.w * s, sheet.h * s);
    }
    const cell = VOX_CELL * s, cellH = Math.round(sheet.h / VOX_DIRS.length) * s;   // 359(2) 우산 든 사람은 64 × 80
    VOX_DIRS.forEach((_, r) => VOX_COLS.forEach((__, c) => canvas!.add(voxFrameName(r, c), 0, c * cell, r * cellH, cell, cellH)));
    CHAR_DIRS.forEach((d) => CHAR_FRAMES.forEach((f) => canvas!.add(charFrameName(d, f), 0, COL_OF_LEGACY[f]! * cell, ROW4[d] * cellH, cell, cellH)));
  } catch { destroyCanvasTexture(canvas); return null; }
  if (!refreshCanvasTexture(canvas, `복셀 캐릭터 시트 ${key}`)) { destroyCanvasTexture(canvas); return null; }
  generatedKeys.set(baseKey, key);
  VOX_TEX.add(key);
  VOX_TEX_SRC.set(key, { vkey, s });
  notePlayerVox(cfg, s, key);
  return key;
}

/** 409(9) 자전거 탄 시트 → 텍스처(프레임 `v행_장`). 아직 굽는 중이면 null */
function ensureRideTexture(scene: Phaser.Scene, cfg: CharConfig, s: number): string | null {
  const baseKey = `chv_ride_${voxSheetKey(cfg)}_${voxColorKey(cfg)}_${s}`;
  const have = textureKeyFor(scene, baseKey, voxFrameName(0, 0));
  if (have) return have;
  const sheet = voxRideNow(cfg);
  if (!sheet) return null;
  const key = freshTextureKey(scene, baseKey), canvas = scene.textures.createCanvas(key, sheet.w * s, sheet.h * s), ctx = canvas && canvasContextOf(canvas);
  if (!canvas || !ctx) return null;
  const img = new ImageData(new Uint8ClampedArray(voxRecolor(sheet.data, cfg)), sheet.w, sheet.h), tmp = document.createElement('canvas');
  tmp.width = sheet.w; tmp.height = sheet.h;
  tmp.getContext('2d')?.putImageData(img, 0, 0);
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(tmp, 0, 0, sheet.w * s, sheet.h * s);
  VOX_DIRS.forEach((_, r) => { for (let c = 0; c < VOX_RIDE.frames; c++) canvas.add(voxFrameName(r, c), 0, c * VOX_CELL * s, r * VOX_RIDE.h * s, VOX_CELL * s, VOX_RIDE.h * s); });
  if (!refreshCanvasTexture(canvas, `자전거 시트 ${key}`)) { destroyCanvasTexture(canvas); return null; }
  generatedKeys.set(baseKey, key);
  return key;
}

/** 370(2) 주인공 복셀 텍스처 → 그 시트 키 · 배율(깊이 지도를 찾는다) */
const VOX_TEX_SRC = new Map<string, { vkey: string; s: number }>();

/**
 * 370(2) 사람 그림의 월드 점(wx, wy)에 그려진 몸의 깊이(`vox/depth.ts` 약속 — 월드 깊이 · 클수록 앞).
 * 주인공 복셀 텍스처(배율 1)만 — 빈 칸 · 깊이 없는 시트(옛 저장 · 마을 사람)면 null.
 */
export function charDepthAt(img: Phaser.GameObjects.Image, wx: number, wy: number): number | null {
  const src = VOX_TEX_SRC.get(img.texture.key);
  if (!src || src.s !== 1 || !img.visible) return null;
  const f = img.frame;
  const left = img.x - img.displayOriginX, top = img.y - img.displayOriginY;
  const u = Math.floor(wx - left), v = Math.floor(wy - top);
  if (u < 0 || v < 0 || u >= f.cutWidth || v >= f.cutHeight) return null;
  const d = voxDepthAt(src.vkey, f.cutX + u, f.cutY + v);
  return d === null ? null : d + top * DEPTH_COT;
}

/**
 * 362(2) — 주인공이 마지막으로 입은 복셀 텍스처(얼굴 · 몸이 같은 사람 · 같은 배율).
 * 옷 · 장비를 바꿔 새 시트를 굽는 동안 옛 코드 그림(2D)으로 번쩍 돌아가지 않고 직전 모습을 그대로 둔다.
 */
let lastPlayerVox: { look: string; s: number; key: string } | null = null;
function notePlayerVox(cfg: CharConfig, s: number, key: string): void { lastPlayerVox = { look: JSON.stringify(cfg.look), s, key }; }
function lastPlayerVoxFor(scene: Phaser.Scene, cfg: CharConfig, s: number): string | null {
  const l = lastPlayerVox;
  if (!l || l.s !== s || l.look !== JSON.stringify(cfg.look) || !scene.textures.exists(l.key)) return null;
  return l.key;
}

/** 주인공의 지금 차림 시트가 이미 있나(메모리) */
export function playerSheetReady(): boolean {
  try { return !!voxSheetNow(voxSheetKey(characterLook()), true); } catch { return true; }
}

/**
 * 362(2) — 필드에 들어가기 전에 주인공 시트를 먼저 굽는다(캐릭터 만들기 · 이어 하기 · 지역 이동).
 * 굽는 동안 옛 코드 그림이 잠깐 서던 것(사용자 리포트)을 막는다. 너무 오래 걸리면(`timeoutMs`) 그냥 들어간다 — 그때는 다 구워지면 갈아입는다.
 */
export function whenPlayerSheetReady(action: () => void, onWait?: () => void, timeoutMs = 20000): void {
  if (playerSheetReady()) { action(); return; }
  onWait?.();
  let done = false;
  const go = (): void => { if (done) return; done = true; window.clearTimeout(t); action(); };
  const t = window.setTimeout(go, timeoutMs);
  let p: Promise<unknown>;
  try { p = requestVoxSheet(characterLook(), true); } catch { go(); return; }
  p.then(go, go);
}

/**
 * 358 — `CharacterSprite`를 쓰지 않는 사람 그림(가게 앞 상인 · 가게 안 사람)도 복셀 시트가 실리면 갈아입는다.
 * 프레임 이름은 옛 4방향 이름이 복셀 텍스처에도 있으므로 그대로 둔다. 그림이 없어지면 듣기를 끊는다.
 */
export function retextureOnVox(img: Phaser.GameObjects.Image, cfg: CharConfig, scale = CHAR_SCALE): void {
  const key = voxSheetKey(cfg);
  if (isVoxTexture(img.texture.key) || !voxEnabledFor(cfg)) return;
  const off = onVoxSheetReady((k) => {
    if (k !== key) return;
    off();
    if (!img.active) return;
    const frame = img.frame.name;
    img.setTexture(ensureCharSheet(img.scene, cfg, scale), frame);
  });
  img.once(Phaser.GameObjects.Events.DESTROY, off);
}

/** 358 — 다른 사람의 가벼운 텍스처(4방향 × 22자세 · 프레임 이름은 온 시트와 같다) */
function ensureVoxLiteTexture(scene: Phaser.Scene, vkey: string, sheet: VoxSheet, s: number, cfg: CharConfig): string | null {
  const baseKey = `chv_${vkey}_${voxColorKey(cfg)}_${s}_l`;
  const reusable = textureKeyFor(scene, baseKey, voxFrameName(0, 0));
  if (reusable) return reusable;
  const key = freshTextureKey(scene, baseKey);
  const C = VOX_CELL, CH = Math.round(sheet.h / VOX_DIRS.length), W = LITE_COLS.length * C, H = LITE_ROWS.length * CH;   // 359(2) 우산 든 사람은 칸이 위로 늘었다(64 × 80)
  let canvas: Phaser.Textures.CanvasTexture | null = null;
  try { canvas = scene.textures.createCanvas(key, W * s, H * s); } catch { return null; }
  if (!canvas) return null;
  const ctx = canvasContextOf(canvas);
  if (!ctx) { destroyCanvasTexture(canvas); return null; }
  try {
    const src = voxRecolor(sheet.data, cfg);   // 351 ② 옷 색 = 팔레트 교체
    const img = ctx.createImageData(W, H);
    LITE_ROWS.forEach((r, ri) => LITE_COLS.forEach((c, ci) => {
      for (let y = 0; y < CH; y++) {
        const from = ((r * CH + y) * sheet.w + c * C) * 4;
        img.data.set(src.subarray(from, from + C * 4), ((ri * CH + y) * W + ci * C) * 4);
      }
    }));
    const umb = umbrellaOf(cfg);   // 359(5) 우산 갓 — 칸 그림의 단계 픽셀을 우산 색으로 · 살 끝 자리(빗방울)
    const frames: [string, number, number][] = [];
    VOX_DIRS.forEach((_, r) => VOX_COLS.forEach((__, c) => { const [ri, ci] = liteCell(r, c); if (ri >= 0 && ci >= 0) frames.push([voxFrameName(r, c), ri, ci]); }));
    CHAR_DIRS.forEach((d) => CHAR_FRAMES.forEach((f) => { const [ri, ci] = liteCell(ROW4[d], COL_OF_LEGACY[f]!); frames.push([charFrameName(d, f), ri, ci]); }));
    if (umb) {
      const tips = paintUmbrella(img.data, W, H, C, CH, umb.color, umb.clear);
      storeTips(key, tips, LITE_COLS.length, s, frames);
    }
    if (cfg.outfit.held === 'rod') storeRodTips(key, takeRodTips(img.data, W, H, C, CH), LITE_COLS.length, s, frames, false);   // 361 대 끝(찌)
    if (s === 1) ctx.putImageData(img, 0, 0);
    else {
      const tmp = document.createElement('canvas'); tmp.width = W; tmp.height = H;
      const tctx = tmp.getContext('2d');
      if (!tctx) { destroyCanvasTexture(canvas); return null; }
      tctx.putImageData(img, 0, 0); ctx.imageSmoothingEnabled = false;
      ctx.drawImage(tmp, 0, 0, W, H, 0, 0, W * s, H * s);
    }
    const cell = C * s, cellH = CH * s;
    VOX_DIRS.forEach((_, r) => VOX_COLS.forEach((__, c) => {
      const [ri, ci] = liteCell(r, c);
      if (ri >= 0 && ci >= 0) canvas!.add(voxFrameName(r, c), 0, ci * cell, ri * cellH, cell, cellH);
    }));
    CHAR_DIRS.forEach((d) => CHAR_FRAMES.forEach((f) => {
      const [ri, ci] = liteCell(ROW4[d], COL_OF_LEGACY[f]!);
      canvas!.add(charFrameName(d, f), 0, ci * cell, ri * cellH, cell, cellH);
    }));
  } catch { destroyCanvasTexture(canvas); return null; }
  if (!refreshCanvasTexture(canvas, `복셀 캐릭터 시트(가벼운) ${key}`)) { destroyCanvasTexture(canvas); return null; }
  generatedKeys.set(baseKey, key);
  VOX_TEX.add(key);
  return key;
}

/**
 * 368(2) — 복셀 시트를 싣는 동안 세울 투명 칸(옛 프레임 이름 전부 · 칸 크기 그대로).
 * 사용자 리포트 「캡처 중간에 왜 예전 캐릭터가 자꾸 랜더링 되는 거지?」 — 필드에 들어온 뒤 3 ~ 8초 동안 행인 133명이 옛 2D 그림으로 섰다.
 */
function ensureBlankCharTexture(scene: Phaser.Scene, s: number): string {
  const key = `chr_blank_${s}`;
  if (scene.textures.exists(key)) return key;
  const cell = CHAR_CELL * s;
  const canvas = scene.textures.createCanvas(key, cell, cell);
  if (!canvas) return key;
  for (const d of CHAR_DIRS) for (const f of CHAR_FRAMES) canvas.add(charFrameName(d, f), 0, 0, 0, cell, cell);
  canvas.refresh();
  return key;
}

/** `blankWhilePending` — 마을 사람 스프라이트: 미리 구운 시트를 싣는 동안 옛 그림 대신 투명 칸(368(2)) */
export function ensureCharSheet(scene: Phaser.Scene, cfg: CharConfig, scale = CHAR_SCALE, blankWhilePending = false): string {
  const s = Math.max(1, Math.round(scale));
  if (voxEnabledFor(cfg)) {
    const full = isPlayerCfg(cfg);   // 359 — 주인공은 8방향 온 시트(미리 구운 파일은 마을 사람 칸만)
    const vkey = voxSheetKey(cfg), vs = voxSheetNow(vkey, full);
    if (vs) { const k = ensureVoxTexture(scene, vkey, vs, s, cfg); if (k) return k; }
    else {
      void requestVoxSheet(cfg, full);   // 굽는 동안은 투명 칸 — 끝나면 `onVoxSheetReady`로 스프라이트가 갈아입는다
      // 362(2) 주인공은 직전 복셀 모습을 그대로 둔다(옛 2D 그림으로 번쩍 돌아가지 않게)
      const prev = full ? lastPlayerVoxFor(scene, cfg, s) : null;
      if (prev) return prev;
      // 380(2) 주인공도 굽는 동안은 투명 칸 + 머리 위 준비 중 점(`CharacterSprite`) — 사용자 리포트 「항상 보이는 부분이 '이전 캐릭터'」.
      // 옛 2D 그림은 굽기가 실패했을 때(워커를 못 띄움)만 선다.
      if (blankWhilePending && !voxSheetFailed(vkey)) return ensureBlankCharTexture(scene, s);
    }
  }
  const baseKey = `chr_${shortHash(charCfgKey(cfg))}_${s}`;
  const reusable = textureKeyFor(scene, baseKey, charFrameName('down', 0));
  if (reusable) return reusable;
  const key = freshTextureKey(scene, baseKey);

  const sheet = renderCharSheet(cfg);
  const w = sheet.w * s;
  const h = sheet.h * s;
  let canvas: Phaser.Textures.CanvasTexture | null = null;
  try { canvas = scene.textures.createCanvas(key, w, h); } catch { return '__DEFAULT'; }
  if (!canvas) return '__DEFAULT';
  const ctx = canvasContextOf(canvas);
  if (!ctx) { destroyCanvasTexture(canvas); return '__DEFAULT'; }
  try { ctx.clearRect(0, 0, w, h); } catch { destroyCanvasTexture(canvas); return '__DEFAULT'; }

  // 정수 배율 확대 — 보간 없이 블록으로 찍는다
  try {
    const img = ctx.createImageData(sheet.w, sheet.h);
    img.data.set(voxRecolor(sheet.data, cfg));   // 351 ② 옷 색 = 팔레트 교체
    const umb = umbrellaOf(cfg);   // 359(5) 우산 갓 — 칸 그림의 단계 픽셀을 우산 색으로
    if (umb) paintUmbrella(img.data, sheet.w, sheet.h, VOX_CELL, Math.round(sheet.h / VOX_DIRS.length), umb.color, umb.clear);
    if (cfg.outfit.held === 'rod') takeRodTips(img.data, sheet.w, sheet.h, VOX_CELL, Math.round(sheet.h / VOX_DIRS.length));   // 361 대 끝 표시를 불투명으로
    if (s === 1) {
      ctx.putImageData(img, 0, 0);
    } else {
      const tmp = document.createElement('canvas');
      tmp.width = sheet.w; tmp.height = sheet.h;
      const tctx = tmp.getContext('2d');
      if (!tctx) { destroyCanvasTexture(canvas); return '__DEFAULT'; }
      tctx.putImageData(img, 0, 0);
      ctx.imageSmoothingEnabled = false;
      ctx.drawImage(tmp, 0, 0, sheet.w, sheet.h, 0, 0, w, h);
    }
  } catch {
    destroyCanvasTexture(canvas);
    return '__DEFAULT';
  }

  const cell = CHAR_CELL * s;
  try {
    CHAR_DIRS.forEach((d, r) => {
      CHAR_FRAMES.forEach((f, c) => {
        canvas!.add(charFrameName(d, f), 0, c * cell, r * cell, cell, cell);
      });
    });
  } catch {
    destroyCanvasTexture(canvas);
    return '__DEFAULT';
  }
  if (!refreshCanvasTexture(canvas, `캐릭터 시트 ${key}`)) {
    destroyCanvasTexture(canvas);
    return '__DEFAULT';
  }
  generatedKeys.set(baseKey, key);
  return key;
}

/**
 * 얼굴 초상 텍스처 — **초상 전용 격자로 다시 그린다** (152차 · 사용자 지시).
 *
 * 150차는 게임 시트의 얼굴 창(16x16)을 잘라 NEAREST로 키웠다. 그 격자의 실제 얼굴은
 * 가로 10 · 세로 9줄뿐이라 아무리 키워도 눈은 사각형 두 개고 코는 없었다 —
 * 사용자 지적("단순 확대가 아니라 픽셀 단위와 그래픽 퀄리티를 높여야 함") 그대로다.
 * 이제 core `renderFacePortrait`가 **같은 `CharConfig`로 32x32 초상을 새로 그린다**:
 * 흰자·홍채·동공·하이라이트가 각자 화소를 갖고, 코·인중·입술·귀·턱 그늘·수염결·앞머리 술이 생긴다.
 *
 * ⚠ 배율은 정수(AGENTS §8). `scale`은 **호출부가 원하는 표시 크기**(px)를 기준으로 받는다 —
 *   구 시그니처(16px 창 기준 배율)를 그대로 쓰면 초상이 두 배로 커지므로 창 크기로 환산한다.
 */
export function ensureFacePortrait(scene: Phaser.Scene, cfg: CharConfig, scale = 10, who?: string): string {
  // 267차 — 그림(Gemini) 초상이 있으면 그것부터(`ui/FacePhoto.ts` — 인물 id · 주인공은 옵션에 맞춰 팔레트 치환). 없으면 아래 절차 초상
  if (who) { const photo = photoPortraitKey(scene, who, cfg); if (photo) return photo; }
  // 구 호출부는 "16 아트 px x scale"을 기대했다 — 같은 표시 크기를 유지하도록 32 격자 배율로 환산
  const s = Math.max(1, Math.round((16 * Math.max(1, scale)) / PORTRAIT_CELL));
  const baseKey = `face2_${shortHash(charCfgKey(cfg))}_${s}`;
  const reusable = textureKeyFor(scene, baseKey, '__BASE');
  if (reusable) return reusable;
  const key = freshTextureKey(scene, baseKey);

  const art = renderFacePortrait(cfg);
  let canvas: Phaser.Textures.CanvasTexture | null = null;
  try { canvas = scene.textures.createCanvas(key, art.w * s, art.h * s); } catch { return '__DEFAULT'; }
  if (!canvas) return '__DEFAULT';
  const ctx = canvasContextOf(canvas);
  if (!ctx) { destroyCanvasTexture(canvas); return '__DEFAULT'; }
  try { ctx.clearRect(0, 0, art.w * s, art.h * s); } catch { destroyCanvasTexture(canvas); return '__DEFAULT'; }

  try {
    const img = ctx.createImageData(art.w, art.h);
    img.data.set(art.rgba);
    const tmp = document.createElement('canvas');
    tmp.width = art.w; tmp.height = art.h;
    const tctx = tmp.getContext('2d');
    if (!tctx) { destroyCanvasTexture(canvas); return '__DEFAULT'; }
    tctx.putImageData(img, 0, 0);
    ctx.imageSmoothingEnabled = false;
    ctx.drawImage(tmp, 0, 0, art.w, art.h, 0, 0, art.w * s, art.h * s);
  } catch {
    destroyCanvasTexture(canvas);
    return '__DEFAULT';
  }
  if (!refreshCanvasTexture(canvas, `초상 텍스처 ${key}`)) {
    destroyCanvasTexture(canvas);
    return '__DEFAULT';
  }
  generatedKeys.set(baseKey, key);
  return key;
}

/**
 * 탑다운 필드용 캐릭터 스프라이트 래퍼.
 * 씬은 `setDir` / `update(dt, moving)`만 호출하면 되고, 장비가 바뀌면 `setConfig`.
 */
/** 359(5) 살아 있는 사람 그림(빗방울 · 화면 안 사람만 훑는다) */
const LIVE = new Set<Phaser.GameObjects.Image>();
export function liveCharacterImages(): ReadonlySet<Phaser.GameObjects.Image> { return LIVE; }

/**
 * 409(9) 발 박자 — 한 바퀴(두 걸음)에 몸이 가는 거리(px) = 그림의 보폭. 걷기는 다리 26°(마을 사람) · 34°(주인공 성큼걸음), 달리기는 뜨는 거리까지.
 * 박자 배수 = 실제 빠르기 ÷ 그림의 빠르기. 느리면 그대로 맞추고(물속 · 무거운 짐), 빠르면 다리가 헛바퀴 돌지 않게 `KNEE`부터 눌러 받는다
 * (지도는 5m를 64px로 줄여 놓아 주인공의 빠르기를 발이 다 따라갈 수는 없다).
 */
const GAIT_PX = { walk: 26, stride: 34, run: 52 };
const PACE_KNEE = { walk: 1.3, run: 1.6 };
export function gaitPace(pxPerSec: number, cyclePx: number, cycleMs: number, knee: number): number {
  const r = (pxPerSec * cycleMs) / 1000 / cyclePx;
  return r <= knee ? r : knee * Math.pow(r / knee, 0.1);
}
/** 자전거 — 페달 한 바퀴에 가는 거리(바퀴 둘레 × 기어 2.5) · 다리가 낼 수 있는 가장 빠른 박자(초당 바퀴) */
const PEDAL_PX = 88, PEDAL_MAX = 1.9;

export class CharacterSprite {
  readonly image: Phaser.GameObjects.Image;
  private cfg: CharConfig;
  private texKey: string;
  private dir: CharDir = 'down';
  private phase = 0;
  private timer = 0;
  private readonly scene: Phaser.Scene;
  private readonly scale: number;

  constructor(scene: Phaser.Scene, x: number, y: number, cfg: CharConfig, scale = CHAR_SCALE) {
    this.scene = scene;
    this.cfg = cfg;
    this.scale = scale;
    this.texKey = ensureCharSheet(scene, cfg, scale, true);
    this.image = scene.add.image(x, y, this.texKey, charFrameName('down', 0)).setOrigin(0.5, 1);
    LIVE.add(this.image);
    this.image.once(Phaser.GameObjects.Events.DESTROY, () => LIVE.delete(this.image));
    // 351차 — 복셀 시트가 다 구워지면 갈아입는다
    this.offVox = onVoxSheetReady((k) => { if (this.image.active && k === voxSheetKey(this.cfg)) this.setConfig(this.cfg); });
    this.image.once(Phaser.GameObjects.Events.DESTROY, () => this.syncPendingDots(true));
    this.syncPendingDots();
  }
  private offVox: () => void;
  /** 380(2) — 주인공 시트를 굽는 동안(투명 칸) 머리 위에 도는 점 셋. 다 구워지면 지운다 */
  private pendingDots: Phaser.GameObjects.Graphics | null = null;
  private readonly onPendingTick = (): void => {
    const g = this.pendingDots;
    if (!g) return;
    const img = this.image;
    g.setVisible(img.visible).setPosition(Math.round(img.x), Math.round(img.y - this.bodyHeight - 10)).setDepth(img.depth + 1);
    const lit = Math.floor(this.scene.time.now / 260) % 3;
    g.clear();
    for (let i = 0; i < 3; i++) {
      const x = (i - 1) * 6;
      g.fillStyle(0xffffff, 1).fillRect(x - 2, -2, 5, 5);   // 흰 테(R14 — 바탕 상자 없이)
      g.fillStyle(i === lit ? 0x1a1c22 : 0x6b7280, 1).fillRect(x - 1, -1, 3, 3);
    }
  };
  private syncPendingDots(destroyed = false): void {
    const want = !destroyed && this.texKey.startsWith('chr_blank_') && isPlayerCfg(this.cfg);
    if (want && !this.pendingDots) {
      this.pendingDots = this.scene.add.graphics();
      this.scene.events.on(Phaser.Scenes.Events.POST_UPDATE, this.onPendingTick);
      this.onPendingTick();
    } else if (!want && this.pendingDots) {
      this.scene.events.off(Phaser.Scenes.Events.POST_UPDATE, this.onPendingTick);
      this.pendingDots.destroy();
      this.pendingDots = null;
    }
  }
  /** 351차 — 8방향 행(VOX_DIRS 차례) · 숨쉬기 대기 */
  private row = 0;
  private idleI = 0;
  private idleT = 0;

  /** 351차 — 이동 벡터로 8방향(대각선 걸음 = 대각선 그림). 멈춰 있으면 그대로 */
  setFacing8(vx: number, vy: number): void {
    if (vx === 0 && vy === 0) return;
    const deg = (Math.atan2(vx, vy) * 180) / Math.PI;
    const row = ((Math.round(deg / 45) % 8) + 8) % 8;
    if (row !== this.row) { this.row = row; this.applyFrame(); }
  }

  /** 셀 하단 ~ 발바닥 사이 여백(px). 원점이 (0.5,1)이므로 배치 y에 **더해야** 발이 지면에 닿는다. */
  get footPad(): number { return (CHAR_CELL - 1 - CHAR_FOOT_Y) * this.scale; }
  /** 몸 높이(px) — 그림자 크기·충돌 계산용 */
  get bodyHeight(): number { return (CHAR_FOOT_Y - 2) * this.scale; }

  setConfig(cfg: CharConfig): void {
    this.cfg = cfg;
    if (this.riding) { this.riding = false; this.image.setOrigin(0.5, 1); }   // 옷을 갈아입으면 그 옷의 자전거 시트로 다시 탄다
    this.texKey = ensureCharSheet(this.scene, cfg, this.scale, true);
    this.image.setTexture(this.texKey, charFrameName(this.dir, 0));
    this.applyFrame();
    this.syncPendingDots();
  }

  getConfig(): CharConfig { return this.cfg; }

  /** 286차 — 지금 보는 쪽(대화 무대 · 입가 담배 자리) */
  get facing(): CharDir { return this.dir; }

  setDir(dir: CharDir): void {
    // 351차 — 8방향 행이 그 방향을 품고 있으면(대각선 걷기 중 4방향 값) 그대로 둔다
    const want = ROW4[dir], diff = Math.min((this.row - want + 8) % 8, (want - this.row + 8) % 8);
    if (diff > 1) this.row = want;
    if (this.dir === dir) return;
    this.dir = dir;
    if (diff > 1 || !isVoxTexture(this.texKey)) this.applyFrame();
  }

  /**
   * `dtMs` = 경과 ms · `moving` = 이동 중 여부 ·
   * `running` = 달리는 중(345차 — 달리기 그림).
   * 발 박자는 부르는 쪽이 정하지 않는다 — **이 그림이 실제로 옮겨 간 거리**로 잰다(409(9) — 물속 · 짐 · 기술 · 인물 걸음이 저절로 맞는다).
   */
  update(dtMs: number, moving: boolean, running = false): void {
    this.measure(dtMs, moving);
    if (this.riding) { this.stepRide(dtMs, moving); return; }
    running &&= moving;
    if (running !== this.running) { this.running = running; if (moving) this.applyFrame(); }
    if (this.walking !== moving) {
      this.walking = moving;
      this.phase = 0;
      this.timer = 0;
      this.applyFrame();
      if (!moving) return;
    }
    const vox = isVoxTexture(this.texKey);
    if (!moving) {
      // 351차 — 복셀은 서 있을 때 숨을 쉰다(대기 넷 · 300ms)
      if (vox && this.pose === null) {
        this.idleT += dtMs;
        if (this.idleT >= 300) { this.idleT = 0; this.idleI = (this.idleI + 1) % VOX_SEQ.idle[1]; this.applyFrame(); }
      }
      return;
    }
    // 복셀 걷기 · 달리기는 12장 — 한 바퀴 시간은 옛 네 장과 같게(장마다 짧게)
    const cycleMs = CHAR_WALK_MS * 4, still = this.speed < 4;   // 자리는 그대로인데 걷는 그림(미리보기 · 벽을 밀 때)은 제 박자로
    const pace = still ? 1 : gaitPace(this.speed / this.scale, running ? GAIT_PX.run : isPlayerCfg(this.cfg) ? GAIT_PX.stride : GAIT_PX.walk, cycleMs, running ? PACE_KNEE.run : PACE_KNEE.walk);
    const step = cycleMs / (vox ? VOX_STEP_N : WALK_SEQ.length) / Math.max(0.3, pace);
    this.timer += dtMs;
    while (this.timer >= step) {
      this.timer -= step;
      this.phase = (this.phase + 1) % (vox ? VOX_STEP_N : WALK_SEQ.length);
      this.applyFrame();
    }
  }

  /** 409(9) 그림이 옮겨 간 빠르기(px/s) — 120ms로 고르게. 순간 이동(문 · 컷씬)은 세지 않는다 */
  private speed = 0;
  private atX = NaN;
  private atY = NaN;
  private measure(dtMs: number, moving: boolean): void {
    const { x, y } = this.image, d = Math.hypot(x - this.atX, y - this.atY);
    this.atX = x; this.atY = y;
    if (dtMs <= 0) return;
    const v = (d / dtMs) * 1000;
    if (!moving) this.speed = 0;
    else if (v < 1200) this.speed += (v - this.speed) * (this.speed === 0 ? 1 : Math.min(1, dtMs / 120));
  }

  /** 409(9) 자전거를 탄 그림 — 다리가 페달을 밟고 바퀴가 구른 만큼 돈다. 시트가 아직이면(굽는 중 · 실패) 걷는 그림 */
  private riding = false;
  private ridePhase = 0;
  get isRiding(): boolean { return this.riding; }
  setRiding(on: boolean): void {
    const key = on ? ensureRideTexture(this.scene, this.cfg, this.scale) : null;
    if (key) {
      this.riding = true;
      // 칸 아래가 발 줄보다 VOX_RIDE.down줄 더 있다 — 배치 자리(발)는 그대로 두고 원점만 올린다
      this.image.setTexture(key, voxFrameName(this.row, Math.floor(this.ridePhase) % VOX_RIDE.frames)).setOrigin(0.5, 1 - VOX_RIDE.down / VOX_RIDE.h);
    } else if (this.riding) {
      this.riding = false;
      this.image.setOrigin(0.5, 1);
      this.applyFrame();
    }
  }
  private stepRide(dtMs: number, moving: boolean): void {
    if (moving) this.ridePhase = (this.ridePhase + Math.min(PEDAL_MAX, this.speed / this.scale / PEDAL_PX) * VOX_RIDE.frames * dtMs / 1000) % VOX_RIDE.frames;
    this.image.setFrame(voxFrameName(this.row, Math.floor(this.ridePhase) % VOX_RIDE.frames));
  }

  private walking = false;
  private running = false;
  /** 345차 — 멈춰 있을 때 보일 자세(앉기 · 낚시 동작). null = 대기 */
  private pose: CharFrame | null = null;

  /** 345차 — 자세 고정(앉기 `CHAR_SIT` · 낚시 `CHAR_FISH.*`). 움직이면 걷기가 먼저다. null = 풀기 */
  setPose(frame: CharFrame | null): void {
    if (this.pose === frame) return;
    this.pose = frame;
    this.applyFrame();
  }

  get currentPose(): CharFrame | null { return this.pose; }

  /** 371 던지기 · 371(2) 감기 자세 칸(시트 열 — `VOX_SEQ.cast` · `VOX_SEQ.crank`). 복셀 온 시트에만 있다 — 없으면 `setPose`의 낚시 자세. null = 풀기 */
  private castCol: number | null = null;
  setCastCol(i: number | null): void {
    if (this.castCol === i) return;
    this.castCol = i;
    this.applyFrame();
  }

  private applyFrame(): void {
    if (this.riding) return;
    if (isVoxTexture(this.texKey)) {
      const cc = this.castCol !== null && !this.walking ? this.castCol : -1;
      const col = cc >= 0 && this.image.scene.textures.get(this.texKey).has(voxFrameName(this.row, cc)) ? cc
        : this.walking ? (this.running ? VOX_SEQ.run[0] : VOX_SEQ.walk[0]) + (this.phase % VOX_STEP_N)
        : this.pose !== null ? COL_OF_LEGACY[this.pose]! : VOX_SEQ.idle[0] + this.idleI;
      this.image.setTexture(this.texKey, voxFrameName(this.row, col));
      return;
    }
    const f: CharFrame = this.walking ? (this.running ? CHAR_RUN_SEQ[this.phase % CHAR_RUN_SEQ.length] : WALK_SEQ[this.phase % WALK_SEQ.length]) : (this.pose ?? 0);
    this.image.setTexture(this.texKey, charFrameName(this.dir, f));
  }

  destroy(): void { this.offVox(); this.image.destroy(); }
}

/** 이동 벡터 → 방향 (기존 씬의 4방향 규약과 동일) */
export function dirFromVelocity(vx: number, vy: number, fallback: CharDir = 'down'): CharDir {
  if (vx === 0 && vy === 0) return fallback;
  if (Math.abs(vx) > Math.abs(vy)) return vx > 0 ? 'right' : 'left';
  return vy > 0 ? 'down' : 'up';
}
