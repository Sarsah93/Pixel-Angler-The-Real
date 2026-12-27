/**
 * @file VoxSheets.ts
 * @description 351차 — 복셀 캐릭터 시트 보관소: 메모리 → 브라우저 저장(IndexedDB) → 웹 워커 굽기
 *
 * 사용자 결정(351): 주인공은 「게임 안에서 굽기 + 저장」 — 한 번 구운 시트는 브라우저에 남아 다음 실행부터 즉시 뜬다.
 * 키 = 그림 판(`VOX_VER`) + 설정 해시 — 그리기 코드를 바꾸면 판을 올려 옛 시트를 버린다.
 * 굽기가 끝나면 `onVoxSheetReady`로 알린다(스프라이트가 옛 코드 그림에서 갈아입는다).
 */
import type { CharConfig } from '@tra/core';
import { VOX_CELL, VOX_COLS, voxShapeKey } from './VoxChar.js';
import { VOX_CHAR_FILES } from '../data/VoxCharManifest.js';
import { DEPTH_EMPTY, DEPTH_Q } from './depth.js';

/** 그림 판 — `vox/` 그리기 코드 · 자세 · 옷 모형을 바꾸면 올린다 */
export const VOX_VER = 'vx359a';   // 359a — 수염 · 눈썹 · 머리띠 · 두건 띠 무늬 · 앞머리 길이 · 머리 모양 12   // e — 모자 · 머리카락과 살의 경계선 · 챙 그늘 · 모자 쓰면 앞머리 숨김(353)   // d — 정면 · 대각선 눈 · 살 도장 다시(353 사용자 코드)   // c — 걷기 · 달리기 12장   // b — 옷 · 장비 모형 · 옷 색은 팔레트 교체(키에서 옷 색을 뺐다)

/** `lite` = 미리 구운 파일(359 — 마을 사람이 쓰는 4방향 걷기 · 앉기 · 낚시 칸만 담았다). 주인공은 온 시트를 따로 굽는다 */
/** `depth` = 370(2) 깊이 지도(시트와 같은 크기 · `depth.ts` 약속) — 옛 저장분 · 미리 구운 파일에는 없다 */
/**
 * 371(3) 브라우저에 저장한 온 시트(주인공 · 캐릭터 만들기)의 그림 판 — 자세 · 깊이 약속이 바뀌면 1 올린다.
 * `VOX_VER`(시트 키 · 미리 구운 마을 사람 파일 이름)와 따로다 — 마을 사람 파일은 굽기 도구로 다시 굽는다.
 *  1 = 371(3) 쥔 손 실제 깊이 · 감기 팔 IK
 */
export const VOX_SHEET_REV = 3;   // 409(9) 성큼걸음 · 달리기 발 · 던지기 뒷발 · 당기기 자세   // 2 = 371(5) 세워 든 낚싯대 — 머리가 대 아래쪽을 가림
export interface VoxSheet { w: number; h: number; data: Uint8ClampedArray; lite?: boolean; depth?: Int16Array }

function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
/** 시트 키 = 판 + 모양(옷 색 제외) — 옷 색만 바꾸면 다시 굽지 않는다 */
export function voxSheetKey(cfg: CharConfig): string { return `${VOX_VER}_${hash(voxShapeKey(cfg))}`; }

const mem = new Map<string, VoxSheet>();
const pending = new Map<string, Promise<VoxSheet | null>>();
const listeners = new Set<(key: string) => void>();
const progress = new Map<string, number>();
/** 368(2) — 싣기 · 굽기에 실패한 키(옛 코드 그림으로 돌아간다 — 투명 대기에 갇히지 않게) */
const failed = new Set<string>();
export function voxSheetFailed(key: string): boolean { return failed.has(key); }

/** 구운 시트가 메모리에 있으면 그것 */
export function voxSheetNow(key: string, full = false): VoxSheet | null { const s = mem.get(key); return s && (!full || !s.lite) ? s : null; }
/** 굽는 중이면 0 ~ 1 */
export function voxSheetProgress(key: string): number | null { return progress.get(key) ?? null; }
/** 굽기가 끝날 때마다(키) — 돌려받은 함수로 끊는다 */
export function onVoxSheetReady(fn: (key: string) => void): () => void { listeners.add(fn); return () => listeners.delete(fn); }

