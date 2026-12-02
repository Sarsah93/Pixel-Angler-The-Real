/**
 * @file HudPanelStyle.ts
 * @description HUD 공용 픽셀 패널 페인터 (101차 — "남색 단색 사각형" 대체 · 335차 — 토큰으로 다시 칠함)
 *
 * 모든 HUD 창(상태/로그/퀵슬롯/미니맵/타이틀 플레이트)과 팝업이 같은 문법을 쓴다:
 *  그림자 → 근흑 외곽 1px → 빗면 1px(위 · 왼쪽 밝음 / 아래 · 오른쪽 어두움) → 바탕 → 안쪽 황동 가는 줄 → 모서리 리벳.
 * Graphics 하나에 그리므로 기존 코드의 `add.graphics()` 자리에 그대로 끼운다.
 * 335차 — 색은 `UiTheme.UI` 한곳에서 온다. 재질(`skin`)은 금속(기본) · 종이 · 나무.
 */

import Phaser from 'phaser';
import { UI, UI_TEXT, type UiSkin } from './UiTheme.js';

export interface HudPanelOpts {
  /** 배경 알파 (기본 0.88) */
  alpha?: number;
  /** 모서리 스터드 표시 (기본 true) */
  studs?: boolean;
  /** 그림자 표시 (기본 true) */
  shadow?: boolean;
  /** 헤더 스트립 높이 (지정 시 상단에 어두운 제목 밴드) */
  headerH?: number;
  /** 335차 — 재질(기본 금속) */
  skin?: UiSkin;
}

interface SkinColors { edge: number; hi: number; lo: number; fill: number; header: number; line: number; inner: number; innerAlpha: number }
const SKIN: Record<UiSkin, SkinColors> = {
  metal: { edge: UI.edge, hi: UI.bevelHi, lo: UI.bevelLo, fill: UI.base, header: UI.header, line: UI.bevelHi, inner: UI.brassDark, innerAlpha: 0.55 },
  paper: { edge: UI.paperEdge, hi: UI.paperHi, lo: UI.paperLo, fill: UI.paper, header: UI.paperLo, line: UI.paperEdge, inner: UI.paperLo, innerAlpha: 0.9 },
  wood: { edge: UI.woodEdge, hi: UI.woodHi, lo: UI.woodLo, fill: UI.wood, header: UI.woodIn, line: UI.woodLo, inner: UI.brassDark, innerAlpha: 0.5 },
};

/** 황동 리벳 3 × 3 */
function paintRivet(g: Phaser.GameObjects.Graphics, x: number, y: number): void {
  g.fillStyle(UI.brassMid, 1); g.fillRect(x, y, 3, 3);
  g.fillStyle(UI.brassLight, 1); g.fillRect(x, y, 1, 1);
  g.fillStyle(UI.brassDark, 1); g.fillRect(x + 2, y + 2, 1, 1);
}

