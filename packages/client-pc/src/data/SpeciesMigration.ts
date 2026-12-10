/**
 * 어종 id 마이그레이션 — 구세이브에 남은 폐기 어종 id를 현행 id로 옮긴다.
 *
 * 어종을 통폐합하면 이미 저장된 어획물·도감·쿨러 개체가 **존재하지 않는 id**를 가리키게 된다.
 * 그대로 두면 상세보기·도감·판매가 조회가 전부 폴백으로 떨어지므로, 로드 시점에 한 번 갈아끼운다.
 * (세이브 하위호환 원칙 — 유저 상태(중량·길이·신선도)는 그대로 두고 id만 바꾼다.)
 */

/** 폐기 어종 id → 대체 어종 id */
export const SPECIES_ID_MIGRATION: Readonly<Record<string, string>> = Object.freeze({
  // 171차 — '볼락'은 청볼락·황볼락을 아우르는 상위 이름이라 별도 종으로 두지 않는다(사용자 지시).
  //   구 일반 볼락의 형질(야간 상층 보일링)은 청볼락이 흡수했다.
  dark_banded_rockfish: 'blue_rockfish',
  // 378차 — 해루질 돌문어는 낚은 돌문어와 한 동물이다(core `FORAGE_SPECIES_ALIAS`). 채집물 표식(forageCatch)은 그대로 남는다
  octopus_vulgaris: 'octopus',
});

/** 어종 id 한 건을 현행 id로 옮긴다 (해당 없으면 원본 그대로). */
export function migrateSpeciesId(id: string | undefined): string | undefined {
  if (!id) return id;
  return SPECIES_ID_MIGRATION[id] ?? id;
}

/** 어획물 아이템 id 안에 박힌 어종 id까지 옮긴다 (`inv_catch_<speciesId>_<seq>` 규칙). */
export function migrateCatchItemId(itemId: string): string {
  for (const [from, to] of Object.entries(SPECIES_ID_MIGRATION)) {
    if (itemId.includes(from)) return itemId.replace(from, to);
  }
  return itemId;
}

/**
 * 288차 — 이름을 바로잡은 갯것(채집물). 옛 세이브의 가방 · 쿨러 칸은 이름을 글자로 들고 있어
 * 불러올 때 옛 이름 앞부분만 새 이름으로 바꾼다(크기 꼬리 「(6cm)」 · 유저 상태는 그대로).
 * id → [옛 이름들, 새 이름]
 */
export const FORAGE_NAME_MIGRATION: Readonly<Record<string, readonly [readonly string[], string]>> = Object.freeze({
  // 이 학명은 둥근성게다(보라성게는 heliocidaris) — 옛 「성게 (보라성게)」
  strongylocentrotus_nudus: [['성게 (보라성게)'], '둥근성게'] as const,
  // id · 그림 · 설명은 보라성게였는데 이름만 「말똥성게」였다
  heliocidaris_crassispina: [['말똥성게'], '보라성게'] as const,
});

/** 갯것 칸 이름 한 건을 현행 이름으로(해당 없으면 원본 그대로). */
export function migrateForageName(speciesId: string | undefined, name: string): string {
  const m = speciesId ? FORAGE_NAME_MIGRATION[speciesId] : undefined;
  if (!m) return name;
  for (const old of m[0]) if (name.startsWith(old)) return m[1] + name.slice(old.length);
  return name;
}
