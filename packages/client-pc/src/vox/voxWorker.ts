/**
 * @file voxWorker.ts
 * @description 351차 — 복셀 캐릭터 시트를 화면 밖에서 굽는 웹 워커(한 명 5 ~ 8초 — 게임이 멈추지 않게)
 * 받는 것 { id, cfg } · 보내는 것 { id, progress } 여러 번 → { id, w, h, data, depth }(버퍼를 넘긴다 · depth = 370(2) 깊이 지도)
 */
import type { CharConfig } from '@tra/core';
import { renderVoxSheet } from './VoxChar.js';

interface WorkerScope { postMessage(msg: unknown, transfer?: Transferable[]): void; onmessage: ((e: MessageEvent<{ id: number; cfg: CharConfig }>) => void) | null }
const ctx = self as unknown as WorkerScope;
ctx.onmessage = (e) => {
  const { id, cfg } = e.data;
  try {
    const sheet = renderVoxSheet(cfg, (n, t) => ctx.postMessage({ id, progress: n / t }));
    ctx.postMessage({ id, w: sheet.w, h: sheet.h, data: sheet.data, depth: sheet.depth }, [sheet.data.buffer, sheet.depth.buffer]);   // 370(2) 깊이 지도도
  } catch (err) {
    ctx.postMessage({ id, error: String(err) });
  }
};