/** HUD 패널 1장 — (x,y,w,h)는 프레임 외곽 기준 */
export function paintHudPanel(
  g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number,
  opts: HudPanelOpts = {},
): void {
  const alpha = opts.alpha ?? 0.88;
  const c = SKIN[opts.skin ?? 'metal'];

  if (opts.shadow !== false) {
    g.fillStyle(0x000000, 0.35);
    g.fillRect(x + 3, y + 4, w, h);
  }
  // 근흑 외곽
  g.fillStyle(c.edge, Math.min(1, alpha + 0.1));
  g.fillRect(x, y, w, h);
  // 빗면 — 위 · 왼쪽 밝게 / 아래 · 오른쪽 어둡게
  g.fillStyle(c.hi, Math.min(1, alpha + 0.1));
  g.fillRect(x + 1, y + 1, w - 2, h - 2);
  g.fillStyle(c.lo, Math.min(1, alpha + 0.1));
  g.fillRect(x + 2, y + 2, w - 3, h - 3);
  // 바탕
  g.fillStyle(c.fill, alpha);
  g.fillRect(x + 2, y + 2, w - 4, h - 4);
  const ix = x + 3, iy = y + 3, iw = w - 6;

  if (opts.headerH && opts.headerH > 0) {
    g.fillStyle(c.header, 0.92);
    g.fillRect(ix, iy, iw, opts.headerH);
    g.fillStyle(c.edge, 0.9);
    g.fillRect(ix, iy + opts.headerH, iw, 1);
    g.fillStyle(c.line, 0.45);
    g.fillRect(ix, iy + opts.headerH + 1, iw, 1);
  }
  // 안쪽 가는 줄(황동) — 작은 판에는 긋지 않는다
  if (w >= 40 && h >= 28) {
    g.fillStyle(c.inner, c.innerAlpha);
    g.fillRect(x + 4, y + 4, w - 8, 1);
    g.fillRect(x + 4, y + h - 5, w - 8, 1);
    g.fillRect(x + 4, y + 4, 1, h - 8);
    g.fillRect(x + w - 5, y + 4, 1, h - 8);
  }
  if (opts.studs !== false && w >= 40 && h >= 28) {
    paintRivet(g, x + 6, y + 6); paintRivet(g, x + w - 9, y + 6);
    paintRivet(g, x + 6, y + h - 9); paintRivet(g, x + w - 9, y + h - 9);
  }
}

/**
 * 219차 — `paintHudPanel(…, { headerH })`가 그린 제목 띠의 **세로 가운데**(패널 y 기준 절대 좌표).
 * 띠는 테두리 3px 안쪽에서 시작하므로 `y + headerH / 2`가 아니다 — 제목 · 단추를 이 값에 `originY 0.5`로 맞춘다.
 * (전체 지도 제목이 띠 아래로 4px 처져 「아래 정렬」처럼 보였다 — 사용자 리포트)
 */
export function hudHeaderMidY(y: number, headerH: number): number {
  return y + 3 + Math.round(headerH / 2);
}

/** 파인 칸 — 위 · 왼쪽 그늘 / 아래 · 오른쪽 밝은 턱. (x, y) = 왼쪽 위 */
export function paintInsetSlot(
  g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number,
  o: { hover?: boolean; alpha?: number; fill?: number } = {},
): void {
  const a = o.alpha ?? 1;
  g.fillStyle(0x0a0c0f, a); g.fillRect(x, y, w, h);
  g.fillStyle(0x2f3642, a); g.fillRect(x + 1, y + 1, w - 1, h - 1);
  g.fillStyle(o.fill ?? (o.hover ? UI.raised : UI.inset), a); g.fillRect(x + 1, y + 1, w - 2, h - 2);
  g.fillStyle(0x0e1014, a); g.fillRect(x + 1, y + 1, w - 2, 2);
  if (o.hover) {
    g.fillStyle(UI.brassMid, 1);
    g.fillRect(x, y, w, 1); g.fillRect(x, y + h - 1, w, 1); g.fillRect(x, y, 1, h); g.fillRect(x + w - 1, y, 1, h);
  }
}

/** 고른 칸 표식 — 네 모서리 꺾쇠(황동). (x, y, w, h) = 칸 */
export function paintBrackets(
  g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number,
  o: { color?: number; len?: number; thick?: number; out?: number } = {},
): void {
  const L = o.len ?? 10, t = o.thick ?? 2, d = o.out ?? 2;
  const x0 = x - d, y0 = y - d, x1 = x + w + d, y1 = y + h + d;
  for (const pass of [0, 1] as const) {
    // 먹선 한 겹 위에 황동 — 어떤 바탕에서도 읽힌다
    g.fillStyle(pass === 0 ? 0x06080b : (o.color ?? UI.brass), 1);
    const e = pass === 0 ? 1 : 0;
    g.fillRect(x0 - e, y0 - e, L + e * 2, t + e * 2); g.fillRect(x0 - e, y0 - e, t + e * 2, L + e * 2);
    g.fillRect(x1 - L - e, y0 - e, L + e * 2, t + e * 2); g.fillRect(x1 - t - e, y0 - e, t + e * 2, L + e * 2);
    g.fillRect(x0 - e, y1 - t - e, L + e * 2, t + e * 2); g.fillRect(x0 - e, y1 - L - e, t + e * 2, L + e * 2);
    g.fillRect(x1 - L - e, y1 - t - e, L + e * 2, t + e * 2); g.fillRect(x1 - t - e, y1 - L - e, t + e * 2, L + e * 2);
  }
}