// ── 브라우저 저장(IndexedDB) — 실패해도 굽기는 된다(사생활 보호 창 등) ──
const DB = 'tra-vox', STORE = 'sheets';
let dbP: Promise<IDBDatabase | null> | null = null;
function db(): Promise<IDBDatabase | null> {
  dbP ??= new Promise((res) => {
    try {
      const rq = indexedDB.open(DB, 1);
      rq.onupgradeneeded = () => { rq.result.createObjectStore(STORE); };
      rq.onsuccess = () => res(rq.result);
      rq.onerror = () => res(null);
    } catch { res(null); }
  });
  return dbP;
}
async function idbGet(key: string): Promise<VoxSheet | null> {
  const d = await db(); if (!d) return null;
  return new Promise((res) => {
    try {
      const rq = d.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      rq.onsuccess = () => {
        const v = rq.result as { w: number; h: number; data: ArrayBuffer; depth?: ArrayBuffer; rev?: number } | undefined;
        // 371(3) 그림 판(`VOX_SHEET_REV`)이 다른 저장분은 버리고 다시 굽는다 — 자세 · 깊이만 바뀌어 키 · 폭이 그대로일 때
        res(v && (v.rev ?? 0) === VOX_SHEET_REV ? { w: v.w, h: v.h, data: new Uint8ClampedArray(v.data), ...(v.depth ? { depth: new Int16Array(v.depth) } : {}) } : null);
      };
      rq.onerror = () => res(null);
    } catch { res(null); }
  });
}
async function idbPut(key: string, s: VoxSheet): Promise<void> {
  const d = await db(); if (!d) return;
  try { d.transaction(STORE, 'readwrite').objectStore(STORE).put({ w: s.w, h: s.h, rev: VOX_SHEET_REV, data: s.data.buffer.slice(0), ...(s.depth ? { depth: s.depth.buffer.slice(0) } : {}) }, key); } catch { /* 저장 못 해도 이번 판은 메모리로 */ }
}

// ── 웹 워커 — 하나를 돌려 쓴다(차례대로) ──
let worker: Worker | null = null, seq = 0;
const waiting = new Map<number, { key: string; done: (s: VoxSheet | null) => void }>();
function getWorker(): Worker | null {
  if (worker) return worker;
  try { worker = new Worker(new URL('./voxWorker.ts', import.meta.url), { type: 'module' }); } catch { return null; }
  worker.onmessage = (e: MessageEvent<{ id: number; progress?: number; w?: number; h?: number; data?: Uint8ClampedArray; depth?: Int16Array; error?: string }>) => {
    const m = e.data, job = waiting.get(m.id);
    if (!job) return;
    if (m.progress !== undefined) { progress.set(job.key, m.progress); return; }
    waiting.delete(m.id); progress.delete(job.key);
    job.done(m.data && m.w && m.h ? { w: m.w, h: m.h, data: m.data, ...(m.depth ? { depth: m.depth } : {}) } : null);
  };
  return worker;
}

