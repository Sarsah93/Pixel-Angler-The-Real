/**
 * @file WeatherWear.ts
 * @description 359차 — 날씨 차림. 그 지역의 기온 · 비(실측 날씨)에 맞춰 마을 사람 · 행인의 옷을 바꾼다(주인공은 입은 그대로 — 사용자 결정).
 *
 * 사용자 결정(359):
 *  - 기온 네 단계 — 0℃ 아래 = 패딩 + 털모자 · 0 ~ 10℃ = 점퍼 + 니트 · 10 ~ 26℃ = 평소 · 26℃ 위 = 반팔 · 반바지 · 밀짚모자.
 *  - 비 — 일하는 사람(어시장 · 낚시 · 배 · 일꾼)은 우비, 나머지는 우산. 눈 = 같은 규칙 + 패딩(여섯째 벌 「눈」).
 *  - 이야기 인물은 겉옷 · 모자 · 든 것만 바뀐다 — 앞치마 · 가슴 장화 · 낚싯대는 그대로, 모자를 쓴 사람은 그 모자 그대로(표식).
 *    더위에는 소매만 짧아진다.
 *  - 실내(가게 · 집 안)는 평소 차림 — 추울 때 니트만.
 *  - 우산 색 — 절반은 투명 비닐, 나머지는 검정 · 남색 · 빨강 가운데 하나(사람마다 고정).
 * 미리 굽는 벌 = 평소 · 추움 · 쌀쌀 · 더움 · 비 · 눈(`WEATHER_WEARS`) — 이야기 인물 · 그림 묶음 모두.
 * 순수 함수(브라우저 · Phaser 없음).
 */
import type { CharConfig, CharOutfit } from './CharacterArt.js';

export type WeatherWear = 'normal' | 'cold' | 'cool' | 'hot' | 'rain' | 'snow';
export const WEATHER_WEARS: readonly WeatherWear[] = ['normal', 'cold', 'cool', 'hot', 'rain', 'snow'];

/** 기온 · 강수 → 차림(모르면 평소). 비 0.5mm 이상이면 비 · 그때 1℃ 이하면 눈 */
export function weatherWearOf(airC: number | null | undefined, rainMm: number | null | undefined): WeatherWear {
  const t = typeof airC === 'number' && Number.isFinite(airC) ? airC : 15;
  if ((rainMm ?? 0) >= 0.5) return t <= 1 ? 'snow' : 'rain';
  if (t < 0) return 'cold';
  if (t < 10) return 'cool';
  if (t > 26) return 'hot';
  return 'normal';
}

export interface WearWho { story: boolean; worker: boolean; seed: number }

const PADDING = [0x2a2d3a, 0x3d5a80, 0x5b6637, 0x9a3a32, 0xe8e2d4];
const BEANIE = [0x4a4550, 0x9a3a32, 0x3d5a80, 0xd1a72f, 0x5b6637];
const JACKET = [0x4a4550, 0x5e4228, 0x3d5a80, 0x5b6637];
/** 우산 — 투명 비닐(밝은 회청) 절반 · 검정 · 남색 · 빨강 */
export const UMBRELLA_COLORS = [0xdbe6ea, 0x2a2b2e, 0x2f3f6c, 0xb5332a] as const;
const RAINCOAT = 0xe0c22e;
/** 359(2) 바람이 이만큼(m/s) 넘으면 우산을 펴지 않는다 — 우산 쓰던 사람도 우비(사용자 결정 「바람 센 날은 안 펴」) */
export const UMBRELLA_WIND_MS = 8;
const pickBy = <T,>(arr: readonly T[], seed: number, salt: number): T => arr[((seed >>> salt) & 0xffff) % arr.length]!;
const LONG_SLEEVES = new Set(['hoodie', 'knit', 'shirt']);

/**
 * 날씨에 맞춰 옷을 바꾼 새 설정(원본은 그대로). `indoor` = 가게 · 집 안(평소 · 추우면 니트만).
 */
export function dressForWeather(cfg: CharConfig, wear: WeatherWear, who: WearWho, indoor = false, windy = false): CharConfig {
  if (wear === 'normal') return cfg;
  const o: CharOutfit = { ...cfg.outfit };
  const s = who.seed;
  const cold = wear === 'cold' || wear === 'snow';
  if (indoor) {
    if (!who.story && (cold || wear === 'cool') && o.shirt !== 'none') o.shirt = 'knit';
    return { ...cfg, outfit: o };
  }
  const keepOuter = who.story && o.outer === 'apron';   // 앞치마는 이야기 인물의 표식(어시장 행인은 패딩 · 우비로 갈아입는다)
  const keepHeld = o.held !== 'none';             // 낚싯대 · 뜰채 · 상자
  const hatFree = o.hat === 'none';
  if (cold) {
    if (!keepOuter) { o.outer = 'padding'; o.outerColor = pickBy(PADDING, s, 3); }
    if (hatFree || (!who.story && o.hat !== 'bandana')) { o.hat = 'beanie'; o.hatColor = pickBy(BEANIE, s, 7); }
    if (!who.story && o.shirt !== 'none') o.shirt = 'knit';
  } else if (wear === 'cool') {
    if (!keepOuter && (o.outer === 'none' || o.outer === 'vest')) { o.outer = 'jacket'; o.outerColor = pickBy(JACKET, s, 5); }
    if (!who.story && o.shirt !== 'none') o.shirt = 'knit';
  } else if (wear === 'hot') {
    if (LONG_SLEEVES.has(o.shirt)) o.shirt = 'tee';
    if (!who.story) {
      if (o.pants === 'jeans') o.pants = 'shorts';
      if (o.outer === 'jacket') o.outer = 'none';
      if (hatFree) { o.hat = 'sun'; o.hatColor = 0xd1a72f; }
    }
  }
  if (wear === 'rain' || wear === 'snow') {
    // 일하는 사람 = 우비(손이 비어야 일한다) · 앞치마를 지키는 이야기 인물과 손이 빈 사람 = 우산 · 무엇을 든 사람 = 우비
    const umbrella = !windy && !keepHeld && (!who.worker || (who.story && keepOuter));
    if (umbrella) { o.held = 'umbrella'; o.packColor = ((s >>> 13) & 1) === 0 ? UMBRELLA_COLORS[0] : pickBy(UMBRELLA_COLORS.slice(1), s, 11); }
    else if (!keepOuter) { o.outer = 'raincoat'; o.outerColor = RAINCOAT; }
  }
  return { ...cfg, outfit: o };
}
