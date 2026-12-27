/**
 * @file voxWorker.ts
 * @description 351차 — 복셀 캐릭터 시트를 화면 밖에서 굽는 웹 워커(한 명 5 ~ 8초 — 게임이 멈추지 않게)
 * 받는 것 { id, cfg, ride? } · 보내는 것 { id, progress } 여러 번 → { id, w, h, data, depth }(버퍼를 넘긴다 · depth = 370(2) 깊이 지도)
 */
import type { CharConfig } from '@tra/core';
import { renderVoxRide, renderVoxSheet } from './VoxChar.js';

interface WorkerScope { postMessage(msg: unknown, transfer?: Transferable[]): void; onmessage: ((e: MessageEvent<{ id: number; cfg: CharConfig; ride?: boolean }>) => void) | null }
const ctx = self as unknown as WorkerScope;
ctx.onmessage = (e) => {
  const { id, cfg, ride } = e.data;
  try {
    if (ride) { const r = renderVoxRide(cfg); ctx.postMessage({ id, w: r.w, h: r.h, data: r.data }, [r.data.buffer]); return; }   // 409(9) 자전거 시트
    const sheet = renderVoxSheet(cfg, (n, t) => ctx.postMessage({ id, progress: n / t }), true);
    ctx.postMessage({ id, w: sheet.w, h: sheet.h, data: sheet.data, depth: sheet.depth }, [sheet.data.buffer, sheet.depth.buffer]);   // 370(2) 깊이 지도도
  } catch (err) {
    ctx.postMessage({ id, error: String(err) });
  }
};
