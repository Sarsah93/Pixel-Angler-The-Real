/**
 * @file ForageLoss379.test.ts
 * @description 379차 — 채집 놀이 놓침 말의 조사가 이름 받침대로 붙는다(「갯강구이(가)」 → 「갯강구가」).
 */
import { describe, it, expect } from 'vitest';
import { forageLossLineKo } from './ForageMinigame.js';

describe('379 — 놓침 말 조사', () => {
  it('받침 없는 이름은 「가 · 를」', () => {
    expect(forageLossLineKo('갯강구', 'escaped')).toBe('갯강구가 바위 틈으로 달아났다.');
    expect(forageLossLineKo('소라', 'timeout')).toBe('머뭇거리는 사이 소라를 놓쳤다.');
  });
  it('받침 있는 이름은 「이 · 을」', () => {
    expect(forageLossLineKo('전복', 'clamped')).toBe('전복이 바위에 꽉 붙어 버렸다. 더는 못 떼겠다.');
    expect(forageLossLineKo('돌문어', 'torn')).toBe('너무 세게 당겼다 — 돌문어가 먹물을 쏘고 달아났다.');
    expect(forageLossLineKo('바지락', 'timeout')).toBe('머뭇거리는 사이 바지락을 놓쳤다.');
  });
  it('괄호 꼬리는 빼고 받침을 본다', () => {
    expect(forageLossLineKo('부지깽이(섬쑥부쟁이)', 'deeper')).toBe('부지깽이(섬쑥부쟁이)가 깊이 파고들어 버렸다.');
    expect(forageLossLineKo('산마늘(명이)', 'escaped')).toBe('산마늘(명이)이 바위 틈으로 달아났다.');
  });
  it('옛 「이(가)」 꼴이 남지 않는다', () => {
    for (const w of ['escaped', 'clamped', 'deeper', 'torn', 'timeout'] as const) expect(forageLossLineKo('꽃게', w)).not.toMatch(/\(가\)|\(를\)/);
  });
});
