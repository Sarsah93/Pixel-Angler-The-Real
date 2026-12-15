/**
 * @file ColorMix.ts
 * @description 385 — 두 RGB 정수 색을 t만큼 섞는다. `PropArt`(Phaser를 부른다)에서 떼어 냈다 —
 *   바닥 그림 일꾼(`townWorker` → `TownArt`)이 Phaser 없이 이 함수만 쓰게.
 */
export function mix(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 255, ag = (a >> 8) & 255, ab = a & 255;
  const br = (b >> 16) & 255, bg = (b >> 8) & 255, bb = b & 255;
  return (Math.round(ar + (br - ar) * t) << 16) | (Math.round(ag + (bg - ag) * t) << 8) | Math.round(ab + (bb - ab) * t);
}
