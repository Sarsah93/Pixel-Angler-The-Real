/**
 * @file BlindSideStain.ts
 * @description 410(5) — 넙치류 배(눈 없는 면)의 얼룩. 수조에서 자란 넙치 · 강도다리는 배에 갈색 얼룩이 부분 또는 대부분 번진다(흑화).
 * 바다에 놓아준 치어가 자란 것도 얼룩이 조금 남아 자연산과 가려진다. 도다리 · 개서대는 양식이 거의 없어 늘 흰 배다.
 */

/** 양식 · 치어 방류가 있는 넙치류 */
const HATCHERY: ReadonlySet<string> = new Set(['flatfish', 'flounder', 'starry_flounder']);
/** 낚은 것 가운데 놓아준 치어가 자란 몫(가안) */
export const RELEASED_FRY_SHARE = 0.12;

/** 같은 고기는 늘 같은 무늬 — 크기 · 무게로 0 ~ 1 값 둘을 뽑는다 */
function rolls(cm: number, g: number): [number, number] {
  const f = (k: number): number => { const s = Math.sin(cm * 12.9898 + g * 78.233 + k * 37.719) * 43758.5453; return s - Math.floor(s); };
  return [f(1), f(2)];
}

/** 배가 얼룩진 몫(0 = 새하얗다 ~ 1 = 다 물들었다) */
export function blindSideStain(f: { speciesId: string; lengthCm: number; weightG: number; catchMethod?: string }): number {
  if (!HATCHERY.has(f.speciesId)) return 0;
  const [a, b] = rolls(f.lengthCm, f.weightG);
  if (f.catchMethod === 'bought') return 0.3 + b * 0.55;
  return a < RELEASED_FRY_SHARE ? 0.06 + b * 0.2 : 0;
}
