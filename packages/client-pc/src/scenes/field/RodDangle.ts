/**
 * @file RodDangle.ts
 * @description 361 세워 든 낚싯대 끝에 매단 찌 · 루어 — 걸으면 뒤로 끌리고, 멈추면 앞으로 흔들리다 잦아든다(주인공 · 마을 사람).
 *
 * 사용자 결정(361 — 시안 `docs/mockups/rod361/`):
 *  - 줄은 짧게(대 끝 바로 아래 5칸) — 대 끝이 머리 바로 위라 줄이 길면 정면 · 뒤에서 머리 · 몸에 가린다. 짧으면 네 방향 모두 머리 위에서 보인다.
 *  - 매다는 것은 채비대로 — 찌(구멍찌 · 막대찌 · 수중찌) · 찌가 없으면 루어나 봉돌 · 바늘 · 빈 대면 아무것도 없다. 마을 사람은 구멍찌.
 *  - 흔들림은 실시간 — 줄 끝을 진자로 매 프레임 계산한다(중력 · 공기 저항 · 줄 길이 묶기). 방향을 바꾸면 대 끝이 옮겨 가 휙 돈다.
 * 대 끝 자리는 텍스처를 만들 때 칸마다 적어 둔 것(`rodTipAt` — 굽기가 남긴 표시)이다. 칸 단위로 찍어 도트가 흐려지지 않게 한다.
 *
 * 369(사용자 결정 「추천대로」):
 *  - 진자는 3D다 — 좌우(x) · 바닥 깊이(d · 남쪽 +) · 높이(z · 아래 +). 화면 평면 진자는 위아래로 걸으면 흔들림이 0이었다.
 *    대 끝의 화면 y 움직임을 바닥 깊이 움직임으로 보고, 매단 것이 뒤로 끌리면 화면에서 줄이 길어 / 짧아 보인다(`DEPTH_K`).
 *  - 실측 바람이 옆으로 민다(core `carryWindAccel` — 풍속² · 돌풍) — 주인공 · 마을 사람 모두.
 *  - 주인공의 거두기: 훅 키퍼면 대 끝에 아무것도 없고(손 위에 걸림) · 감아올리면 끝 가이드 바로 아래 붙어 흔들리지 않고 ·
 *    줄이 감기면 대 끝에 감긴 줄과 붙은 채비가 보인다(InventoryStore `effectiveRigStow` · `rodTipWrapped`).
 */
import Phaser from 'phaser';
import { charDepthAt, liveCharacterImages, rodTipAt } from '../../ui/CharacterSprite.js';
import { DEPTH_COT, DEPTH_CP, DEPTH_SP } from '../../vox/depth.js';
import { InventoryStore, isSubFloatItem } from '../../store/InventoryStore.js';
import { carryWindAccel } from '@tra/core';

/** 매다는 것 — 구멍찌 · 막대찌 · 수중찌 · 루어 · 봉돌 · 바늘 · 없음 */
export type DangleKind = 'ball' | 'stick' | 'sub' | 'lure' | 'sinker' | 'hook' | 'none';

/**
 * 줄 길이(칸) · 중력(칸/s²) · 공기 저항(1/s) · 대 끝에 대한 줄 끝의 빠르기 상한(칸/s).
 * 게임 걸음(약 200칸/s)이 시안(95)보다 빨라 시안 값이면 멈출 때 찌가 대 끝을 넘어 돈다 — 중력 · 저항을 올리고 상한을 둔다.
 */
const LINE_CELLS = 5, GRAVITY = 2000, DRAG = 3.5, REL_MAX = 70;
const LINE_COLOR = 0x282c34, LINE_ALPHA = 0.75;
/** 369 — 바닥 깊이가 화면 y로 비치는 비율(높이는 1:1 · 바닥 깊이는 비스듬히 보여 반쯤) */
const DEPTH_K = 0.5;
/** 369 — 매단 것마다 바람을 받는 정도(넓고 가벼운 찌 1 · 무거운 봉돌 · 루어는 덜 날린다) */
const WIND_K: Record<DangleKind, number> = { ball: 1, stick: 0.9, sub: 0.6, hook: 0.7, lure: 0.35, sinker: 0.3, none: 0 };

