/**
 * @file WeatherWear359.test.ts
 * @description 359 — 날씨 차림 규칙(사용자 결정): 기온 네 단계 · 비는 일하는 사람 우비 · 나머지 우산 · 눈 = 비 + 패딩 ·
 * 이야기 인물의 표식(모자 · 앞치마)은 그대로 · 실내는 평소(추우면 니트만).
 */
import { describe, expect, it } from 'vitest';
import { characterOf, castWearWho } from './CharacterCast.js';
import { dressForWeather, weatherWearOf, UMBRELLA_COLORS, WEATHER_WEARS } from './WeatherWear.js';

const dress = (id: string, w: Parameters<typeof dressForWeather>[1], fb?: Parameters<typeof characterOf>[1], indoor = false) =>
  dressForWeather(characterOf(id, fb), w, castWearWho(id, fb), indoor).outfit;

describe('기온 · 비 → 차림', () => {
  it('네 단계 기온과 비 · 눈', () => {
    expect(weatherWearOf(-3, 0)).toBe('cold');
    expect(weatherWearOf(5, 0)).toBe('cool');
    expect(weatherWearOf(18, 0)).toBe('normal');
    expect(weatherWearOf(30, 0)).toBe('hot');
    expect(weatherWearOf(12, 2)).toBe('rain');
    expect(weatherWearOf(0, 2)).toBe('snow');
    expect(weatherWearOf(undefined, undefined)).toBe('normal');
  });
  it('여섯 벌', () => expect(WEATHER_WEARS).toEqual(['normal', 'cold', 'cool', 'hot', 'rain', 'snow']));
});

describe('행인', () => {
  it('추우면 패딩 · 털모자 · 니트', () => {
    const o = dress('amb_x_3', 'cold', { role: 'tourist' });
    expect(o.outer).toBe('padding');
    expect(o.hat).toBe('beanie');
  });
  it('더우면 반팔 · 밀짚모자', () => {
    const o = dress('amb_x_4', 'hot', { role: 'tourist' });
    expect(['tee', 'none']).toContain(o.shirt);
  });
  it('비 — 손이 빈 일 안 하는 사람은 우산(투명 비닐 아니면 검정 · 남색 · 빨강)', () => {
    let umbrellas = 0;
    for (let i = 0; i < 40; i++) {
      const o = dress(`amb_t_${i}`, 'rain', { role: 'tourist' });
      if (o.held === 'umbrella') { umbrellas++; expect(UMBRELLA_COLORS).toContain(o.packColor); }
      else expect(o.outer).toBe('raincoat');
    }
    expect(umbrellas).toBeGreaterThan(20);
  });
  it('비 — 어시장 · 낚시꾼은 우비(앞치마도 벗는다)', () => {
    for (let i = 0; i < 20; i++) {
      const o = dress(`amb_m_${i}`, 'rain', { role: 'vendor' });
      expect(o.held === 'umbrella').toBe(false);
      expect(o.outer).toBe('raincoat');
    }
  });
  it('눈 = 우산 · 우비 + 패딩 또는 우비', () => {
    const o = dress('amb_s_1', 'snow', { role: 'tourist' });
    expect(o.held === 'umbrella' || o.outer === 'raincoat').toBe(true);
  });
  it('실내는 평소 — 추우면 니트만(겉옷 · 우산 없음)', () => {
    const base = characterOf('amb_i_1', { role: 'tourist' }).outfit;
    const o = dress('amb_i_1', 'snow', { role: 'tourist' }, true);
    expect(o.outer).toBe(base.outer);
    expect(o.held).toBe(base.held);
    expect(o.hat).toBe(base.hat);
  });
});

describe('이야기 인물', () => {
  it('표식 모자는 그대로(정옥선 두건 · 탁만수 밀짚모자)', () => {
    for (const w of WEATHER_WEARS) {
      expect(dress('okseon', w).hat).toBe('bandana');
      expect(dress('tak_mansu', w).hat).toBe('sun');
    }
  });
  it('평소면 그대로', () => expect(dress('okseon', 'normal')).toEqual(characterOf('okseon').outfit));
  it('앞치마를 지키는 인물은 비에 우산(앞치마 그대로)', () => {
    const base = characterOf('okseon').outfit;
    const o = dress('okseon', 'rain');
    if (base.outer === 'apron') { expect(o.outer).toBe('apron'); expect(o.held === 'umbrella' || base.held !== 'none').toBe(true); }
  });
});
