/**
 * 371(6) 릴 드랙 노브 — 마우스 휠로 조이고 푼다(1인칭 · 대를 든 필드).
 *
 * - 값은 장착한 릴 아이템의 `dragNotch`(1 ~ 12)에 저장된다 — 릴마다 따로 · 다음 출조에도 이어진다.
 * - 저장된 칸이 없으면(새 릴 · 옛 세이브) 줄 세기의 30%에 가장 가까운 칸이다(사용자 결정 「권하는 범위 가운데」).
 * - 드랙(kg) = 릴 최대 드랙 × (칸 / 12)² — core `dragKgAtNotch`. 1인칭 줄 풀림(스풀)과 싸움이 이 값 하나를 쓴다.
 * - 릴이 없으면 줄 세기의 30%로 고정(휠은 칸을 바꾸지 않는다).
 */
import {
  DRAG_NOTCHES, DRAG_DEFAULT_LINE_FRAC, DRAG_ADVISED_LINE_FRAC,
  dragKgAtNotch, defaultDragNotch, dragNotchForLineFrac, dragBandOf, type DragBand,
} from '@tra/core';
import { InventoryStore } from './InventoryStore.js';
import { TitleStore } from './TitleStore.js';

/** 지금 줄 세기(kg) — 원줄 · 목줄 중 약한 쪽 × 칭호 배율(1인칭 싸움과 같은 식) */
export function lineCapNowKg(): number {
  return Math.max(0.8, (InventoryStore.lineCapacityKg() ?? 3) * TitleStore.modifiers().lineMult);
}

/** 장착 릴의 노브 칸(1 ~ 12) */
export function reelDragNotch(): number {
  const item = InventoryStore.equippedReel, spec = InventoryStore.reelSpec;
  if (!item || !spec) return 0;
  const n = item.dragNotch;
  return n !== undefined && n >= 1 ? Math.min(DRAG_NOTCHES, Math.round(n)) : defaultDragNotch(spec.maxDragKg, lineCapNowKg());
}

/** 지금 드랙(kg) */
export function reelDragKgNow(): number {
  const spec = InventoryStore.reelSpec;
  if (!spec) return lineCapNowKg() * DRAG_DEFAULT_LINE_FRAC;
  return dragKgAtNotch(spec.maxDragKg, reelDragNotch());
}

/** 휠 한 칸 — +1 조임 · −1 풀림. 바뀌었으면 새 칸, 끝이면 null(릴이 없어도 null) */
export function stepReelDrag(delta: 1 | -1): number | null {
  const item = InventoryStore.equippedReel;
  if (!item || !InventoryStore.reelSpec) return null;
  const cur = reelDragNotch();
  const next = Math.max(1, Math.min(DRAG_NOTCHES, cur + delta));
  if (next === cur) return null;
  item.dragNotch = next;
  return next;
}

/** 게이지 그리기 값 — 지금 드랙 · 릴 최대 · 줄 세기 · 권하는 칸(아래 · 위) · 띠 */
export interface ReelDragView {
  notch: number; notches: number; dragKg: number; reelMaxKg: number; lineCapKg: number;
  advisedLo: number; advisedHi: number; band: DragBand; hasReel: boolean;
}
export function reelDragView(): ReelDragView {
  const spec = InventoryStore.reelSpec, line = lineCapNowKg();
  const maxKg = spec?.maxDragKg ?? line;
  const dragKg = reelDragKgNow();
  return {
    notch: reelDragNotch(), notches: DRAG_NOTCHES, dragKg, reelMaxKg: maxKg, lineCapKg: line,
    advisedLo: dragNotchForLineFrac(maxKg, line, DRAG_ADVISED_LINE_FRAC[0]),
    advisedHi: dragNotchForLineFrac(maxKg, line, DRAG_ADVISED_LINE_FRAC[1]),
    band: dragBandOf(dragKg, line), hasReel: !!spec,
  };
}
