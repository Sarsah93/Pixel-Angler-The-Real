/**
 * @file UiTheme.ts
 * @description UI 토큰 한곳 — 색 · 재질 · 글자 네 단계 · 글꼴 정책 (335차 — 브랜치 `claude/ui-redesign-335` 실험)
 *
 * 334 예시 그림(`docs/mockups/ui_redesign_334.svg`)의 규격을 코드로 옮긴 것이다.
 *  - 색: 저채도 남색 바탕 + 황동 강조. 창 틀은 `HudPanelStyle`이 이 표로 그린다(창 40여 종 · HUD가 한 번에 따라온다).
 *  - 재질: 금속(기본 — 늘 떠 있는 것 · 대부분의 창) · 종이(수첩 · 쪽지) · 나무(작업대).
 *  - 글자: 한글 픽셀 글꼴은 제 크기에서만 또렷하다 → 네 단계(9 · 11 · 14 · 큰 숫자 22)로 모은다.
 *
 * 글꼴 정책(`installUiFontPolicy`)은 Phaser `TextStyle`에 한 번 걸려, 코드 곳곳의 글자 크기 리터럴(887곳 · 19가지)을
 * 가장 가까운 단계로 옮긴다 — 창마다 고치기 전에 「모든 창 · 말풍선이 같은 글꼴」을 먼저 본다.
 * 설정에서 「기본 글꼴」을 고르면 아무것도 바꾸지 않는다(다음에 만드는 글자부터).
 */

import Phaser from 'phaser';

/** 색 토큰 — 숫자(Graphics)와 글자색(CSS) 두 벌 */
export const UI = {
  // 금속(남색) 바탕
  base: 0x1e2229,
  raised: 0x252a34,
  inset: 0x14171d,
  header: 0x181b21,
  edge: 0x0c0e12,
  bevelHi: 0x3a4250,
  bevelLo: 0x15181d,
  // 황동
  brass: 0xe5a93b,
  brassMid: 0xc9973f,
  brassDark: 0x7a5a22,
  brassLight: 0xf6d58a,
  brassShade: 0xa87b2e,
  // 게이지
  hp: 0x52b788,
  fatigue: 0xe07a5f,
  hunger: 0xe9c46a,
  water: 0x4ea8de,
  danger: 0xc8553d,
  // 종이
  paper: 0xe9dcc0,
  paperHi: 0xf5ecd6,
  paperLo: 0xcdbb95,
  paperEdge: 0x5a4630,
  // 나무
  wood: 0x6b4a2e,
  woodHi: 0x8a623c,
  woodLo: 0x4a321e,
  woodEdge: 0x2c1d10,
  woodIn: 0x3b2816,
  woodGrain: 0x5c3f26,
} as const;

/** 글자색(CSS) */
export const UI_TEXT = {
  body: '#F0ECE1',
  muted: '#9EA5B4',
  accent: '#E5A93B',
  onBrass: '#2A1F0E',
  ink: '#3A2E22',
  inkMuted: '#6A5840',
  danger: '#FF9C8A',
} as const;

/** 창 재질 */
export type UiSkin = 'metal' | 'paper' | 'wood';

// ─────────────────────────────────────────────
// 글꼴 — 갈무리(SIL OFL 1.1 · `public/fonts/`)
// ─────────────────────────────────────────────

export type UiFontMode = 'pixel' | 'system';

interface FaceDef { family: string; file: string; weight: string }
const FACES: FaceDef[] = [
  { family: 'Galmuri9', file: 'Galmuri9.woff2', weight: '400' },
  { family: 'Galmuri11', file: 'Galmuri11.woff2', weight: '400' },
  { family: 'Galmuri11', file: 'Galmuri11-Bold.woff2', weight: '700' },
  { family: 'Galmuri14', file: 'Galmuri14.woff2', weight: '400' },
  { family: 'GalmuriMono9', file: 'GalmuriMono9.woff2', weight: '400' },
  { family: 'GalmuriMono11', file: 'GalmuriMono11.woff2', weight: '400' },
];

const FALLBACK = '"Noto Sans KR", "Malgun Gothic", sans-serif';

