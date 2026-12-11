/**
 * @file SaveEpoch.ts
 * @description 세이브 세대 — 큰 업데이트마다 옛 저장 기록을 통째로 비운다(출시 전 방침 · 342차).
 *
 * 사용자 지시(2026-12-02): 「큰 업데이트(세이브 파일에 큰 영향을 주는)마다, 옛 세이브는 다 초기화하는 작업을 진행하자. 아직 출시 전이니까.」
 *
 * - `SAVE_EPOCH`를 1 올리면, 그보다 낮은 세대로 저장된 브라우저는 다음에 켤 때 저장 슬롯(1 ~ 3 · 옛 단일 키)을 모두 지운다.
 * - 지운 사람에게는 타이틀에서 한 번 알린다(`takeSaveResetNotice` — 지울 저장이 있었을 때만).
 * - 설정(음량 · 글꼴 · 접근성) · 여럿이 하기 서버 주소 · 시세 캐시는 저장 기록이 아니다 — 그대로 둔다.
 * - 세대가 **더 높은** 브라우저(새 빌드를 쓰다 옛 빌드로 돌아온 경우)는 건드리지 않는다 — 빌드를 오갈 때마다 지워지지 않게.
 *
 * 올리는 때(스킬 `save-migration` 「세이브 세대」): 지도 좌표 · 가게 · 건물 자리가 통째로 바뀔 때, 아이템 id 체계를 크게 갈 때,
 * 세이브 구조를 바꿔 옮기는 코드가 길어질 때. 필드 하나를 더하는 작은 변경은 올리지 않는다(시드 백필 `??`로 잇는다).
 * 올릴 때는 `SAVE_EPOCH_NOTES`에 「무엇이 바뀌었나」 한 줄을 사람 말로 적는다 — 기록용(알림 창은 `SAVE_RESET_NOTICE` 두 줄 고정).
 */

/**
 * 지금 세대. 2 = 342차 지도 재설계(속초의 길 · 건물 · 가게 자리가 통째로 바뀌었다) ·
 * 3 = 343차 안쪽 시가지 길 다시 놓기(큰길 넷 · 블록 격자 · 둥근 교차로 · 시장 건물 — 가게 524곳의 문 자리가 다시 바뀌었다) ·
 * 4 = 344차 바닷가 지역 16곳 모두 다시 놓기(속초 남쪽 · 부산 · 울산 · 포항 · 거제 · 여수 · 태안 · 제주 · 울릉 · 독도 · 인천 — 가게 문 자리가 바뀌었다) ·
 * 5 = 364차 반려동물(집 고양이 한 마리 → 고양이 · 강아지 칸 · 첫 고양이는 이야기로 들인다 — 사용자 결정 「세이브 세대」)
 */
export const SAVE_EPOCH = 5;

/** 저장 기록을 비웠을 때 타이틀 알림 글(사용자 지시 2026-12-11 — 두 줄 고정) */
export const SAVE_RESET_NOTICE = '업데이트로 인해, 이전 저장 기록을 이어 쓸 수 없습니다.\n저장 기록을 비웠으므로, 새로 시작해 주세요.';

/** 세대마다 「무엇이 바뀌었나」(기록 — 2026-12-11부터 알림 창에는 싣지 않는다 · 개발 용어 금지) */
export const SAVE_EPOCH_NOTES: Readonly<Record<number, string>> = {
  2: '속초의 길과 건물, 가게 자리가 새로 놓였습니다.',
  3: '속초 시가지의 길이 곧게 다시 놓이고, 중앙시장이 큰 시장 건물이 되었습니다.',
  4: '모든 바닷가 마을의 길과 건물, 가게 자리가 반듯하게 새로 놓였습니다.',
  5: '반려동물이 생겼습니다. 집 고양이와 강아지를 이야기 속에서 만나 들일 수 있습니다.',
};

const EPOCH_KEY = 'tra_save_epoch';
const NOTICE_KEY = 'tra_save_reset_notice';
const isSaveKey = (k: string): boolean => k === 'tra_save_v1' || k.startsWith('tra_save_slot_');

/**
 * 세대를 맞춘다 — 저장된 세대가 낮으면 저장 기록을 비운다. `GameState`를 만들기 전에 한 번 부른다.
 * @returns 이번에 비웠는가
 */
export function enforceSaveEpoch(): boolean {
  try {
    const keys: string[] = [];
    for (let i = 0; i < localStorage.length; i++) { const k = localStorage.key(i); if (k && isSaveKey(k)) keys.push(k); }
    const raw = localStorage.getItem(EPOCH_KEY);
    // 세대 표시가 없는 브라우저: 저장이 있으면 세대 표시가 생기기 전(1)의 것, 없으면 처음 온 사람이다
    const stored = raw === null ? (keys.length ? 1 : SAVE_EPOCH) : Number(raw) || 1;
    if (stored >= SAVE_EPOCH) {
      if (raw === null) localStorage.setItem(EPOCH_KEY, String(SAVE_EPOCH));
      return false;
    }
    for (const k of keys) localStorage.removeItem(k);
    localStorage.setItem(EPOCH_KEY, String(SAVE_EPOCH));
    if (keys.length) localStorage.setItem(NOTICE_KEY, String(SAVE_EPOCH));
    console.log(`[SaveEpoch] 세대 ${stored} → ${SAVE_EPOCH} — 저장 기록 ${keys.length}개를 비웠다.`);
    return keys.length > 0;
  } catch {
    return false;   // 저장소를 못 쓰는 환경(사생활 보호 창 등) — 지울 것도 없다
  }
}

/** 타이틀이 한 번 띄울 알림 글 — 없으면 null. 읽는 순간 지운다(다시 뜨지 않는다) */
export function takeSaveResetNotice(): string | null {
  try {
    const raw = localStorage.getItem(NOTICE_KEY);
    if (raw === null) return null;
    localStorage.removeItem(NOTICE_KEY);
    // 381 B 뒤 — 사용자 지시로 두 줄 고정 글(무엇이 바뀌었나는 알리지 않는다 — `SAVE_EPOCH_NOTES`는 기록으로만 남는다)
    return SAVE_RESET_NOTICE;
  } catch {
    return null;
  }
}
