/**
 * @file Intertidal380b.test.ts
 * @description 380(4) 지킴 시험 — 물가 띠 바깥은 진흙 몫만큼 펄로 바뀌고, 씨앗 두 띠는 그대로.
 */
import { describe, expect, it } from 'vitest';
import { intertidalKindAt, INTERTIDAL_SEED_BANDS, mudShareOf } from '../index.js';

describe('380(4) 바위 앞에서 펄로 바뀌는 띠', () => {
  it('씨앗 두 띠까지는 맞닿은 땅 바닥 그대로', () => {
    for (let b = 1; b <= INTERTIDAL_SEED_BANDS; b++) expect(intertidalKindAt(2, b, 1, 10, 10, 'k')).toBe(2);
  });
  it('무른 바닥 씨앗은 그대로 · 진흙 몫 0이면 바위 그대로', () => {
    expect(intertidalKindAt(1, 6, 0.7, 3, 4, 'k')).toBe(1);
    expect(intertidalKindAt(2, 6, 0, 3, 4, 'k')).toBe(2);
  });
  it('바깥 띠의 펄 비율 ≈ 진흙 몫(덩어리 단위 · 결정적)', () => {
    const share = mudShareOf('taean_area_anheung', 'chungnam_taean');
    expect(share).toBeGreaterThan(0.5);
    let soft = 0, n = 0;
    for (let r = 0; r < 600; r += 6) for (let c = 0; c < 600; c += 6) { n++; if (intertidalKindAt(2, 4, share, c, r, 'taean_anheung') === 1) soft++; }
    expect(Math.abs(soft / n - share)).toBeLessThan(0.08);
    expect(intertidalKindAt(2, 4, share, 37, 41, 'taean_anheung')).toBe(intertidalKindAt(2, 5, share, 36, 40, 'taean_anheung'));   // 같은 덩어리는 같은 바닥
  });
});