let fontMode: UiFontMode = 'pixel';
let loadPromise: Promise<boolean> | null = null;

export function uiFontMode(): UiFontMode { return fontMode; }
/** 설정에서 바꿨을 때 — 이미 그려진 글자는 그대로이고, 다음에 만드는 글자부터 따른다 */
export function setUiFontMode(mode: UiFontMode): void { fontMode = mode; }

/**
 * 픽셀 글꼴 파일을 싣는다 — 첫 글자를 그리기 **전에** 끝나야 한다(Phaser Text는 한 번 그린 그림을 글꼴이 실린 뒤 다시 그리지 않는다).
 * 못 실어도 게임은 뜬다(대체 글꼴 · `timeoutMs` 뒤 포기).
 */
export function loadUiFonts(timeoutMs = 5000): Promise<boolean> {
  if (loadPromise) return loadPromise;
  if (typeof FontFace === 'undefined' || !document.fonts) { loadPromise = Promise.resolve(false); return loadPromise; }
  const all = Promise.all(FACES.map(async (f) => {
    const url = new URL(`fonts/${f.file}`, document.baseURI).href;
    const face = new FontFace(f.family, `url(${url}) format("woff2")`, { weight: f.weight, style: 'normal' });
    document.fonts.add(await face.load());
  })).then(() => true).catch((e: unknown) => { console.warn('[UiFont] 글꼴을 싣지 못했다 — 대체 글꼴로 그린다', e); return false; });
  const giveUp = new Promise<boolean>((res) => { window.setTimeout(() => res(false), timeoutMs); });
  loadPromise = Promise.race([all, giveUp]);
  return loadPromise;
}

interface FontPick { family: string; px: number; style: string }

/**
 * 글자 크기 요청(px) → 픽셀 글꼴의 제 크기. 갈무리는 9 · 11 · 14의 정수배에서만 또렷하다(글꼴 칸 = 10 · 12 · 15px).
 * 굵은 글씨는 11에만 있다 — 다른 크기에서 브라우저가 흉내 내는 굵기는 번져 보여 쓰지 않는다. 기울임도 쓰지 않는다.
 */
export function pickUiFont(px: number, bold: boolean, mono: boolean): FontPick {
  if (px <= 10.5) return { family: mono ? 'GalmuriMono9' : 'Galmuri9', px: 10, style: '' };
  if (px <= 13.5) return { family: mono ? 'GalmuriMono11' : 'Galmuri11', px: 12, style: bold && !mono ? 'bold' : '' };
  if (px <= 16.5) return { family: 'Galmuri14', px: 15, style: '' };
  if (px <= 21.5) return { family: 'Galmuri9', px: 20, style: '' };
  if (px <= 27.5) return { family: 'Galmuri11', px: 24, style: bold ? 'bold' : '' };
  if (px <= 37) return { family: 'Galmuri14', px: 30, style: '' };
  return { family: 'Galmuri14', px: 45, style: '' };
}

/** 네 단계 — 새로 쓰는 UI는 리터럴 대신 이것을 쓴다 */
export type UiTextStep = 'small' | 'body' | 'bodyBold' | 'head' | 'big';
export function uiTextStyle(step: UiTextStep, color: string = UI_TEXT.body): Phaser.Types.GameObjects.Text.TextStyle {
  const req = step === 'small' ? { px: 10, bold: false } : step === 'body' ? { px: 12, bold: false }
    : step === 'bodyBold' ? { px: 12, bold: true } : step === 'head' ? { px: 15, bold: false } : { px: 24, bold: false };
  return { fontFamily: '"Noto Sans KR", sans-serif', fontSize: `${req.px}px`, fontStyle: req.bold ? 'bold' : '', color };
}

type FontReq = { family: string; size: string; style: string };
type PatchedStyle = Phaser.GameObjects.TextStyle & { __uiReq?: FontReq };