/** 358 — 미리 구운 인물 · 행인 시트가 있는 키인가(`public/chars/<키>.png` — `tools/bake_vox_chars.mjs`) */
export function voxPrebaked(key: string): boolean { return VOX_CHAR_FILES.has(key); }
/** 358 — 미리 구운 시트 파일을 읽어 픽셀로(상대 경로 — gh-pages 하위 경로에서도) */
async function loadPrebaked(key: string): Promise<VoxSheet | null> {
  try {
    const res = await fetch(`chars/${key}.png`);
    if (!res.ok) return null;
    const bmp = await createImageBitmap(await res.blob(), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
    const cv = document.createElement('canvas'); cv.width = bmp.width; cv.height = bmp.height;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    if (!ctx) return null;
    ctx.drawImage(bmp, 0, 0);
    const data = ctx.getImageData(0, 0, bmp.width, bmp.height).data;
    bmp.close();
    return { w: cv.width, h: cv.height, data, lite: true };
  } catch { return null; }
}

/** 시트를 (없으면) 굽는다 — 메모리 → 미리 구운 파일(358) → 저장소 → 워커. 이미 굽는 중이면 같은 약속 */
export function requestVoxSheet(cfg: CharConfig, full = false): Promise<VoxSheet | null> {
  const key = voxSheetKey(cfg);
  const hit = voxSheetNow(key, full);
  if (hit) return Promise.resolve(hit);
  const pkey = full ? key + '#full' : key;
  let p = pending.get(pkey);
  if (p) return p;
  // 359 — 미리 구운 파일은 마을 사람 칸만 있다. 온 시트(주인공 · 캐릭터 만들기)는 저장소 → 워커
  const usePre = voxPrebaked(key) && !full;
  p = (async () => {
    let s = usePre ? await loadPrebaked(key) : await idbGet(key);
    // 371 — 열이 늘기 전에 저장한 온 시트(던지기 칸이 없다)는 다시 굽는다(그림 판은 그대로 — 미리 구운 마을 사람 파일을 지키려고)
    if (s && !usePre && s.w < VOX_CELL * VOX_COLS.length) s = null;
    if (!s && !usePre) {
      const w = getWorker();
      if (!w) return null;
      progress.set(key, 0);
      s = await new Promise<VoxSheet | null>((done) => { const id = ++seq; waiting.set(id, { key, done }); w.postMessage({ id, cfg }); });
      if (s) void idbPut(key, s);
    }
    if (s) mem.set(key, s); else failed.add(key);
    if (s && !s.lite && !s.depth) bakeDepthLater(key, cfg);   // 370(2) 깊이 지도 없이 저장된 옛 시트 — 화면 밖에서 다시 구워 깊이만 붙인다
    for (const fn of listeners) fn(key);   // 368(2) 실패도 알린다 — 투명 대기 중인 사람이 옛 그림으로 선다
    pending.delete(pkey);
    return s;
  })();
  pending.set(pkey, p);
  return p;
}

/** 409(9) 자전거 탄 시트(8방향 × 페달 여덟 장 — `VoxChar.renderVoxRide`) — 저장소 → 워커. 실패하면 null(걷는 그림으로 탄다) */
const rides = new Map<string, VoxSheet>();
const ridePending = new Set<string>();
export function voxRideNow(cfg: CharConfig): VoxSheet | null {
  const key = voxSheetKey(cfg) + '_ride';
  const hit = rides.get(key);
  if (hit) return hit;
  if (ridePending.has(key)) return null;
  ridePending.add(key);
  void (async () => {
    let s = await idbGet(key);
    if (!s) {
      const w = getWorker();
      if (!w) return;
      s = await new Promise<VoxSheet | null>((done) => { const id = ++seq; waiting.set(id, { key, done }); w.postMessage({ id, cfg, ride: true }); });
      if (s) void idbPut(key, s);
    }
    if (s) { rides.set(key, s); ridePending.delete(key); }
  })();
  return null;
}

/**
 * 370(2) — 깊이 지도가 없는 시트(371 이전 브라우저 저장분)에 깊이만 붙인다. 그림은 그대로(같은 모양 · 같은 판)이라 바꿔 끼우지 않는다.
 * 굽는 동안(5 ~ 8초) 목줄은 사람 몸에 가려지지 않는다 — 개 그림에만.
 */
const depthPending = new Set<string>();
function bakeDepthLater(key: string, cfg: CharConfig): void {
  if (depthPending.has(key)) return;
  const w = getWorker();
  if (!w) return;
  depthPending.add(key);
  void new Promise<VoxSheet | null>((done) => { const id = ++seq; waiting.set(id, { key: key + '#d', done }); w.postMessage({ id, cfg }); }).then((fresh) => {   // 진행 막대는 따로 키(그림은 이미 떠 있다)
    depthPending.delete(key);
    const cur = mem.get(key);
    if (!fresh?.depth || !cur || cur.lite || cur.w !== fresh.w || cur.h !== fresh.h) return;
    cur.depth = fresh.depth;
    void idbPut(key, cur);
  });
}

/** 370(2) 시트 픽셀(x, y)의 깊이(`depth.ts` 약속 · 칸 윗줄 = 땅 y 0) — 빈 칸 · 깊이 없음이면 null */
export function voxDepthAt(key: string, x: number, y: number): number | null {
  const s = mem.get(key);
  if (!s?.depth || x < 0 || y < 0 || x >= s.w || y >= s.h) return null;
  const q = s.depth[y * s.w + x]!;
  return q === DEPTH_EMPTY ? null : q / DEPTH_Q;
}

// dev 하네스 — 같은 모듈 인스턴스로 시트를 굽고 볼 수 있게(배포본에는 없다)
if (import.meta.env.DEV) (globalThis as unknown as { __VOX?: unknown }).__VOX = { request: requestVoxSheet, now: voxSheetNow, key: voxSheetKey, prebaked: voxPrebaked };
