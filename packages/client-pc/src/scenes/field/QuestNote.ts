/**
 * @file QuestNote.ts
 * @description 386 — 머리 위 의뢰 표시 「쪽지」(사용자 결정 — 시안 가안).
 *
 *  - 새 부탁 = 압정으로 꽂은 쪽지(글 줄 · 접힌 귀퉁이 · 빨간 압정) — 끈으로 묶으면 선물 상자로 읽혀(사용자 지적) 끈을 뺐다
 *  - 끝낼 수 있음 = 같은 쪽지에 빨간 도장
 *  - 진행 중 = 옅은 회색 쪽지(압정 없음 · 반투명)
 *  - 1px 도트를 코드로 굽는다(정수 배율 — 캐릭터 56px 옆에서 읽히는 크기 · 바깥 흰 테 한 벌로 어떤 바닥에서도 보인다)
 *  - 387 — 의뢰가 둘 이상이면 뒤에 한 장이 더 비껴 꽂힌 두 장 겹침(사용자 결정). 압정 자리는 같다(그림이 오른쪽 · 아래로만 넓어진다)
 */
import Phaser from 'phaser';

export type QuestNoteKind = 'new' | 'ready' | 'going';

export const QUEST_NOTE_KEY: Record<QuestNoteKind, string> = { new: 'qnote_new', ready: 'qnote_ready', going: 'qnote_going' };
/** 387 — 두 장 겹침 텍스처 키 */
export const QUEST_NOTE_STACK_KEY: Record<QuestNoteKind, string> = { new: 'qnote_new2', ready: 'qnote_ready2', going: 'qnote_going2' };
/** 두 장 겹침 — 뒤 장이 비껴 나온 만큼(오른쪽 · 아래) */
const STACK_DX = 4, STACK_DY = 3;

/** 그림 크기(흰 테 포함) — 압정 꼭대기에서 쪽지 바닥까지 */
export const QUEST_NOTE_W = 19;
export const QUEST_NOTE_H = 25;
/** 압정 머리(바람에 흔들리는 축)의 y */
export const QUEST_NOTE_PIN_Y = 2;
/** 건물 · 지붕(≤ 40) · 밤 · 날씨 막(40 ~ 46) 위 — 할 일 화살표(62) · [F] 안내(63) 아래 */
export const QUEST_NOTE_DEPTH = 47;

const PW = 15, PH = 18;          // 종이
const PX0 = 2, PY0 = 5;          // 종이 왼쪽 위
const FOLD = 5;                  // 접힌 귀퉁이 한 변

interface Pal { line: string; paper: string; shade: string; ink: string; flap: string }
const PAPER: Pal = { line: '#3b2b14', paper: '#fbf3dc', shade: '#e6d8b4', ink: '#8b7d62', flap: '#d6c495' };
const FADED: Pal = { line: '#5d5b55', paper: '#dcd8ce', shade: '#c9c4b8', ink: '#aaa59a', flap: '#bdb8ac' };

/** 뒤 장 — 앞 장보다 한 단 어둡다(겹침이 읽히게) */
const BACK: Pal = { line: '#3b2b14', paper: '#eadfbf', shade: '#d6c69c', ink: '#a39678', flap: '#c7b583' };

