/**
 * @file PetSheets.ts
 * @description 364차 — 반려동물 복셀 시트 보관소: 메모리 → 브라우저 저장(IndexedDB) → 웹 워커 굽기 → Phaser 텍스처
 *
 * 사람 복셀(`VoxSheets.ts`)과 같은 방식 — 한 번 구운 시트(품종 × 성장 단계)는 브라우저에 남아 다음 실행부터 즉시 뜬다.
 * 키 = 그림 판(`PET_VOX_VER`) + 품종 + 성장 단계. 텍스처 프레임 이름 = `p<행>_<열>`(행 = 8방향 · 열 = 자세 칸).
 */
import Phaser from 'phaser';
import type { PetBreedId, PetGrowth, PetWalkGear } from '@tra/core';
import { PET_CELL, PET_COLS, PET_DIRS, petSheetKey, renderPetSheet } from './VoxPet.js';
import { DEPTH_EMPTY, DEPTH_Q } from './depth.js';
import { canvasContextOf, destroyCanvasTexture, refreshCanvasTexture } from '../ui/CanvasTextureGuard.js';

/** `depth` = 370(2) 깊이 지도(시트와 같은 크기 · `VoxPet` DEPTH_* 약속) — 옛 저장분에는 없다 */
export interface PetSheet { w: number; h: number; data: Uint8ClampedArray; depth?: Int16Array }

const mem = new Map<string, PetSheet>();
const pending = new Map<string, Promise<PetSheet | null>>();
const listeners = new Set<(key: string) => void>();

export function petSheetNow(key: string): PetSheet | null { return mem.get(key) ?? null; }
export function onPetSheetReady(fn: (key: string) => void): () => void { listeners.add(fn); return () => listeners.delete(fn); }

// ── 브라우저 저장 — 사람 복셀과 같은 DB의 따로 든 상자 ──
const DB = 'tra-pet', STORE = 'sheets';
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
async function idbGet(key: string): Promise<PetSheet | null> {
  const d = await db(); if (!d) return null;
  return new Promise((res) => {
    try {
      const rq = d.transaction(STORE, 'readonly').objectStore(STORE).get(key);
      rq.onsuccess = () => {
        const v = rq.result as { w: number; h: number; data: ArrayBuffer; depth?: ArrayBuffer } | undefined;
        res(v ? { w: v.w, h: v.h, data: new Uint8ClampedArray(v.data), ...(v.depth ? { depth: new Int16Array(v.depth) } : {}) } : null);
      };
      rq.onerror = () => res(null);
    } catch { res(null); }
  });
}
async function idbPut(key: string, s: PetSheet): Promise<void> {
  const d = await db(); if (!d) return;
  try { d.transaction(STORE, 'readwrite').objectStore(STORE).put({ w: s.w, h: s.h, data: s.data.buffer.slice(0), ...(s.depth ? { depth: s.depth.buffer.slice(0) } : {}) }, key); } catch { /* 이번 판은 메모리로 */ }
}

let worker: Worker | null = null, seq = 0;
const waiting = new Map<number, (s: PetSheet | null) => void>();
function getWorker(): Worker | null {
  if (worker) return worker;
  try { worker = new Worker(new URL('./petWorker.ts', import.meta.url), { type: 'module' }); } catch { return null; }
  worker.onmessage = (e: MessageEvent<{ id: number; w?: number; h?: number; data?: Uint8ClampedArray; depth?: Int16Array }>) => {
    const m = e.data, done = waiting.get(m.id);
    if (!done) return;
    waiting.delete(m.id);
    done(m.data && m.w && m.h ? { w: m.w, h: m.h, data: m.data, ...(m.depth ? { depth: m.depth } : {}) } : null);
  };
  return worker;
}

/** 시트를 (없으면) 굽는다 — 메모리 → 저장소 → 워커(워커가 없으면 이 자리에서) */
export function requestPetSheet(breedId: PetBreedId, growth: PetGrowth, gear: PetWalkGear = 'collar'): Promise<PetSheet | null> {
  const key = petSheetKey(breedId, growth, gear);
  const hit = mem.get(key);
  if (hit) return Promise.resolve(hit);
  let p = pending.get(key);
  if (p) return p;
  p = (async () => {
    let s = await idbGet(key);
    if (!s) {
      const w = getWorker();
      s = w
        ? await new Promise<PetSheet | null>((done) => { const id = ++seq; waiting.set(id, done); w.postMessage({ id, breedId, growth, gear }); })
        : renderPetSheet(breedId, growth, undefined, gear);
      if (s) void idbPut(key, s);
    }
    if (s) { mem.set(key, s); for (const fn of listeners) fn(key); }
    pending.delete(key);
    return s;
  })();
  pending.set(key, p);
  return p;
}

export const petFrameName = (row: number, col: number): string => `p${row}_${col}`;

/**
 * 370(2) 시트 픽셀(x, y)의 깊이(칸 윗줄을 땅 y 0에 둔 값 · px · 클수록 앞) — 빈 칸 · 깊이 없는 시트면 null.
 * 월드 깊이 = 값 + 칸 윗줄 월드 y × `DEPTH_COT`(`vox/depth.ts`).
 */
export function petDepthAt(key: string, x: number, y: number): number | null {
  const s = mem.get(key);
  if (!s?.depth || x < 0 || y < 0 || x >= s.w || y >= s.h) return null;
  const q = s.depth[y * s.w + x]!;
  return q === DEPTH_EMPTY ? null : q / DEPTH_Q;
}

/** 시트가 있으면 Phaser 텍스처(키 = 시트 키)로 — 없으면 굽기를 걸고 null */
export function ensurePetTexture(scene: Phaser.Scene, breedId: PetBreedId, growth: PetGrowth, gear: PetWalkGear = 'collar'): string | null {
  const key = petSheetKey(breedId, growth, gear);
  if (scene.textures.exists(key)) return key;
  const s = mem.get(key);
  if (!s) { void requestPetSheet(breedId, growth, gear); return null; }
  let canvas: Phaser.Textures.CanvasTexture | null = null;
  try { canvas = scene.textures.createCanvas(key, s.w, s.h); } catch { return null; }
  if (!canvas) return null;
  const ctx = canvasContextOf(canvas);
  if (!ctx) { destroyCanvasTexture(canvas); return null; }
  try {
    const img = ctx.createImageData(s.w, s.h);
    img.data.set(s.data);
    ctx.putImageData(img, 0, 0);
    for (let r = 0; r < PET_DIRS.length; r++) for (let c = 0; c < PET_COLS; c++) canvas.add(petFrameName(r, c), 0, c * PET_CELL, r * PET_CELL, PET_CELL, PET_CELL);
  } catch { destroyCanvasTexture(canvas); return null; }
  if (!refreshCanvasTexture(canvas, `반려동물 시트 ${key}`)) { destroyCanvasTexture(canvas); return null; }
  return key;
}

// dev 하네스 — 같은 모듈 인스턴스로 굽고 볼 수 있게(배포본에는 없다)
if (import.meta.env.DEV) (globalThis as unknown as { __PETVOX?: unknown }).__PETVOX = { request: requestPetSheet, now: petSheetNow, key: petSheetKey };
