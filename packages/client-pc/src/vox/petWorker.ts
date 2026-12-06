/**
 * @file petWorker.ts
 * @description 364차 — 반려동물 복셀 시트를 화면 밖에서 굽는 웹 워커(한 장 약 3초)
 * 받는 것 { id, breedId, growth } · 보내는 것 { id, w, h, data }
 */
import type { PetBreedId, PetGrowth } from '@tra/core';
import { renderPetSheet } from './VoxPet.js';

interface WorkerScope { postMessage(msg: unknown, transfer?: Transferable[]): void; onmessage: ((e: MessageEvent<{ id: number; breedId: PetBreedId; growth: PetGrowth }>) => void) | null }
const ctx = self as unknown as WorkerScope;
ctx.onmessage = (e) => {
  const { id, breedId, growth } = e.data;
  try {
    const s = renderPetSheet(breedId, growth);
    ctx.postMessage({ id, w: s.w, h: s.h, data: s.data }, [s.data.buffer]);
  } catch (err) {
    ctx.postMessage({ id, error: String(err) });
  }
};