/** 황동 명판(창 제목 · 지역 이름) — (x, y) = 왼쪽 위. 글자는 `UI_TEXT.onBrass` */
export function paintBrassPlate(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, rivets = false): void {
  g.fillStyle(UI.brassDark, 1); g.fillRect(x, y, w, h);
  g.fillStyle(UI.brassMid, 1); g.fillRect(x + 1, y + 1, w - 2, h - 2);
  g.fillStyle(UI.brassLight, 1); g.fillRect(x + 1, y + 1, w - 2, 1);
  g.fillStyle(UI.brassShade, 1); g.fillRect(x + 1, y + h - 2, w - 2, 1);
  if (rivets) {
    for (const rx of [x + 5, x + w - 8]) {
      g.fillStyle(UI.brassDark, 1); g.fillRect(rx, y + Math.floor(h / 2) - 1, 3, 3);
      g.fillStyle(UI.brassLight, 1); g.fillRect(rx, y + Math.floor(h / 2) - 1, 1, 1);
    }
  }
}

/**
 * 341 · 342차 — 창 제목의 모양(사용자 리포트 — 「창 이름이 가독성이 너무 떨어지고 글자가 작아 … 노란색으로 채운 직사각형이 아니어도」 ·
 * 「HUD창 외에도 다른 가방 · 설정 같은 팝업 창도 바꿔줘」). 필드 HUD · 팝업 · 일시정지 · 설정 · 메인 메뉴가 이 한 벌을 쓴다.
 *  - `tick`(기본): 채움 없이 **왼쪽 황동 세로 띠 + 밝은 황동색 굵은 글자**. 어두운 제목 띠 위에서 가장 또렷하다.
 *  - `underline`: 채움 없이 크림색 굵은 글자 + 황동 밑줄.
 *  - `plate`: 335차의 황동 채움 명판(어두운 글자).
 * dev에서는 `globalThis.__HUD_TITLE`로 바꿔 본다(비교 그림용).
 */
export type TitleLook = 'tick' | 'underline' | 'plate';
export const TITLE_LOOK: TitleLook = 'tick';
export function titleLook(skin: UiSkin = 'metal'): TitleLook {
  if (skin === 'paper') return 'plate';      // 종이 창의 제목 띠는 밝다 — 밝은 글자가 묻힌다
  const dev = import.meta.env.DEV ? (globalThis as { __HUD_TITLE?: TitleLook }).__HUD_TITLE : undefined;
  return dev ?? TITLE_LOOK;
}
/** 그 모양의 제목 글자색 */
export function titleColor(look: TitleLook = titleLook()): string {
  return look === 'plate' ? UI_TEXT.onBrass : look === 'tick' ? '#F6D58A' : UI_TEXT.body;
}
/**
 * 제목 표식을 그린다. `textLeft` = 글자 왼쪽 끝, `midY` = 글자 세로 가운데, `textW` = 글자 폭, `px` = 글자 크기.
 * 띠는 글자 왼쪽 바깥(글자와 4px 틈)에, 밑줄은 글자 아래에, 명판은 글자 둘레에 놓인다 — 글자 자리는 세 모양이 같다.
 */
