/**
 * @file FarmPrefs.ts
 * @description 402차 — 텃밭 표시 설정(설정 「접근성」 → 텃밭). 사용자 「설정 창에서 조절할 수 있도록」.
 *
 * - 「텃밭 표시」(`farmMarks`): 그림만(기본 — 작물 · 흙 그림이 할 일을 말한다) · 모서리 점 · 할 일 그림(옛 아이콘).
 * - 「칸 카드」(`farmCardMode`): 밟으면 뜸(기본) · [F]를 누를 때만.
 * 값은 설정에 저장되고, 부팅과 설정 창이 `setFarmPrefs`로 넣는다(`SettingsScene.applyColorAssist`).
 */

export type FarmMarks = 'art' | 'pip' | 'icon';
export type FarmCardMode = 'step' | 'key';

let marks: FarmMarks = 'art';
let card: FarmCardMode = 'step';

export function farmMarks(): FarmMarks { return marks; }
export function farmCardMode(): FarmCardMode { return card; }

/** 저장본 값이 이상하면 기본값 */
export function setFarmPrefs(m: unknown, c: unknown): void {
  marks = m === 'pip' || m === 'icon' ? m : 'art';
  card = c === 'key' ? 'key' : 'step';
}

/** 다시 그릴지 가르는 서명 조각 */
export function farmPrefsSig(): string { return `${marks}|${card}`; }