/** 칸 그림(왼쪽 위 = 줄 끝 바로 아래 · 가운데 열 0) — 글자 → 색 */
const SHAPES: Record<Exclude<DangleKind, 'none'>, { rows: string[]; ox: number }> = {
  ball: { rows: ['.k.', '#ab#', '#bc#', '.##.', '.k.'], ox: 1 },   // 구멍찌 — 지름 4 · 위 고리 · 아래 도래
  stick: { rows: ['rr', 'rr', 'yy', 'ww', 'ws', 'ws', 'ws', 'kk'], ox: 1 },   // 막대찌 — 머리 빨강 · 노랑 띠 · 흰 몸
  sub: { rows: ['k', 'gG', 'gG', 'gG', 'k'], ox: 0 },   // 수중찌 — 짙은 녹회색
  lure: { rows: ['k', 'mM', 'mM', 'mM', 'm', 'k'], ox: 0 },   // 루어 — 은빛 몸 · 짙은 등
  sinker: { rows: ['k', 'n', 'nN', 'nN', 'N'], ox: 0 },   // 봉돌
  hook: { rows: ['k', 'h', 'h.h', '.h'], ox: 0 },   // 바늘
};
const PALETTE: Record<string, number> = {
  '#': 0x96341a, a: 0xff963c, b: 0xe4601c, c: 0xc84e14, k: 0x2a2c30,
  r: 0xcc1e1e, y: 0xfadc28, w: 0xf0f0eb, s: 0xc8c8c3,
  g: 0x4e5e52, G: 0x37443a, m: 0xc9d2dc, M: 0x5a6e86, n: 0x6b6f75, N: 0x45484d, h: 0x9aa0a8,
};

/**
 * 362 매단 것 한 개를 칸 격자로 찍는다 — (x, y) = 줄 끝(그림 왼쪽 위 열 기준점) · u = 한 칸 크기 · flip = 좌우 뒤집기(루어 · 에기가 빙글 돈다).
 * 던질 때의 날아가는 채비 · 대 끝에 매단 채비(`RodCastView`)도 같은 그림을 쓴다.
 */
export function drawRigShape(g: Phaser.GameObjects.Graphics, kind: DangleKind, x: number, y: number, u: number, flip = false): void {
  if (kind === 'none') return;
  const sh = SHAPES[kind];
  sh.rows.forEach((row, j) => [...row].forEach((ch, i) => {
    const c = PALETTE[ch];
    if (c === undefined) return;
    const ix = flip ? sh.ox - i : i - sh.ox;
    g.fillStyle(c, 1).fillRect(x + ix * u, y + (1 + j) * u, u, u);
  }));
}

/** 369 — x 좌우 · d 바닥 깊이(남쪽 +) · z 대 끝 아래로 내려온 높이(아래 +) — 대 끝 자리(tx, ty)는 화면 좌표, 매단 것은 대 끝에 대한 3D 자리 */
interface State { g: Phaser.GameObjects.Graphics; x: number; d: number; z: number; vx: number; vd: number; vz: number; tx: number; ty: number; kind: DangleKind; seen: number }

/** 주인공이 지금 매단 것 — 채비대로(사용자 결정) */
export function playerDangleKind(): DangleKind {
  const inv = InventoryStore;
  if (inv.rigMode === 'lure') return inv.lureId || inv.jigHeadId ? 'lure' : 'none';
  const f = inv.rigFloat;
  if (f) return /막대|전자|장찌|고추|민물/.test(f.name) ? 'stick' : 'ball';
  const rig = inv.rig;
  const sub = rig.subFloat ? inv.find(rig.subFloat) : undefined;
  if (sub && isSubFloatItem(sub)) return 'sub';
  if (rig.sinker) return 'sinker';
  if (rig.hook) return 'hook';
  // 카드 채비 · 참돔 타이라바 같은 묶음 채비 — 봉돌 무게로 보인다
  if (inv.rigTree.nodes.some((n) => n.itemId && n.slot !== 'main_line' && n.slot !== 'leader')) return 'sinker';
  return 'none';
}

export class RodDangle {
  private states = new Map<Phaser.GameObjects.Image, State>();
  private playerKind: DangleKind = 'none';
  private kindAge = 1e9;
  /** 369 — 지금 바람(m/s · 불어오는 쪽) — 씬이 1초마다 넣는다 */
  private windMs = 0;
  private windFrom = 0;

  /** 369 — 바람을 넣는다(씬 · 1초마다) */
  setWind(ms: number, fromDeg: number): void { this.windMs = ms; this.windFrom = fromDeg; }

  /**
   * 프레임 끝(POST_UPDATE — 사람 그림이 이번 프레임 자리로 옮겨진 뒤)에 계산 · 그린다.
   * 씬 update 안에서 그리면 사람 그림이 그 뒤에 옮겨져 걷는 동안 찌가 한 프레임 뒤처져 대 끝과 떨어져 보였다.
   */
  constructor(private readonly scene: Phaser.Scene) {
    scene.events.on(Phaser.Scenes.Events.POST_UPDATE, this.onPostUpdate, this);
  }