/** 첫 글꼴 이름(따옴표 뗌 · 소문자) */
function firstFamily(family: string): string {
  return (family.split(',')[0] ?? '').trim().replace(/^["']|["']$/g, '').toLowerCase();
}

/** 이 요청을 픽셀 글꼴로 옮길 것인가 — 게임 UI가 쓰는 글꼴만(타이틀 로고의 Press Start 2P 등은 그대로) */
function mapReq(req: FontReq): FontReq | null {
  if (fontMode !== 'pixel') return null;
  const fam = firstFamily(req.family);
  const mono = fam === 'monospace';
  if (!mono && fam !== 'noto sans kr' && fam !== 'sans-serif' && !fam.startsWith('galmuri')) return null;
  const px = parseFloat(req.size);
  if (!Number.isFinite(px) || px <= 0) return null;
  const pick = pickUiFont(px, /bold|[6-9]00/.test(req.style), mono || fam.startsWith('galmurimono'));
  return { family: `"${pick.family}", ${FALLBACK}`, size: `${pick.px}px`, style: pick.style };
}

let installed = false;

/**
 * Phaser `TextStyle`에 글꼴 정책을 건다 — 게임을 만들기 전에 한 번.
 * `setStyle`(생성자 포함) · `setFontSize` · `setFontFamily` · `setFontStyle`로 들어온 요청을 기억해 두고(`__uiReq`) 옮긴 값을 넣는다.
 */
export function installUiFontPolicy(mode: UiFontMode): void {
  fontMode = mode;
  if (installed) return;
  installed = true;
  type StyleIn = Phaser.Types.GameObjects.Text.TextStyle;
  const proto = Phaser.GameObjects.TextStyle.prototype as unknown as {
    setStyle: (this: PatchedStyle, style?: StyleIn, updateText?: boolean, setDefaults?: boolean) => Phaser.GameObjects.Text;
    setFontSize: (this: PatchedStyle, size: number | string) => Phaser.GameObjects.Text;
    setFontFamily: (this: PatchedStyle, family: string) => Phaser.GameObjects.Text;
    setFontStyle: (this: PatchedStyle, style: string) => Phaser.GameObjects.Text;
    update: (this: PatchedStyle, recalc: boolean) => Phaser.GameObjects.Text;
  };
  const origSetStyle = proto.setStyle;
  proto.setStyle = function (this: PatchedStyle, style?: StyleIn, updateText?: boolean, setDefaults?: boolean) {
    if (style && (style.fontFamily !== undefined || style.fontSize !== undefined || style.fontStyle !== undefined)) {
      const prev = this.__uiReq;
      const size = style.fontSize ?? prev?.size ?? (setDefaults ? '16px' : this.fontSize);
      const req: FontReq = {
        family: style.fontFamily ?? prev?.family ?? (setDefaults ? 'Courier' : this.fontFamily),
        size: typeof size === 'number' ? `${size}px` : String(size),
        style: style.fontStyle ?? prev?.style ?? (setDefaults ? '' : this.fontStyle),
      };
      this.__uiReq = req;
      const m = mapReq(req);
      if (m) style = { ...style, fontFamily: m.family, fontSize: m.size, fontStyle: m.style };
    }
    return origSetStyle.call(this, style, updateText, setDefaults);
  };
  const reqOf = (ts: PatchedStyle): FontReq => ts.__uiReq ?? { family: ts.fontFamily, size: typeof ts.fontSize === 'number' ? `${ts.fontSize}px` : String(ts.fontSize), style: ts.fontStyle };
  const apply = (ts: PatchedStyle, req: FontReq): Phaser.GameObjects.Text => {
    ts.__uiReq = req;
    const m = mapReq(req) ?? req;
    ts.fontFamily = m.family; ts.fontSize = m.size; ts.fontStyle = m.style;
    return proto.update.call(ts, true);
  };
  proto.setFontSize = function (this: PatchedStyle, size: number | string) {
    return apply(this, { ...reqOf(this), size: typeof size === 'number' ? `${size}px` : size });
  };
  proto.setFontFamily = function (this: PatchedStyle, family: string) {
    return apply(this, { ...reqOf(this), family });
  };
  proto.setFontStyle = function (this: PatchedStyle, style: string) {
    return apply(this, { ...reqOf(this), style });
  };
}