export function paintTitleMark(
  g: Phaser.GameObjects.Graphics, textLeft: number, midY: number, textW: number, px = 12,
  o: { look?: TitleLook; rivets?: boolean; plateH?: number; platePad?: number } = {},
): void {
  const look = o.look ?? titleLook();
  if (look === 'plate') {
    const h = o.plateH ?? px + 6, pad = o.platePad ?? 8;
    paintBrassPlate(g, textLeft - pad, midY - Math.floor(h / 2), Math.ceil(textW) + pad * 2, h, o.rivets);
  } else if (look === 'tick') {
    const bw = px >= 16 ? 4 : 3, bh = px <= 12 ? 12 : px <= 16 ? 14 : 20;
    const x = textLeft - bw - 4, y = midY - bh / 2;
    g.fillStyle(UI.brassDark, 1); g.fillRect(x, y, bw, bh);
    g.fillStyle(UI.brassMid, 1); g.fillRect(x, y, bw - 1, bh - 1);
    g.fillStyle(UI.brassLight, 1); g.fillRect(x, y, bw - 1, 1);
  } else {
    const y = midY + Math.ceil(px / 2) + 1;
    g.fillStyle(UI.brassMid, 1); g.fillRect(textLeft, y, Math.ceil(textW), 1);
    g.fillStyle(UI.brassDark, 1); g.fillRect(textLeft, y + 1, Math.ceil(textW), 1);
  }
}

/**
 * 335차 — 고르기 단추(설정의 「켬 · 끔」 · 언어 · 접근성 고르기). 고른 것 = 황동 테 2px + 한 단 밝은 바탕 + 아래 황동 띠,
 * 나머지 = 가는 테의 돋은 판. 모서리는 각지다.
 */
export function paintOptionButton(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, selected: boolean): void {
  g.fillStyle(UI.edge, 1); g.fillRect(x, y, w, h);
  if (selected) {
    g.fillStyle(UI.brass, 1); g.fillRect(x + 1, y + 1, w - 2, h - 2);
    g.fillStyle(0x303746, 1); g.fillRect(x + 3, y + 3, w - 6, h - 6);
    g.fillStyle(UI.brassDark, 1); g.fillRect(x + 3, y + h - 6, w - 6, 3);
  } else {
    g.fillStyle(UI.bevelHi, 1); g.fillRect(x + 1, y + 1, w - 2, h - 2);
    g.fillStyle(UI.bevelLo, 1); g.fillRect(x + 2, y + 2, w - 3, h - 3);
    g.fillStyle(UI.raised, 1); g.fillRect(x + 2, y + 2, w - 4, h - 4);
  }
}

/**
 * 335차 — 켜고 끄는 스위치(각진 홈 + 네모 손잡이). 손잡이 오른쪽 = 켬 · 왼쪽 = 끔 — 색만으로 가르지 않는다.
 * `onColor`는 켠 손잡이 색(색 구분 보정 `cv()`를 거친 값을 넘긴다).
 */
export function paintPixelSwitch(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, on: boolean, onColor: number): void {
  g.fillStyle(0x0a0c0f, 1); g.fillRect(x, y, w, h);
  g.fillStyle(on ? onColor : 0x4a5262, 1); g.fillRect(x + 1, y + 1, w - 2, h - 2);
  g.fillStyle(on ? 0x16291f : UI.inset, 1); g.fillRect(x + 2, y + 2, w - 4, h - 4);
  const kw = Math.floor(w / 2) - 3, kx = on ? x + w - 3 - kw : x + 3;
  g.fillStyle(0x0a0c0f, 1); g.fillRect(kx - 1, y + 2, kw + 2, h - 4);
  g.fillStyle(on ? onColor : 0x8a93a3, 1); g.fillRect(kx, y + 3, kw, h - 6);
  g.fillStyle(0xffffff, 0.3); g.fillRect(kx, y + 3, kw, 2);
}

