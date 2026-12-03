/**
 * @file VoxChar.ts
 * @description 351차 — 게임 캐릭터 설정(`CharConfig`) → 복셀 인형 · 얼굴 → 8방향 × 22자세 시트 (순수 함수 — DOM 없음)
 *
 * 그리기 정본은 같은 폴더의 `model.mjs` · `render.mjs` · `anim.mjs`(346 시안판과 같은 코드 — `tools/vox346`가 다시 내보낸다).
 * 웹 워커(`voxWorker.ts`)와 인물 미리 굽기 도구가 이 함수를 그대로 부른다.
 *
 * 시트 규격(`.agents/CHARACTER_VOX_SPEC.md` §2) — 칸 64 × 64 · 행 = 8방향(`VOX_DIRS`) · 열 = 22자세(`VOX_COLS`):
 *   대기 4 · 걷기 6 · 달리기 6 · 앉기 1 · 낚시 5(쥐기 · 젖힘 · 놓기 · 감기 둘)
 * 머리 형태는 SD 초안 하나(사용자 확정 — 고르는 단추 없음).
 */
import type { CharConfig, HairStyle, VoxShape } from '@tra/core';
import { CHAR_FOOT_Y, HAIR_COLORS, SKIN_TONES, EYE_COLORS, VOX_BARS } from '@tra/core';
import { buildParts, makeLook, voxelize, type VoxLook } from './model.mjs';
import { CELL, DIRS, GY, raycast, renderA } from './render.mjs';
import { ANIMS } from './anim.mjs';
import STAMP from './stamp.json';

/** 8방향 이름(행 차례) — 아래 · 오른쪽 아래 · 오른쪽 · 오른쪽 위 · 위 · 왼쪽 위 · 왼쪽 · 왼쪽 아래 */
export type VoxDir = 'down' | 'downright' | 'right' | 'upright' | 'up' | 'upleft' | 'left' | 'downleft';
export const VOX_DIRS: VoxDir[] = DIRS.map(([n]) => n as VoxDir);
export const VOX_CELL = CELL;

type AnimName = 'idle' | 'walk6' | 'run6' | 'sit' | 'fish';
/** 열 차례 — [동작, 그 동작의 몇 번째] */
export const VOX_COLS: [AnimName, number][] = [
  ...[0, 1, 2, 3].map((i): [AnimName, number] => ['idle', i]),
  ...[0, 1, 2, 3, 4, 5].map((i): [AnimName, number] => ['walk6', i]),
  ...[0, 1, 2, 3, 4, 5].map((i): [AnimName, number] => ['run6', i]),
  ['sit', 0],
  ...[0, 1, 2, 3, 4].map((i): [AnimName, number] => ['fish', i]),
];
/** 동작마다 첫 열 · 수 */
export const VOX_SEQ = { idle: [0, 4], walk: [4, 6], run: [10, 6], sit: [16, 1], fish: [17, 5] } as const;

const pick = (arr: readonly number[], i: number): number => arr[Math.max(0, Math.min(arr.length - 1, i | 0))]!;

/** 게임 머리 모양 → 복셀 머리 모양(같은 이름이 대부분 · 없는 것은 가까운 것) */
function voxHair(h: HairStyle | string): string {
  const known = new Set(['none', 'short', 'buzz', 'curly', 'bob', 'long', 'pony', 'ponyLow', 'twin', 'bun', 'braid', 'topknot']);
  return known.has(h) ? h : 'short';
}

/** 조절 막대 값(없으면 기본값) */
export function voxBars(shape: VoxShape | undefined): Record<string, number> {
  const o: Record<string, number> = {};
  for (const [k, , mn, mx, , d] of VOX_BARS) o[k] = Math.max(mn, Math.min(mx, shape?.bars?.[k] ?? d));
  return o;
}

/** 설정 → 복셀 인형 설정(시안판 `lookOf`와 같은 몸 옵션 — SD 머리 · 귀 보이게 · 머리끝 가늘게) */
export function voxLookOf(cfg: CharConfig): VoxLook {
  const l = cfg.look, o = cfg.outfit, bars = voxBars(l.vox);
  const { eyeGap, ...headBars } = bars;
  return makeLook(l.sex, {
    headShape: 'oval2', chinMode: 'inside', maleWide: false, headForm: 'sd', headFwd: 1, torsoForm: 'base', outfit: 'clothes',
    longThick: 'width', longShape: l.vox?.tail ?? 'straight', hairFit: 'taper', earShow: true, ...headBars, eyeGap,
    skin: pick(SKIN_TONES, l.skin), hair: pick(HAIR_COLORS, l.hair), hairStyle: voxHair(l.hairStyle), eye: pick(EYE_COLORS, l.eye),
    shirt: o.shirt === 'none' ? 0xf1efe9 : o.shirtColor, pants: o.pants === 'none' ? 0xe4e0d8 : o.pantsColor,
    shoe: o.shoes === 'none' ? pick(SKIN_TONES, l.skin) : o.shoesColor,
  });
}

/** 설정 → 얼굴(사용자가 찍은 도장 — 시안판 기본값과 같다) */
export function voxFaceOf(cfg: CharConfig): Record<string, unknown> {
  const l = cfg.look;
  const mouth = { smile: 'smile', neutral: 'lip', small: 'dot', open: 'o' }[l.mouth] ?? 'lip';
  return {
    eye: 'basic', ew: 3, eh: 4, hl: 'screen', mouth, expr: 'neutral', browPos: 'attach', brow: 'none', browLen: 3, browThick: 1,
    sideAccent: false, sideInset: 2, blush: l.blush ? undefined : false,
    stamp: STAMP.stamp, hairMask: STAMP.hairMask, partMask: STAMP.partMask, sideAuto: false,
  };
}

/**
 * 시트 한 장(8방향 × 22자세 · RGBA). `onCell(n, total)` = 진행(워커가 진행 막대에 쓴다).
 * 한 명 약 5 ~ 8초(복셀 만들기가 대부분 — 자세마다 한 번 · 방향은 광선만 다시).
 */
export function renderVoxSheet(cfg: CharConfig, onCell?: (n: number, total: number) => void): { w: number; h: number; data: Uint8ClampedArray } {
  const look = voxLookOf(cfg), face = voxFaceOf(cfg);
  const w = CELL * VOX_COLS.length, h = CELL * DIRS.length;
  const data = new Uint8ClampedArray(w * h * 4);
  const dy = CHAR_FOOT_Y - GY;   // 발 기준 줄을 게임 셀(`CHAR_FOOT_Y`)에 맞춘다 — 굽는 칸은 GY에 발을 둔다
  VOX_COLS.forEach(([anim, i], col) => {
    const built = buildParts(look, ANIMS[anim].pose(i));
    const vg = voxelize(built);
    DIRS.forEach(([, yaw], row) => {
      const cell = renderA(vg, built, look, yaw, { face, rc: raycast(vg, yaw) });
      for (let y = 0; y < CELL; y++) {
        const ty = y + dy;
        if (ty < 0 || ty >= CELL) continue;
        data.set(cell.subarray(y * CELL * 4, (y + 1) * CELL * 4), ((row * CELL + ty) * w + col * CELL) * 4);
      }
    });
    onCell?.(col + 1, VOX_COLS.length);
  });
  return { w, h, data };
}
