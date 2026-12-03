/**
 * 345차 — 필드 캐릭터(점 1px · 3등신 · 관절 자세): 좌표 계약 · 방향 · 동작 프레임 · 부품 조합
 * (329 시험을 갈음한다 — 글자 지도가 사라지고 칸이 64 x 64가 되었다)
 */
import { describe, expect, it } from 'vitest';
import {
  CHAR_CELL, CHAR_DIRS, CHAR_FISH, CHAR_FOOT_Y, CHAR_FRAMES, CHAR_HAND_Y, CHAR_HEAD_TOP, CHAR_MOUTH_Y, CHAR_RUN_SEQ, CHAR_SCALE, CHAR_SEAT_Y, CHAR_SIT,
  HAIR_STYLES, charCfgKey, makeCharConfig, renderCharCell, renderCharSheet, starterOutfit,
  type CharConfig, type HatKind, type HeldKind, type OuterKind, type PantsKind, type ShirtKind, type ShoesKind,
} from './CharacterArt.js';

const N = CHAR_CELL;
const alpha = (c: Uint8ClampedArray, x: number, y: number): number => (x < 0 || y < 0 || x >= N || y >= N ? 0 : c[(y * N + x) * 4 + 3]);
const rgb = (c: Uint8ClampedArray, x: number, y: number): number => (c[(y * N + x) * 4] << 16) | (c[(y * N + x) * 4 + 1] << 8) | c[(y * N + x) * 4 + 2];
const rowHas = (c: Uint8ClampedArray, y: number): boolean => { for (let x = 0; x < N; x++) if (alpha(c, x, y)) return true; return false; };
const span = (c: Uint8ClampedArray, y: number): [number, number] => { let a = -1, b = -1; for (let x = 0; x < N; x++) if (alpha(c, x, y)) { if (a < 0) a = x; b = x; } return [a, b]; };
const cfgOf = (look: Parameters<typeof makeCharConfig>[0], outfit: Parameters<typeof makeCharConfig>[1] = {}): CharConfig =>
  makeCharConfig(look, { ...starterOutfit(look.sex ?? 'm'), ...outfit });
const same = (a: Uint8ClampedArray, b: Uint8ClampedArray): boolean => Buffer.from(a).equals(Buffer.from(b));

describe('345 좌표 계약(게임 쪽이 쓴다)', () => {
  const cfg = cfgOf({ sex: 'm' }, { shoes: 'sneakers' });
  it('칸 64 · 배율 1 — 화면 크기는 329(32칸 x 2배)와 같다', () => {
    expect(CHAR_CELL * CHAR_SCALE).toBe(64);
    expect([CHAR_HEAD_TOP, CHAR_FOOT_Y, CHAR_HAND_Y, CHAR_MOUTH_Y, CHAR_SEAT_Y]).toEqual([6, 61, 43, 22, 47]);
  });
  it('서 있을 때 머리끝은 6행 · 발 테두리는 61행 · 그 아래 두 줄은 비어 있다', () => {
    for (const d of CHAR_DIRS) {
      const c = renderCharCell(d, 0, cfg);
      expect(rowHas(c, CHAR_HEAD_TOP), `${d} 머리끝`).toBe(true);
      expect(rowHas(c, CHAR_HEAD_TOP - 1), `${d} 머리 위`).toBe(false);
      expect(rowHas(c, CHAR_FOOT_Y), `${d} 발`).toBe(true);
      expect(rowHas(c, CHAR_FOOT_Y + 1), `${d} 발 아래`).toBe(false);
    }
  });
  it('3등신 — 머리(머리끝 ~ 턱) 18줄 안팎 · 키 56줄', () => {
    const c = renderCharCell('down', 0, cfgOf({ sex: 'm', hairStyle: 'buzz' }, { shirt: 'none' }));
    expect(CHAR_FOOT_Y - CHAR_HEAD_TOP + 1).toBe(56);
    // 목(가장 좁은 줄)은 머리끝에서 17 ~ 20줄 아래
    let neck = -1, best = 99;
    for (let y = CHAR_HEAD_TOP + 14; y <= CHAR_HEAD_TOP + 22; y++) { const [a, b] = span(c, y); if (b - a < best) { best = b - a; neck = y; } }
    expect(neck - CHAR_HEAD_TOP).toBeGreaterThanOrEqual(17);
    expect(neck - CHAR_HEAD_TOP).toBeLessThanOrEqual(21);
  });
  it('손은 43행 언저리에 있다(정면 대기)', () => {
    const c = renderCharCell('down', 0, cfgOf({ sex: 'm' }));
    const [a, b] = span(c, CHAR_HAND_Y);
    expect(b - a).toBeGreaterThan(16);   // 양손이 몸 바깥에
  });
  it('오른쪽 = 왼쪽 그림의 좌우 뒤집기(모든 프레임)', () => {
    for (const f of CHAR_FRAMES) {
      const l = renderCharCell('left', f, cfg), r = renderCharCell('right', f, cfg);
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) for (let k = 0; k < 4; k++) expect(r[(y * N + x) * 4 + k]).toBe(l[(y * N + (N - 1 - x)) * 4 + k]);
    }
  });
});