  private onPostUpdate(_time: number, delta: number): void {
    this.update(delta, this.scene.cameras.main.worldView);
  }

  update(dtMs: number, view: Phaser.Geom.Rectangle): void {
    const dt = Math.min(dtMs, 100) / 1000;
    // 채비는 자주 바뀌지 않는다 — 0.5초마다 다시 읽는다
    this.kindAge += dtMs;
    if (this.kindAge > 500) { this.kindAge = 0; try { this.playerKind = playerDangleKind(); } catch { this.playerKind = 'none'; } }
    const stamp = this.scene.time.now;
    for (const img of liveCharacterImages()) {
      if (img.scene !== this.scene) continue;
      const tip = img.active && img.visible ? rodTipAt(img) : undefined;
      const kind: DangleKind = tip ? (tip.player ? this.playerKind : 'ball') : 'none';
      let st = this.states.get(img);
      if (!tip || kind === 'none' || !view.contains(img.x, img.y - 30)) { if (st) st.g.setVisible(false); continue; }
      // 칸 → 세계 — 프레임 왼쪽 위 + 프레임 px × 표시 배율 · 한 칸(u) = 표시 폭 / 64
      const sx = img.displayWidth / img.frame.width, sy = img.displayHeight / img.frame.height;
      const left = img.x - img.displayWidth * img.originX, top = img.y - img.displayHeight * img.originY;
      const u = img.displayWidth / 64, L = LINE_CELLS * u;
      const tx = left + tip.x * sx, ty = top + tip.y * sy;
      if (!st) {
        const g = this.scene.add.graphics();
        st = { g, x: tx, d: ty, z: L, vx: 0, vd: 0, vz: 0, tx, ty, kind, seen: stamp };
        this.states.set(img, st);
        img.once(Phaser.GameObjects.Events.DESTROY, () => { g.destroy(); this.states.delete(img); });
      }
      // 369 — 주인공의 거두기 · 감김
      const stow = tip.player ? InventoryStore.effectiveRigStow : 'hang';
      const wrapped = tip.player && InventoryStore.rodTipWrapped;
      if (stow === 'keeper') { st.g.setVisible(false); this.rest(st, tx, ty, L); st.seen = stamp; continue; }
      if (stow === 'reeled' || wrapped) {
        this.rest(st, tx, ty, L); st.kind = kind; st.seen = stamp;
        this.drawStuck(st, img, u, left, top, wrapped);
        continue;
      }
      // 순간이동(지역 이동 · 문 드나듦)은 곧게 매단 채로 다시 시작
      if (Math.hypot(tx - st.tx, ty - st.ty) > 30 * u) this.rest(st, tx, ty, L);
      // 진자(3D) — 대 끝은 이번 프레임 동안 곧게 옮겨 간다고 보고(화면 y 움직임 = 바닥 깊이 움직임),
      //   매단 것을 중력(z) · 공기 저항 · 바람으로 밀어 대 끝에서 L만큼으로 묶는다(작은 단계로 쪼갠다)
      const steps = 8, h = dt / steps, ptx = st.tx, pty = st.ty;
      const tvx = dt > 0 ? (tx - ptx) / dt : 0, tvd = dt > 0 ? (ty - pty) / dt : 0;
      const wind = carryWindAccel(this.windMs, this.windFrom, stamp / 1000 + (img.x % 97) * 0.07);
      for (let k = 1; k <= steps && h > 0; k++) {
        const kx = ptx + ((tx - ptx) * k) / steps, kd = pty + ((ty - pty) * k) / steps;
        st.vz += GRAVITY * u * h;
        st.vx += wind.x * WIND_K[kind] * u * h; st.vd += wind.d * WIND_K[kind] * u * h;
        const damp = Math.exp(-DRAG * h);
        st.vx *= damp; st.vd *= damp; st.vz *= damp;
        // 대 끝에 대한 빠르기 상한 — 멈춘 순간 찌가 대 끝을 넘어 돌지 않게
        const rx = st.vx - tvx, rd = st.vd - tvd, rz = st.vz, rs = Math.hypot(rx, rd, rz), cap = REL_MAX * u;
        if (rs > cap) { st.vx = tvx + (rx / rs) * cap; st.vd = tvd + (rd / rs) * cap; st.vz = (rz / rs) * cap; }
        let nx = st.x + st.vx * h, nd = st.d + st.vd * h, nz = st.z + st.vz * h;
        const dx = nx - kx, dd = nd - kd, l = Math.hypot(dx, dd, nz) || 1;
        nx = kx + (dx / l) * L; nd = kd + (dd / l) * L; nz = (nz / l) * L;
        st.vx = (nx - st.x) / h; st.vd = (nd - st.d) / h; st.vz = (nz - st.z) / h;
        st.x = nx; st.d = nd; st.z = nz;
      }
      st.tx = tx; st.ty = ty; st.kind = kind; st.seen = stamp;
      this.draw(st, img, u, left, top);
    }
    // 화면에서 사라진 사람의 것은 감춘다
    for (const st of this.states.values()) if (st.seen !== stamp) st.g.setVisible(false);
  }