/** 335차 — 픽셀 체크 표시(11 × 9) — 글자 「✓」 대신. (x, y)는 왼쪽 위 */
export function paintPixelCheck(g: Phaser.GameObjects.Graphics, x: number, y: number, color: number, k = 2): void {
  const pts: [number, number][] = [[0, 2], [1, 3], [2, 4], [3, 3], [4, 2], [5, 1], [6, 0]];
  g.fillStyle(0x0a0c0f, 1);
  for (const [px, py] of pts) g.fillRect(x + px * k - 1, y + py * k - 1, k + 2, k * 2 + 2);
  g.fillStyle(color, 1);
  for (const [px, py] of pts) g.fillRect(x + px * k, y + py * k, k, k * 2);
}

/** 게이지 한 줄 — 파인 홈에 색 띠(위 밝은 줄 · 아래 그늘) */
export function paintGauge(g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number, ratio: number, color: number): void {
  g.fillStyle(0x0a0c0f, 1); g.fillRect(x, y, w, h);
  g.fillStyle(UI.inset, 1); g.fillRect(x + 1, y + 1, w - 2, h - 2);
  const fw = Math.max(0, Math.min(w - 2, Math.round((w - 2) * ratio)));
  if (fw <= 0) return;
  g.fillStyle(color, 1); g.fillRect(x + 1, y + 1, fw, h - 2);
  g.fillStyle(0xffffff, 0.22); g.fillRect(x + 1, y + 1, fw, 2);
  g.fillStyle(0x000000, 0.18); g.fillRect(x + 1, y + h - 3, fw, 2);
}

/** 닫기 표식(7 × 7 픽셀 X) — (cx, cy) = 가운데 */
export function paintPixelClose(g: Phaser.GameObjects.Graphics, cx: number, cy: number, color: number): void {
  g.fillStyle(color, 1);
  for (let i = -3; i <= 3; i++) { g.fillRect(cx + i, cy + i, 1, 1); g.fillRect(cx + i, cy - i, 1, 1); g.fillRect(cx + i + 1, cy + i, 1, 1); g.fillRect(cx + i + 1, cy - i, 1, 1); }
}

/** 퀵슬롯/그리드 셀 1칸 — 중심 기준 (cx, cy). `active` = 고른 칸 · 커서 올린 단추(황동 테 + 밝은 바탕) */
export function paintHudSlot(
  g: Phaser.GameObjects.Graphics, cx: number, cy: number, w: number, h: number, active: boolean,
): void {
  const x = cx - w / 2, y = cy - h / 2;
  if (active) {
    g.fillStyle(0x0a0c0f, 1); g.fillRect(x, y, w, h);
    g.fillStyle(UI.brass, 1); g.fillRect(x + 1, y + 1, w - 2, h - 2);
    g.fillStyle(UI.brassDark, 1); g.fillRect(x + 2, y + 2, w - 3, h - 3);
    g.fillStyle(UI.raised, 1); g.fillRect(x + 3, y + 3, w - 6, h - 6);
    g.fillStyle(UI.brassLight, 1); g.fillRect(x + 1, y + 1, 3, 1); g.fillRect(x + 1, y + 1, 1, 3);
  } else {
    paintInsetSlot(g, x, y, w, h, { alpha: 0.92 });
  }
}

/** 짧은 라벨용 플레이트 (씬 타이틀 '속초' 등) — 335차부터 황동 명판(글자는 어두운 색 `UI_TEXT.onBrass`) */
export function paintTitlePlate(
  g: Phaser.GameObjects.Graphics, x: number, y: number, w: number, h: number,
): void {
  g.fillStyle(0x000000, 0.3); g.fillRect(x + 2, y + 3, w, h);
  g.fillStyle(UI.edge, 1); g.fillRect(x, y, w, h);
  paintBrassPlate(g, x + 1, y + 1, w - 2, h - 2, true);
}