/** 한 장을 픽셀 표 `g`의 (ox, oy)에 그린다 — 뒤 장(`back`)은 압정 · 도장 없이 */
function paintSheet(g: (string | null)[][], kind: QuestNoteKind, ox: number, oy: number, back: boolean): void {
  const gw = g[0].length, gh = g.length;
  const set = (x: number, y: number, c: string): void => { x += ox; y += oy; if (x >= 0 && y >= 0 && x < gw && y < gh) g[y][x] = c; };
  const pal = kind === 'going' ? FADED : back ? BACK : PAPER;
  const R = PX0 + PW - 1, B = PY0 + PH - 1;
  for (let y = PY0; y <= B; y++) {
    for (let x = PX0; x <= R; x++) {
      // 오른쪽 아래 귀퉁이가 접혔다 — 대각선 너머는 비고, 대각선은 테, 안쪽 삼각형은 접힌 뒷면
      const fx = x - (R - FOLD + 1), fy = y - (B - FOLD + 1);
      if (fx >= 0 && fy >= 0) {
        const s = fx + fy;
        if (s > FOLD - 1) continue;
        if (s === FOLD - 1) { set(x, y, pal.line); continue; }
        if (fx >= 1 && fy >= 1 && fx + fy <= FOLD - 2) { set(x, y, pal.flap); continue; }
      }
      const edge = x === PX0 || x === R || y === PY0 || y === B;
      set(x, y, edge ? pal.line : (x === R - 1 || y === B - 1) ? pal.shade : pal.paper);
    }
  }
  // 접힌 뒷면의 테(위 · 왼쪽 변)
  for (let i = 0; i < FOLD - 1; i++) { set(R - FOLD + 1 + i, B - FOLD + 1, pal.line); set(R - FOLD + 1, B - FOLD + 1 + i, pal.line); }
  // 글 줄 넷(끝이 고르지 않게 — 손으로 쓴 쪽지)
  const lines: [number, number][] = [[PY0 + 4, 10], [PY0 + 7, 8], [PY0 + 10, 10], [PY0 + 13, 5]];
  for (const [y, len] of lines) for (let i = 0; i < len; i++) set(PX0 + 3 + i, y, pal.ink);
  if (back) return;
  if (kind !== 'going') {
    // 압정 — 둥근 머리(그림자 · 빛) + 바늘
    const cx = PX0 + Math.floor(PW / 2);
    const head: [number, number, string][] = [
      [cx - 1, 0, '#a51818'], [cx, 0, '#d62a2a'], [cx + 1, 0, '#a51818'],
      [cx - 2, 1, '#a51818'], [cx - 1, 1, '#ff9a8a'], [cx, 1, '#e83c3c'], [cx + 1, 1, '#d62a2a'], [cx + 2, 1, '#7a1010'],
      [cx - 2, 2, '#a51818'], [cx - 1, 2, '#e83c3c'], [cx, 2, '#d62a2a'], [cx + 1, 2, '#a51818'], [cx + 2, 2, '#7a1010'],
      [cx - 1, 3, '#7a1010'], [cx, 3, '#7a1010'], [cx + 1, 3, '#7a1010'],
      [cx, 4, '#4a4a4a'], [cx, 5, '#4a4a4a'],
    ];
    for (const [x, y, c] of head) set(x, y, c);
  }
  if (kind === 'ready') {
    // 도장 — 빨간 둥근 인(테 · 안의 두 획 · 번진 빛)
    const sx = PX0 + 5, sy = PY0 + 12, r = 3.4;
    for (let y = -4; y <= 4; y++) for (let x = -4; x <= 4; x++) {
      const d = Math.hypot(x, y);
      if (d <= r && d > r - 1.2) set(sx + x, sy + y, '#c8282a');
      else if (d <= r - 1.2) set(sx + x, sy + y, (x === 0 || y === 0) && Math.abs(x) + Math.abs(y) <= 1 ? '#c8282a' : '#f2c4bc');
    }
  }
}

/** 한 장(또는 두 장 겹침)을 픽셀 표로 그린다(null = 투명) */
function paint(kind: QuestNoteKind, stack: boolean): (string | null)[][] {
  const W = QUEST_NOTE_W + (stack ? STACK_DX : 0), H = QUEST_NOTE_H + (stack ? STACK_DY : 0);
  const g: (string | null)[][] = Array.from({ length: H }, () => Array<string | null>(W).fill(null));
  if (stack) {
    paintSheet(g, kind, STACK_DX, STACK_DY, true);
    // 앞 장과 뒤 장 사이 1px 흰 틈 — 앞 장 둘레를 먼저 비운다
    const front: (string | null)[][] = Array.from({ length: H }, () => Array<string | null>(W).fill(null));
    paintSheet(front, kind, 0, 0, false);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (front[y][x]) { g[y][x] = front[y][x]; continue; }
      let near = false;
      for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if (front[y + dy]?.[x + dx]) { near = true; break; }
      if (near && g[y][x]) g[y][x] = kind === 'going' ? 'rgba(255,255,255,0.55)' : '#ffffff';
    }
  } else paintSheet(g, kind, 0, 0, false);
  // 바깥 흰 테 1px(어두운 바닥 · 밤에도 형태가 선다)
  const halo: [number, number][] = [];
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (g[y][x]) continue;
    let near = false;
    for (let dy = -1; dy <= 1 && !near; dy++) for (let dx = -1; dx <= 1; dx++) if (g[y + dy]?.[x + dx]) { near = true; break; }
    if (near) halo.push([x, y]);
  }
  for (const [x, y] of halo) g[y][x] = kind === 'going' ? 'rgba(255,255,255,0.55)' : '#ffffff';
  return g;
}

/** 압정(축)의 원점 — 한 장이든 두 장 겹침이든 같은 점 */
export function questNoteOrigin(stack: boolean): [number, number] {
  const pinX = PX0 + Math.floor(PW / 2) + 0.5;
  return [pinX / (QUEST_NOTE_W + (stack ? STACK_DX : 0)), QUEST_NOTE_PIN_Y / (QUEST_NOTE_H + (stack ? STACK_DY : 0))];
}

/** 한 장 셋 · 두 장 겹침 셋을 텍스처로 굽는다(한 번) */
export function ensureQuestNoteTextures(scene: Phaser.Scene): void {
  for (const kind of ['new', 'ready', 'going'] as const) for (const stack of [false, true]) {
    const key = (stack ? QUEST_NOTE_STACK_KEY : QUEST_NOTE_KEY)[kind];
    if (scene.textures.exists(key)) continue;
    const g = paint(kind, stack);
    const H = g.length, W = g[0].length;
    const tex = scene.textures.createCanvas(key, W, H);
    const ctx = tex?.getContext();
    if (!tex || !ctx) continue;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const c = g[y][x];
      if (!c) continue;
      ctx.fillStyle = c; ctx.fillRect(x, y, 1, 1);
    }
    tex.refresh();
    tex.setFilter(Phaser.Textures.FilterMode.NEAREST);
  }
}
