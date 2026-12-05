/**
 * 358 — 이름 없는 사람(가게 · 행인 · 엑스트라 · 가게 안 사람)은 미리 구운 그림 묶음(`CAST_BANK`)에서 생김새 · 옷 종류를 고른다.
 * 옷 색은 사람마다(팔레트 교체) · 나이대 대표 나이가 붙는다(복셀 나이 체형).
 */
import { describe, expect, it } from 'vitest';
import { CAST_AGE_YEARS, CAST_BANK, castBankConfigs, characterOf, isAnonymousCastId } from './CharacterCast.js';

const shape = (c: ReturnType<typeof characterOf>): string => {
  const o = c.outfit;
  return JSON.stringify([c.look, o.shirt, o.pants, o.shoes, o.hat, o.outer, o.gloves, o.pack, o.held, c.age]);
};

describe('358 이름 없는 사람의 그림 묶음', () => {
  it('이름 없는 id를 가른다 — 이야기 인물 id는 아니다', () => {
    expect(isAnonymousCastId('poi_123')).toBe(true);
    expect(isAnonymousCastId('amb_sokcho_3')).toBe(true);
    expect(isAnonymousCastId('extra:a:b')).toBe(true);
    expect(isAnonymousCastId('trigger:x')).toBe(true);
    expect(isAnonymousCastId('shop_9:0')).toBe(true);
    expect(isAnonymousCastId('okseon')).toBe(false);
    expect(isAnonymousCastId('oh_sechan')).toBe(false);
    expect(isAnonymousCastId('mp_abc')).toBe(false);
  });
  it('묶음 수 = 나이대마다 원형 × 벌 × 남녀 · 모양은 서로 다르다', () => {
    const n = Object.values(CAST_BANK).reduce((a, b) => a + b.arches.length * b.variants, 0) * 2;
    const all = castBankConfigs();
    expect(all.length).toBe(n);
    expect(new Set(all.map(shape)).size).toBe(n);
  });
  it('이름 없는 사람 2,000명의 모양은 묶음 안에 든다 · 같은 id는 늘 같다 · 옷 색은 갈린다', () => {
    const bank = new Set(castBankConfigs().map(shape));
    const roles = ['vendor', 'office', 'crew', 'official', 'student', 'worker', 'camper', 'angler', 'cook', 'captain'] as const;
    const colors = new Set<number>();
    for (let i = 0; i < 2000; i++) {
      const id = `poi_${i}`;
      const c = characterOf(id, { role: roles[i % roles.length] });
      expect(bank.has(shape(c))).toBe(true);
      expect(shape(characterOf(id, { role: roles[i % roles.length] }))).toBe(shape(c));
      colors.add(c.outfit.shirtColor);
    }
    expect(colors.size).toBeGreaterThan(5);
  });
  it('나이대 대표 나이가 붙는다(이야기 인물 · 묶음 모두)', () => {
    expect(characterOf('tak_saebyeok').age).toBe(CAST_AGE_YEARS.child);
    expect(characterOf('okseon').age).toBe(CAST_AGE_YEARS.elder);
    expect(characterOf('extra:x:y', { age: 'child', sex: 'f', role: 'student' }).age).toBe(CAST_AGE_YEARS.child);
  });
});