  /** 곧게 매단 채로 되돌린다(순간이동 · 거두기 동안) */
  private rest(st: State, tx: number, ty: number, L: number): void {
    st.x = tx; st.d = ty; st.z = L; st.vx = st.vd = st.vz = 0; st.tx = tx; st.ty = ty;
  }

  /** 369 — 감아올린 채비(끝 가이드 바로 아래) · 감긴 줄(대 끝에 감긴 줄 + 붙은 채비) — 흔들리지 않는다 */
  private drawStuck(st: State, img: Phaser.GameObjects.Image, u: number, left: number, top: number, wrapped: boolean): void {
    const g = st.g;
    g.clear().setVisible(true).setDepth(img.depth + 0.0005);
    const x0 = Math.round((st.tx - left) / u), y0 = Math.round((st.ty - top) / u);
    if (!wrapped) { drawRigShape(g, st.kind, left + x0 * u, top + y0 * u, u); return; }
    // 줄이 대 끝을 감싸 좌우로 번갈아 감긴다 · 채비는 대 옆에 붙어 멈춘다
    g.fillStyle(LINE_COLOR, 0.9);
    for (const [dx, dy] of [[-1, 0], [1, 1], [-1, 2], [1, 3], [-1, 4]] as const) g.fillRect(left + (x0 + dx) * u, top + (y0 + dy) * u, u, u);
    drawRigShape(g, st.kind, left + (x0 + 2) * u, top + (y0 + 2) * u, u);
  }

  /** 줄(1칸 점) + 매단 것 — 사람 칸 격자에 맞춰 찍는다(도트가 흐려지지 않게) · 머리 위라 사람 앞에 그린다 */
  private draw(st: State, img: Phaser.GameObjects.Image, u: number, left: number, top: number): void {
    const g = st.g;
    g.clear().setVisible(true).setDepth(img.depth + 0.0005);
    const cx = (wx: number) => Math.round((wx - left) / u), cy = (wy: number) => Math.round((wy - top) / u);
    // 369 — 3D 자리 → 화면: 높이(z)는 그대로 아래로, 바닥 깊이(d − 대 끝)는 DEPTH_K만큼
    const sy = st.ty + st.z + (st.d - st.ty) * DEPTH_K;
    const x0 = cx(st.tx), y0 = cy(st.ty), x1 = cx(st.x), y1 = cy(sy);
    const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0), 1);
    // 371(2) 입체 가림 — 사용자 리포트 「뒷모습일 때 … 캐릭터보다 앞에서 보임」. 대 끝 픽셀의 깊이(주인공 그림 깊이 지도)에서
    //   내려온 만큼(높이가 낮아짐) · 앞으로 나온 만큼 깊이를 세어, 몸 · 머리보다 뒤면 찍지 않는다. 깊이 지도가 없는 사람(마을 사람)은 그대로.
    const wTip = charDepthAt(img, st.tx, st.ty);
    const hidden = (wx: number, wy: number, k: number): boolean => {
      if (wTip === null) return false;
      const w = wTip - st.z * k * (DEPTH_SP / DEPTH_CP) + (st.d - st.ty) * k * DEPTH_COT;
      const dd = charDepthAt(img, wx + 0.5 * u, wy + 0.5 * u);
      return dd !== null && dd > w + 1.5;
    };
    g.fillStyle(LINE_COLOR, LINE_ALPHA);
    for (let k = 1; k <= n; k++) {
      const px = Math.round(x0 + ((x1 - x0) * k) / n), py = Math.round(y0 + ((y1 - y0) * k) / n);
      if (hidden(left + px * u, top + py * u, k / n)) continue;
      g.fillRect(left + px * u, top + py * u, u, u);
    }
    if (!hidden(left + x1 * u, top + y1 * u, 1)) drawRigShape(g, st.kind, left + x1 * u, top + y1 * u, u);
  }

  destroy(): void {
    this.scene.events.off(Phaser.Scenes.Events.POST_UPDATE, this.onPostUpdate, this);
    for (const st of this.states.values()) st.g.destroy();
    this.states.clear();
  }
}