describe('345 동작 프레임', () => {
  const cfg = cfgOf({ sex: 'f', hairStyle: 'bob' }, { shoes: 'sneakers' });
  it('프레임 15 · 시트 960 x 256', () => {
    expect(CHAR_FRAMES.length).toBe(15);
    const sh = renderCharSheet(cfg);
    expect([sh.w, sh.h]).toEqual([960, 256]);
  });
  it('옆모습 — 걷기 · 달리기 · 앉기 · 낚시 프레임이 모두 다르다', () => {
    const f = CHAR_FRAMES.map((k) => renderCharCell('left', k, cfg));
    for (let i = 0; i < f.length; i++) for (let j = i + 1; j < f.length; j++) expect(same(f[i], f[j]), `${i} ≠ ${j}`).toBe(false);
  });
  it('달리기는 걷기보다 다리가 넓게 벌어진다', () => {
    const w = (k: number): number => { let lo = N, hi = -1; for (let y = 50; y <= CHAR_FOOT_Y; y++) { const [a, b] = span(renderCharCell('left', k as never, cfg), y); if (a >= 0) { lo = Math.min(lo, a); hi = Math.max(hi, b); } } return hi - lo; };
    expect(w(CHAR_RUN_SEQ[0])).toBeGreaterThan(w(1));
  });
  it('앉기 — 옆모습은 허벅지가 앞으로 눕는다(무릎 줄이 서 있을 때보다 앞으로 넓다)', () => {
    const stand = renderCharCell('left', 0, cfg), sit = renderCharCell('left', CHAR_SIT, cfg);
    expect(span(sit, 43)[0]).toBeLessThan(span(stand, 43)[0] - 3);
  });
  it('낚시 동작은 낚싯대를 그린다 — 대가 셀 가장자리 쪽까지 뻗는다', () => {
    for (const d of CHAR_DIRS) for (const k of Object.values(CHAR_FISH)) {
      const c = renderCharCell(d, k, cfg);
      let far = 0;
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) if (alpha(c, x, y) && (Math.abs(x - 32) > 15 || y < 5 || y > CHAR_FOOT_Y)) far++;
      expect(far, `${d} ${k}`).toBeGreaterThan(0);
    }
  });
  it('아래로 걸을 때 디딤 프레임은 얼굴이 한 칸 돈다 — 눈 줄이 대기와 다르다', () => {
    const idle = renderCharCell('down', 0, cfg), l = renderCharCell('down', 1, cfg);
    let diff = 0;
    for (let x = 0; x < N; x++) if (rgb(idle, x, 18) !== rgb(l, x, 18)) diff++;
    expect(diff).toBeGreaterThan(2);
  });
});

describe('345 부품 조합', () => {
  it('머리 모양 8 × 모자 6 × 방향 4가 그려지고 셀 안에 머문다', () => {
    const hats: HatKind[] = ['none', 'cap', 'beanie', 'sun', 'bandana', 'visor'];
    for (const st of HAIR_STYLES) for (const h of hats) for (const d of CHAR_DIRS) {
      const c = renderCharCell(d, 0, cfgOf({ sex: 'f', hairStyle: st }, { hat: h }));
      expect(rowHas(c, CHAR_HEAD_TOP - 5), `${st} ${h} ${d}`).toBe(false);   // 모자 · 상투는 머리끝 위로 몇 줄 오른다
      for (let y = 0; y < N; y++) { expect(alpha(c, 0, y)).toBe(0); expect(alpha(c, N - 1, y)).toBe(0); }
    }
  });
  it('옷 · 신발 · 겉옷 · 든 것 조합마다 그림이 달라지고 캐시 키도 다르다', () => {
    const shirts: ShirtKind[] = ['none', 'tee', 'shirt', 'hoodie', 'knit'];
    const pants: PantsKind[] = ['none', 'jeans', 'shorts', 'waders', 'skirt'];
    const shoes: ShoesKind[] = ['none', 'sneakers', 'boots', 'rubber'];
    const outers: OuterKind[] = ['none', 'vest', 'apron', 'jacket'];
    const helds: HeldKind[] = ['none', 'rod', 'net', 'crate', 'gaff', 'can'];
    const seen = new Set<string>(), keys = new Set<string>();
    const add = (cfg: CharConfig): void => { seen.add(Buffer.from(renderCharCell('down', 0, cfg)).toString('base64')); keys.add(charCfgKey(cfg)); };
    for (const x of shirts) add(cfgOf({ sex: 'm' }, { shirt: x }));
    for (const x of pants) add(cfgOf({ sex: 'm' }, { shirt: 'tee', pants: x }));
    for (const x of shoes) add(cfgOf({ sex: 'm' }, { shirt: 'knit', shoes: x }));
    for (const x of outers) add(cfgOf({ sex: 'm' }, { shirt: 'shirt', outer: x }));
    for (const x of helds) add(cfgOf({ sex: 'm' }, { shirt: 'hoodie', held: x }));
    // 묶음마다 겹치는 한 벌(기본 한 벌)은 같은 그림 · 같은 키다 — 그림 수 = 키 수
    expect(seen.size).toBe(keys.size);
    expect(seen.size).toBe(shirts.length + pants.length + shoes.length + outers.length + helds.length - 4);
  });
  it('눈동자 「크게」는 정면만 바꾼다', () => {
    const big = cfgOf({ sex: 'f', pupil: 'large' }), small = cfgOf({ sex: 'f', pupil: 'small' });
    expect(same(renderCharCell('down', 0, big), renderCharCell('down', 0, small))).toBe(false);
    for (const d of ['left', 'up'] as const) expect(same(renderCharCell(d, 0, big), renderCharCell(d, 0, small)), d).toBe(true);
  });
  it('뒤에서는 얼굴이 보이지 않는다 — 입 색이 없다', () => {
    const c = cfgOf({ sex: 'm', mouth: 'open' });
    const back = renderCharCell('up', 0, c);
    for (let x = 0; x < N; x++) expect(rgb(back, x, CHAR_MOUTH_Y)).not.toBe(0x6a2832);
  });
});
