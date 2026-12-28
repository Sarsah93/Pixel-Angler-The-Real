/**
 * @file Multiplayer.ts
 * @description 싱글/멀티 플레이 공통 규격 (143차 신설)
 *
 * 멀티는 **호스트가 세션을 열고 같은 세션에 모인 사람들이 한 세계를 공유**하는 구조다.
 * 세션이 곧 서버 한 칸이므로 **캐릭터 이름은 세션 안에서 유일**해야 한다.
 *
 * 이 파일은 클라이언트(`@tra/client-pc`)와 서버(`@tra/server`)가 **같이 읽는 계약**이다.
 * 전송 수단(HTTP·소켓)은 여기서 정하지 않는다 — 주고받는 모양만 정의한다.
 */

import type { CharConfig } from '../art/CharacterArt.js';
import type { WorldObjectState } from './HomeBase.js';

/** 플레이 방식 */
export type GameMode = 'single' | 'multi';

/** 세션 코드 길이 — 사람이 불러주기 좋은 6자리 */
export const SESSION_CODE_LEN = 6;
/** 세션 코드 문자 집합 — 0/O, 1/I 처럼 헷갈리는 글자는 뺀다 */
export const SESSION_CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

/** 기본 서버 주소 (로컬 호스트) */
export const MP_DEFAULT_SERVER = 'http://localhost:4000';

/** 자리 비움 판정 — 이 시간 동안 소식이 없으면 접속이 끊긴 것으로 본다 */
export const MP_PRESENCE_TIMEOUT_MS = 30_000;
/** 위치를 알리는 주기 */
export const MP_PRESENCE_INTERVAL_MS = 1_000;

/** 캐릭터 이름 길이 제한 — 캐릭터 만들기 입력과 같은 값 */
export const CHAR_NAME_MAX = 8;

/** 이름 중복 판정용 정규화 키 — 앞뒤 공백·중복 공백·대소문자 차이는 같은 이름으로 본다 */
export function characterNameKey(name: string): string {
  return name.trim().replace(/\s+/g, ' ').toLowerCase();
}

export interface NameValidation {
  ok: boolean;
  /** 화면에 그대로 띄울 한국어 사유 (ok=false일 때만) */
  reasonKo?: string;
}

/** 형식 검사 — 중복 검사와 별개(서버가 알 필요 없는 것) */
export function validateCharacterName(name: string): NameValidation {
  const t = name.trim();
  if (t.length === 0) return { ok: false, reasonKo: '이름을 입력하세요.' };
  if (t.length > CHAR_NAME_MAX) return { ok: false, reasonKo: `이름은 ${CHAR_NAME_MAX}자까지 쓸 수 있습니다.` };
  if (/[^\p{L}\p{N} ]/u.test(t)) return { ok: false, reasonKo: '이름에는 글자와 숫자만 쓸 수 있습니다.' };
  return { ok: true };
}

// ═══════════════════════════════════════════════════════
// 주고받는 모양
// ═══════════════════════════════════════════════════════

/** 세션에 들어와 있는 한 사람 (다른 사람에게 보이는 몫) */
export interface MpPeer {
  playerId: string;
  name: string;
  /** 지금 있는 지역 id — 같은 지역일 때만 화면에 보인다 */
  regionId: string;
  x: number;
  y: number;
  /** 바라보는 방향 — 스프라이트 프레임 선택용 */
  facing: 'down' | 'up' | 'left' | 'right';
  moving: boolean;
  /**
   * 캐릭터 외형 (145차). 입장할 때 한 번 올리고 서버가 들고 있다가 그대로 되돌려 준다 —
   * 구 구현은 `characterOf('mp_' + playerId)`로 id에서 얼굴을 지어냈다(본인이 만든 얼굴과 무관).
   */
  look?: CharConfig;
  /** 지금 무엇을 하는가 (145차) — 없으면 필드로 본다 */
  activity?: MpActivity;
  /** 남에게 보이는 프로필 (146차 — 정보 보기) */
  profile?: MpProfile;
  /** 거래 중인가 (146차 — 거래 요청 거절 사유·배지) */
  trading?: boolean;
  /**
   * 308차 — 홈타운 집 안에 있으면 방 안 자리(칸 단위). 같은 집(세션 지역 키가 같은) 집 안 장면끼리만 서로 그린다.
   * 필드는 이 값을 쓰지 않는다(집 안 사람은 마지막 마당 자리에 흐리게 · 「집 안」 배지).
   */
  room?: MpRoomPos;
}

/** 308차 — 집 안 자리(방 왼쪽 위 = 0,0 · 칸 단위 소수) · 앉아 있으면 그 가구 id */
export interface MpRoomPos {
  x: number;
  y: number;
  facing: 'down' | 'up' | 'left' | 'right';
  moving: boolean;
  /** 앉은 가구 id(소파 · 의자) — 없으면 서 있다 */
  seat?: string;
}

/** 308차 — 집 안 자리 칸 범위(방은 12 × 10 — 여유를 둔 상한) */
export const MP_ROOM_COORD_MAX = 40;

export interface MpCreateSessionRes {
  ok: boolean;
  code?: string;
  reasonKo?: string;
}

export interface MpSessionInfoRes {
  ok: boolean;
  code?: string;
  /** 지금 들어와 있는 사람 수 */
  playerCount?: number;
  /** 이미 쓰이고 있는 이름들 — 슬롯 화면에서 미리 보여줄 수 있다 */
  names?: string[];
  reasonKo?: string;
}

/** 이름 중복 검사 결과 */
export interface MpNameCheckRes {
  ok: boolean;
  /** true면 이미 쓰이는 이름 */
  duplicate?: boolean;
  reasonKo?: string;
}

export interface MpJoinRes {
  ok: boolean;
  playerId?: string;
  duplicate?: boolean;
  /** 세션 공용 시드 (145차) — 보일링·날씨 같은 주변 무작위의 기준점 */
  seed?: number;
  /** 이전에 있던 자리 — 이어하기로 들어온 경우에만 (145차) */
  resume?: MpResume;
  /**
   * 접속 비밀값 (232차) — 위치 알림 · 거래 · 설치물 · 나가기 요청마다 같이 보낸다.
   * `playerId`는 남에게 공개되는 id라(이름표 · 거래 대상) 그것만으로는 본인을 증명하지 못한다.
   */
  token?: string;
  reasonKo?: string;
}

export interface MpPresenceRes {
  ok: boolean;
  /** 나를 뺀 나머지 — 지역이 같은 사람만 걸러 쓰는 것은 클라이언트 몫 */
  peers?: MpPeer[];
  /** 지금 세션에 깔려 있는 통발 전부 (145차 — 내 것 포함. 클라이언트가 내 것을 걸러 그린다) */
  traps?: MpPlacedTrap[];
  /** 내가 마지막으로 받은 줄 이후의 채팅 (145차) */
  chat?: MpChatLine[];
  /** 내가 얽힌 거래 (146차) — 없으면 거래 중이 아니다. committed는 양쪽이 applied할 때까지 남는다 */
  trade?: MpTradeState;
  /** 내가 마지막으로 받은 번호 이후에 누군가 가져간 세계 자원 (232차 — 채집 자리 · 과증식 개체) */
  taken?: MpTakenLine[];
  /**
   * 235차 — 서버 벽시계(ms). 클라이언트가 왕복 시간 가운데로 시계 차이를 재서 **공용 시각**을 만든다
   * (달아나는 채집 생물의 어슬렁처럼 시각만으로 정해지는 것을 사람마다 같게 보이게).
   */
  nowMs?: number;
  /** 306차 — 내가 얽힌 홈타운 방문(찾아가는 쪽 · 맞는 쪽 모두). 끝난 것도 잠깐 남는다(까닭 한 줄을 보이게) */
  visits?: MpVisit[];
  reasonKo?: string;
}

/**
 * 공유 세계 자원 소비 기록 (232차 · 233차 확장). 같은 시드로 모두에게 같은 자리에 뜨는 것(채집 생물 · 해파리 ·
 * 불가사리)을 **누가 가져가면 다른 사람 화면에서도 사라지게** 한다. 키는 클라이언트가 정한다:
 * - 채집: `f:<맵>|<스팟 id>`(233차 — 타일 기준. 잡으면 1~2일 · 놓치면 그 시간 슬롯 끝까지)
 * - 과증식: `n:<시드>|<배치 순번>`(대발생 슬롯 끝까지)
 * 언제 다시 나타나는지(`untilMs`)는 가져간 사람이 정해 알린다 — 서버는 키의 뜻을 모르고 기한만 지킨다.
 */
export interface MpTakenLine {
  seq: number;
  key: string;
  /** 이 시각(벽시계 ms)이 지나면 다시 나타난다 (233차) */
  untilMs: number;
  /**
   * 233차 — **채집 중**(놀이 진행 중 잠금). 끝나면 같은 사람이 `busy:false` + 진짜 기한으로 고쳐 쓴다.
   * 그 사람이 놀이 도중 튕기면 잠금 기한(짧게)이 지나 다시 풀린다.
   */
  busy?: boolean;
  /** 가져간(채집 중인) 사람 이름 — 「○○ 님이 채집 중」 표시용 */
  by?: string;
  /**
   * 234차 — 줄에 붙는 짧은 값(`MP_TAKEN_VAL_MAX`자). 키처럼 서버는 뜻을 모른다.
   * 지금은 세션 정본 날씨(`w:<지역>|<1시간 슬롯>` → `encodeWeatherCard`)만 쓴다 — 먼저 알린 사람의 값이 그 슬롯의 날씨다.
   */
  val?: string;
}
/** 서버가 들고 있는 소비 기록 수 상한 */
export const MP_TAKEN_KEEP = 4000;
/** 기한 상한 — 클라이언트가 이보다 길게 달라고 해도 자른다(채집 1~2일 + 여유) */
export const MP_TAKEN_TTL_MAX_MS = 50 * 3_600_000;
/** 기한 하한 — 잠금처럼 짧은 것도 최소 이만큼은 둔다 */
export const MP_TAKEN_TTL_MIN_MS = 10_000;
/** 소비 키 최대 길이 — 아무 문자열이나 쌓이지 않게 */
export const MP_TAKEN_KEY_MAX = 96;
/** 234차 — 줄에 붙는 값 최대 길이 */
export const MP_TAKEN_VAL_MAX = 160;

/** 234차 — 설치물을 알릴 때 보내는 모양(주인 · 이름은 서버가 채운다) */
export type MpPlaceItem = Omit<MpPlacedTrap, 'ownerId' | 'ownerName'>;
/** 234차 — 한 사람이 세계에 둘 수 있는 설치물 상한(통발 · 화구 · 거치대 합) */
export const MP_PLACED_MAX_PER_OWNER = 64;
/** 공유 소비 키로 받는 접두사 — 채집 자리(`f:`) · 과증식 개체(`n:`) · 세션 날씨 카드(`w:`) · 달아나는 생물(`r:` — 235차). 새 종류를 만들면 여기에 더한다 */
export const MP_TAKEN_KEY_PREFIXES: readonly string[] = ['f:', 'n:', 'w:', 'r:'];
/** 한 사람이 들고 있을 수 있는 소비 줄 상한 — 넘으면 **그 사람의** 오래된 줄부터 버린다(남의 기록을 밀어내지 못하게) */
export const MP_TAKEN_MAX_PER_OWNER = 1_500;
/** 서버 한 대가 들고 있을 세션 수 상한(저장본에서 되살린 것 포함) */
export const MP_MAX_SESSIONS = 100;
/** 한 세션에 동시에 접속할 수 있는 사람 수 상한 */
export const MP_MAX_LIVE_PLAYERS = 16;
/** 한 세션이 기억하는 자리 수 상한(접속이 끊겨 이어하기를 기다리는 자리 포함) */
export const MP_MAX_SEATS = 64;

/**
 * 234차 — 설치물 대조 응답 (`POST /mp/placed/sync`). 접속(재접속)할 때 내 세이브의 설치물 목록을 보내면
 * 서버는 **내 것만** 그 목록과 똑같이 맞춘다 — 세이브에 없는 유령은 지우고, 서버가 놓친 것은 다시 올린다.
 */
export interface MpPlacedSyncRes {
  ok: boolean;
  /** 서버에 새로 올린 수 */
  added?: number;
  /** 세이브에 없어 지운 유령 수 */
  removed?: number;
  reasonKo?: string;
}

/**
 * 234차 — 두 설치물이 **같은 칸을 다투는가**. 종류가 같을 때만 다툰다(물 위 통발 · 뭍 위 화구 · 물가 거치대는
 * 서로 다른 자리 개념). 거치대는 내 것끼리 한 칸에 붙어 서도 된다(삼발이를 나란히 세운다).
 */
export function mpPlacedClash(
  a: Pick<MpPlacedTrap, 'mapKey' | 'tileX' | 'tileY' | 'kind'>,
  b: Pick<MpPlacedTrap, 'mapKey' | 'tileX' | 'tileY' | 'kind'>,
  sameOwner: boolean,
): boolean {
  if (a.mapKey !== b.mapKey || a.tileX !== b.tileX || a.tileY !== b.tileY) return false;
  const ka = a.kind ?? 'trap', kb = b.kind ?? 'trap';
  if (ka !== kb) return false;
  return !(ka === 'rod_holder' && sameOwner);
}

/**
 * 캐릭터 소멸(파산) 응답 (231차 — `POST /mp/retire`).
 * `leave`와 달리 자리·이름·통발을 남기지 않는다. 같은 userId로 다시 오면 새 사람이다.
 */
export interface MpRetireRes {
  ok: boolean;
  /** 세계에서 걷어 낸 내 통발 수 */
  removedTraps?: number;
}

/** 캐릭터 만들기 진행 단계 — 화면에 그대로 띄우는 문구 (사용자 지정) */
export const MP_PROGRESS_KO = {
  checking: '중복 여부 확인중',
  passed: '중복 여부 통과',
  creating: '생성 중 로딩',
  connecting: '접속중',
  duplicate: '캐릭터 이름이 중복되어 생성할 수 없습니다! 이름을 변경하세요.',
} as const;

// ═══════════════════════════════════════════════════════
// 세션 세계 (145차) — 함께 겪는 것만 서버가 들고 있는다
// ═══════════════════════════════════════════════════════

/**
 * 세션이 공유하는 것은 **주변 세계**뿐이다 — 설치물과 무작위의 기준점.
 * 퀘스트·우호도·인벤·어획은 각자의 저장 슬롯에 남는다(143차 결정, 145차에도 유지).
 *
 * ⚠ 이 경계를 옮기려면 먼저 §퀘스트 게이트 규칙을 읽을 것.
 */
export interface MpWorldState {
  /** 세션 공용 난수 시드 — 세션이 살아 있는 동안 바뀌지 않는다 */
  seed: number;
  /** 지금 물에 잠겨 있는 통발 (누가 놓았든 전부) */
  traps: MpPlacedTrap[];
}

/**
 * 남에게 보이는 통발 한 틀.
 * 안에 무엇이 들었는지는 **보내지 않는다** — 포획물은 놓은 사람의 것이고,
 * 수거 판정(분실 롤·내구도·조례 적발)도 그 사람 클라이언트에서만 돈다.
 */
export interface MpPlacedTrap {
  instanceId: string;
  /** 놓은 사람 — 남의 통발은 볼 수만 있고 건드릴 수 없다 */
  ownerId: string;
  ownerName: string;
  /** 어느 맵인가 (`regionId:mapId`) */
  mapKey: string;
  tileX: number;
  tileY: number;
  trapSpecId: string;
  deployedAtMs: number;
  /** 154차 — 설치물 종류. 없으면 통발. 화구는 같은 채널을 타되(서버 무수정) 각자의 필드 시스템이 그린다 */
  kind?: 'trap' | 'stove' | 'rod_holder';
}

/** 지금 무엇을 하고 있는가 — 이름표 옆 아이콘 + 밀어내기 대상 판정에 쓴다 */
export type MpActivity = 'field' | 'fishing' | 'shop' | 'indoor' | 'menu' | 'cinematic' | 'foraging';

/** 활동 표시 문구 (툴팁·로그용 — 화면 아이콘은 클라이언트가 고른다) */
export const MP_ACTIVITY_KO: Record<MpActivity, string> = {
  field: '이동 중',
  fishing: '낚시 중',
  shop: '거래 중',
  indoor: '실내',
  menu: '자리 비움',
  cinematic: '바쁨',
  foraging: '채집 중',
};

/** 필드에서 실제로 걸어다니는 상태인가 — 아니면 마지막 자리에 서 있는 껍데기다 */
export function isFieldActive(a: MpActivity | undefined): boolean {
  return (a ?? 'field') === 'field';
}

// ── 공용 시드 ────────────────────────────────────────

/**
 * 공용 시드를 써도 되는 무작위의 **닫힌 목록**.
 *
 * ⚠ **퀘스트 게이트 규칙** (2026-09-17 사용자 지시):
 * 진행도가 조건에 끼어드는 무작위는 여기에 넣지 않는다. 퀘스트 단계로만 열리는 자원·이벤트를
 * 공용 시드로 돌리면 ① 아직 그 단계가 아닌 사람 화면에도 뜨고 ② 같은 단계라도 완료 시점이 달라
 * 한 사람이 먼저 가져가면 다른 사람의 목표가 사라진다. 그런 것은 **각자 로컬 난수**로 둔다.
 *
 * 새 종류를 늘리려면 이 유니온에 손을 대야 한다 — 그 자체가 "퀘스트가 걸리는가"를 한 번 묻는 관문이다.
 */
export type MpSharedRngKind =
  | 'field_event'   // 보일링·스쿨링 (피딩 활성도만 본다 — 퀘스트 무관)
  | 'nuisance'      // 과증식 해양생물 배치·표류 (계절만 본다)
  | 'traffic'       // 주행 차량 (순수 배경)
  | 'weather';      // 홈타운 랜덤 날씨 (실데이터 없는 지역)

export const MP_SHARED_RNG_KINDS: readonly MpSharedRngKind[] =
  ['field_event', 'nuisance', 'traffic', 'weather'];

/**
 * 공용 시드 유도 — `세션 시드 × 종류 × 키(맵 등) × 시간 슬롯`.
 * 같은 세션·같은 슬롯이면 누가 계산해도 같은 수가 나온다(서버 왕복 없음).
 * 싱글이면 `sessionSeed = 0`을 넣는다 — 그래도 맵·시간으로 결정적이다.
 */
export function mpWorldSeed(
  sessionSeed: number, kind: MpSharedRngKind, key: string, slot: number,
): number {
  let h = 2166136261 >>> 0;
  const s = `${kind}:${key}`;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619) >>> 0; }
  h ^= Math.imul(sessionSeed >>> 0, 2654435761);
  h ^= Math.imul(slot | 0, 40503);
  return h >>> 0;
}

/** 시간 슬롯 번호 — 슬롯이 같으면 같은 결과가 유지된다(슬롯이 넘어가야 갈린다) */
export function mpTimeSlot(epochMs: number, slotLenMs: number): number {
  return Math.floor(epochMs / Math.max(1, slotLenMs));
}

/** 시드 하나로 도는 결정적 난수기 (mulberry32) */
export function mpRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t = (t + 0x6d2b79f5) >>> 0;
    let x = Math.imul(t ^ (t >>> 15), t | 1);
    x ^= x + Math.imul(x ^ (x >>> 7), x | 61);
    return ((x ^ (x >>> 14)) >>> 0) / 4294967296;
  };
}

// ── 채팅 ─────────────────────────────────────────────

/** 지역 채널 한 줄 — 서버는 최근 것만 들고 있다 */
export interface MpChatLine {
  seq: number;
  playerId: string;
  name: string;
  text: string;
  atMs: number;
}

/** 서버가 보관하는 최근 줄 수 */
export const MP_CHAT_KEEP = 60;
/** 한 줄 길이 상한 */
export const MP_CHAT_MAX_LEN = 120;

// ── 이어하기 ─────────────────────────────────────────

/**
 * 재접속 열쇠. 세션은 **이름이 아니라 이 id로** 사람을 알아본다 —
 * 게임을 껐다 켜도 같은 id로 들어오면 서버가 마지막 자리와 이름을 돌려준다.
 * 캐릭터 저장 슬롯에서 만들어 보관한다(클라이언트가 소유).
 */
export interface MpIdentity {
  userId: string;
  name: string;
}

/** 세션 저장본 한 사람 몫 — 서버가 디스크에 남기는 것 */
export interface MpSavedPlayer {
  userId: string;
  name: string;
  nameKey: string;
  regionId: string;
  x: number;
  y: number;
  lastSeenMs: number;
}

/** 세션 저장본 — 호스트 PC(또는 전용 서버)에 남는 "세계 파일" */
export interface MpSavedSession {
  code: string;
  seed: number;
  createdMs: number;
  savedMs: number;
  players: MpSavedPlayer[];
  traps: MpPlacedTrap[];
  /** 미적용 확정 거래 (146차 — 한쪽이 적용 전에 튕겨도 이어하기에서 마저 적용한다) */
  trades?: MpTradeState[];
  /** 공유 자원 소비 기록 (233차 — 채집 고갈이 1~2일이라 서버를 다시 켜도 남아야 한다). 잠금(busy)은 남기지 않는다 */
  taken?: (MpTakenLine & { owner: string })[];
}

/** 이어하기 결과 — 서버가 이전 자리를 알고 있으면 돌려준다 */
export interface MpResume {
  regionId: string;
  x: number;
  y: number;
  /**
   * 305차 — 홈타운 자리면 그 집 id. 서버는 꼬리표 붙은 지역 키(`hometown@<집 id>`)를 기억하고,
   * 클라이언트가 받을 때 풀어 `regionId: 'hometown'` + 이 값으로 나눈다(장면 전환은 꼬리표 없는 지역 id만 안다).
   */
  homeId?: string;
}

// ═══════════════════════════════════════════════════════
// 유저 간 거래 (146차) — 서버는 은행이 아니라 공증인이다
// ═══════════════════════════════════════════════════════

/**
 * 거래 한 줄. **아이템 실체는 `payload`에 통째로** 실린다(서버는 열어보지 않는다 — 인벤토리 스키마는
 * 클라이언트의 것). 나머지 필드는 상대 화면에 "무엇인지" 보여 주기 위한 표시용이다.
 *
 * 이 모양은 나중의 메인 서버 플리마켓(`MarketListing`)도 그대로 쓴다 — 계약을 한 번만 정한다.
 */
export interface MpTradeItem {
  /** 보내는 쪽 인벤토리 id (보내는 쪽에서만 의미 있다 — 받는 쪽은 새 id를 만든다) */
  srcId: string;
  name: string;
  qty: number;
  /** 아이콘 텍스처 키 (없으면 카테고리 기본) */
  iconTexture?: string;
  /** 신선도 라벨 등 한 줄 부연 */
  noteKo?: string;
  /** 인벤토리 아이템 원본(JSON) — 받는 쪽이 그대로 복원한다 */
  payload: Record<string, unknown>;
}

export interface MpTradeOffer {
  items: MpTradeItem[];
  coins: number;
  /** 제안을 고쳤다 — 상대가 잠금을 풀어야 한다 */
  locked: boolean;
  /** 잠금 뒤 최종 동의 */
  confirmed: boolean;
  /** 확정된 거래를 내 인벤토리에 적용했다 (복구 판단용) */
  applied: boolean;
}

/**
 * 거래 상태.
 *  proposed  — 한쪽이 제안, 상대 응답 대기 (거절·시간 초과 = cancelled)
 *  open      — 양쪽 제안 편집 중. 어느 쪽이든 고치면 양쪽 잠금이 풀린다
 *  committed — 양쪽 확정. 서버가 도장을 찍은 뒤라 **되돌릴 수 없다**. 각자 적용 후 applied
 *  cancelled — 취소·거절·시간 초과·상대 이탈
 */
export type MpTradePhase = 'proposed' | 'open' | 'committed' | 'cancelled';

export interface MpTradeState {
  tradeId: string;
  phase: MpTradePhase;
  /** 제안한 쪽 */
  from: { userId: string; playerId: string; name: string; offer: MpTradeOffer };
  /** 받은 쪽 */
  to: { userId: string; playerId: string; name: string; offer: MpTradeOffer };
  createdMs: number;
  updatedMs: number;
  /** 취소 사유 (cancelled일 때) */
  reasonKo?: string;
}

/** 거래 제안에 응답이 없으면 이 시간 뒤 자동 취소 */
export const MP_TRADE_PROPOSE_TIMEOUT_MS = 30_000;
/** 거래 시작 가능 거리 (px) — "1타일 이내"(32px) + 몸통 폭 여유 */
export const MP_TRADE_RANGE_PX = 48;
/** 거래 한 번에 실을 수 있는 아이템 줄 수 */
export const MP_TRADE_MAX_ITEMS = 8;
/** 거래 한 줄의 수량 상한 — 이보다 크면 잘못된 요청으로 본다 */
export const MP_TRADE_MAX_QTY = 9_999;
/** 한 번에 올릴 수 있는 재화 상한(원) */
export const MP_TRADE_MAX_COINS = 2_000_000_000;
/** 한 줄의 `payload`(JSON) 최대 글자 수 — 아이템 한 개 원본은 보통 1~2천 자다(요리 · 채비 묶음은 더 길다) */
export const MP_TRADE_PAYLOAD_MAX_CHARS = 32_000;

/** 제어 문자 · 줄바꿈 — 표시 문자열에 섞이면 가짜 줄을 만들 수 있다 */
// eslint-disable-next-line no-control-regex
const MP_CTRL_RE = /[\u0000-\u001f\u007f\u2028\u2029]+/g;

function mpCleanText(v: unknown, max: number): string | null {
  if (typeof v !== 'string') return null;
  const s = v.replace(MP_CTRL_RE, ' ').trim();
  return s && s.length <= max ? s : null;
}

/**
 * 거래 제안의 아이템 줄을 **믿을 수 있는 모양으로** 고른다 — 서버(`setTradeOffer`)와 받는 쪽 클라이언트가 같이 쓴다.
 * 배열이 아니거나, 줄 수가 넘거나, 한 줄이라도 모양이 틀리면 `null`(통째로 거절)이다.
 *
 * - `qty`는 1 이상 `MP_TRADE_MAX_QTY` 이하의 **정수**만.
 * - `payload`는 평범한 객체이고 `payload.id`가 `srcId`와 같아야 한다. 같은 `srcId`가 두 줄이면 거절.
 * - 표시용 `name` · `iconTexture`는 **payload의 값으로 맞춘다** — 화면에 보인 것과 실제로 들어오는 것이 달라지지 않게.
 *
 * 서버는 인벤토리를 모른다. 「그 물건을 정말 갖고 있는가」는 여기서 판단하지 못하고 모양만 본다.
 */
export function sanitizeTradeItems(raw: unknown): MpTradeItem[] | null {
  if (!Array.isArray(raw) || raw.length > MP_TRADE_MAX_ITEMS) return null;
  const out: MpTradeItem[] = [];
  const seen = new Set<string>();
  for (const line of raw as unknown[]) {
    if (!line || typeof line !== 'object' || Array.isArray(line)) return null;
    const r = line as Record<string, unknown>;
    const srcId = mpCleanText(r.srcId, 96);
    const qty = r.qty;
    const payload = r.payload;
    if (!srcId || seen.has(srcId)) return null;
    if (typeof qty !== 'number' || !Number.isInteger(qty) || qty < 1 || qty > MP_TRADE_MAX_QTY) return null;
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return null;
    const p = payload as Record<string, unknown>;
    const name = mpCleanText(p.name, 80);
    if (p.id !== srcId || !name) return null;
    let size = 0;
    try { size = JSON.stringify(p).length; } catch (_e) { return null; }
    if (size > MP_TRADE_PAYLOAD_MAX_CHARS) return null;
    const iconTexture = mpCleanText(p.iconTexture, 96) ?? undefined;
    const noteKo = mpCleanText(r.noteKo, 40) ?? undefined;
    seen.add(srcId);
    out.push({ srcId, name, qty, ...(iconTexture ? { iconTexture } : {}), ...(noteKo ? { noteKo } : {}), payload: p });
  }
  return out;
}

/** 거래 재화를 0 이상 `MP_TRADE_MAX_COINS` 이하의 정수로 — 숫자가 아니거나 범위를 벗어나면 `null` */
export function sanitizeTradeCoins(raw: unknown): number | null {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) return null;
  const n = Math.floor(raw);
  return n >= 0 && n <= MP_TRADE_MAX_COINS ? n : null;
}

/** 거래 시작 거절 사유 — 채팅 로그에 그대로 띄운다 */
export const MP_TRADE_REASON_KO = {
  busy: '대상자가 바쁩니다.',
  trading: '대상자가 이미 거래 중입니다.',
  meTrading: '이미 거래 중입니다.',
  far: '너무 멀리 있습니다 — 한 칸 안으로 다가가세요.',
  gone: '상대가 자리를 떠났습니다.',
  declined: '상대가 거래를 거절했습니다.',
  timeout: '응답이 없어 거래 요청이 취소되었습니다.',
  cancelled: '거래가 취소되었습니다.',
  done: '거래가 성사되었습니다.',
} as const;

// ── 정보 보기 ────────────────────────────────────────

/**
 * 남에게 보이는 프로필 (146차). 입장 때 한 번 올리고 바뀔 때만 다시 올린다.
 *
 * ⚖ **공개 = 이름·레벨·착용 장비·면허·최대어·출조 횟수.**
 * ⚖ **비공개 = 재화·인벤토리·퀘스트 진행·생존 지표·스킬 배분·우호도** —
 *    재화와 인벤은 거래 협상력이고, 퀘스트·우호도는 각자의 서사라 남이 볼 이유가 없다.
 */
export interface MpProfile {
  level: number;
  /** 착용 장비 — 슬롯 라벨 + 이름 (수치는 안 보낸다) */
  gear: { slot: string; name: string }[];
  /** 보유 면허 id */
  licenses: string[];
  /** 최대어 상위 3종 */
  records: { speciesId: string; cm: number }[];
  trips: number;
  /** 203차 — 단 타이틀 id(글자가 아니라 id — 받는 쪽이 자기 언어로 이름을 찾는다). 없으면 안 단 것 */
  title?: string;
  /**
   * 305차 — 이 캐릭터 홈타운의 공개 id(`HomeId`). 재접속 열쇠(`userId`)와 따로다 — 남에게 보여도 된다.
   * 「그 집 주인이 지금 세션에 있는가」(머무는 집 판정 · 나중의 방문 신청)에 쓴다. 옛 클라이언트는 안 보낸다.
   */
  homeId?: string;
}

// ── 메인 서버 플리마켓 (계약만 — 원장은 나중) ─────────

/**
 * 플리마켓 등록 한 건 (146차 — **계약만 정해 둔다**, 구현은 메인 서버 단계).
 *
 * 설계 원칙 — 등록 = **서버 소유로 이전**(에스크로). 등록한 아이템은 로컬 세이브에서 빠지고
 * 서버가 보관한다. 구매도 서버 안에서 소유권만 바뀌고, 구매자가 "수령"으로 로컬에 가져온다.
 * 이래야 원장이 P2P 세계(각자 로컬 인벤)와 완전히 분리된다.
 *
 * ⚠ 로컬 세이브는 수정 가능하다. 위조 아이템이 마켓에 쏟아지는 것을 막으려면 **서버가 아이템에
 * 서명**하거나 생성을 승인해야 한다 — 그것이 "서버 권위"가 필요해지는 정확한 시점이고,
 * 그 전에는 마켓을 열지 않는다.
 */
export interface MarketListing {
  listingId: string;
  sellerUserId: string;
  item: MpTradeItem;
  /** 즉시 구매가 (경매면 시작가) */
  priceWon: number;
  /** 경매면 마감 시각·현재 입찰 */
  auction?: { endsMs: number; bidWon: number; bidderUserId?: string };
  listedMs: number;
  /** 카테고리 트리 경로 (타르코프식 좌측 트리 — `장비/낚싯대/루어대` 등) */
  categoryPath: string[];
}

// ── 홈타운 소유 (305차) ─────────────────────────────

/**
 * 305차 — 홈타운 한 벌의 **공개 id**(캐릭터마다 하나 · 세이브 필드 `homeId`).
 * 세션에 알리는 홈타운 지역 · 맵 키에 꼬리표로 붙는다(`hometown@<HomeId>`) — 남의 홈타운이 내 홈타운에 겹쳐 보이지 않게.
 * ⚠ 재접속 열쇠(`userId`)를 쓰지 않는다 — 위치 알림으로 모두에게 내려가는 값이라 열쇠가 새어 나간다(232차에 막은 구멍).
 */
export type HomeId = string;

/**
 * 305차 — 홈타운에서 하는 행동. 주인은 전부 · 방문자는 `HOMETOWN_VISITOR_ACTIONS`만(보기 · 말 · 거래 · 선물).
 * 새 행동을 만들면 여기에 더하고 막힐 때의 글(`hometownBlockReasonKo`)도 단다.
 */
export type HometownAction =
  | 'look' | 'talk' | 'trade' | 'gift'
  | 'enterHouse' | 'mailbox' | 'farm' | 'place' | 'pickup' | 'yard' | 'forage';

/** 305차 — 지금 서 있는(서 있을) 홈타운이 누구의 것인가 */
export interface HometownStay {
  ownerHomeId: HomeId;
  /** 남의 집일 때 화면에 쓸 이름(내 집이면 없음) */
  ownerName?: string;
}

/** 305차 — 남의 홈타운에 머물 수 없어 내 홈타운으로 돌아온 까닭 */
export type HometownFallback = 'badId' | 'notConnected' | 'ownerAway' | 'notAllowed';

// ── 홈타운 방문 (306차) ─────────────────────────────

/**
 * 306차 — 방문 상태. 손님이 청하면 `pending` → 집주인이 들이면 `accepted` · 거절하면 `declined`.
 * 1분 안에 답이 없으면 `expired`. 들인 뒤 어느 쪽이든 끝내거나 · 자리를 비우면(접속 끊김) `ended`.
 */
export type MpVisitStatus = 'pending' | 'accepted' | 'declined' | 'ended' | 'expired';

/** 306차 — 홈타운 방문 한 건(서버가 공증 · 디스크에 남기지 않는다 — 서버를 다시 켜면 새로 청한다) */
export interface MpVisit {
  id: string;
  /** 찾아가는 사람(손님) */
  fromPlayerId: string;
  fromName: string;
  /** 집주인 */
  toPlayerId: string;
  toName: string;
  /** 주인 집 id(공개 — 프로필 `homeId`) */
  homeId: HomeId;
  status: MpVisitStatus;
  createdMs: number;
  decidedMs?: number;
  /** 끝난 까닭(거절 · 기한 · 끝냄 · 자리 비움) — 화면 한 줄 */
  reasonKo?: string;
  /** 주인 집 모습 판 번호 — 바뀌면 손님이 다시 받는다(0 = 아직 안 보냄) */
  viewRev: number;
}

/**
 * 306차 — 손님에게 보내는 **주인 집 모습(읽기 전용)**. 손님 화면은 제 세이브가 아니라 이것으로 마당 · 텃밭 · 우편함 깃발을 그린다
 * (손님 세이브에는 아무것도 쓰지 않는다). 텃밭 칸 상태는 클라이언트 텃밭 모양 그대로 싣고 서버는 크기만 본다.
 */
export interface MpHomeView {
  /** 홈타운 집 앞 맵의 월드 상태(초기 배치에서 사라진 것 · 옮긴 것 · 놓은 것) */
  world: WorldObjectState;
  /** 텃밭 구획 id → 구획 상태 */
  farm: Record<string, unknown>;
  /** 412 — 마당 보관 수조 id → 속의 고기(보기만) · 전기가 끊겼으면 tanksDark */
  tanks?: Record<string, MpHomeTankFish[]>;
  tanksDark?: boolean;
  /** 414 — 칸막이를 뺀 수조 id */
  tanksOpen?: string[];
  /** 우편함 깃발(받을 것이 있다) */
  mailboxFlag: boolean;
  /** 307차 — 집 안(가구 배치 · 보기만). 없으면 손님은 집 안에 들어가지 못한다(옛 클라이언트) */
  interior?: MpHomeInteriorView;
  atMs: number;
}

/** 412 — 보관 수조 속 한 마리의 그림에 드러나는 것 */
export interface MpHomeTankFish { speciesId: string; lengthCm: number; sex: 'M' | 'F'; side: 0 | 1; dead?: boolean }

/** 307차 — 집 안 가구 한 점(종류 · 칸 · 바라보는 쪽 — 그림은 손님 클라이언트의 가구 표로 그린다) */
export interface MpHomeFurniture {
  id: string;
  kind: string;
  tx: number;
  ty: number;
  dir: 'down' | 'left' | 'up' | 'right';
}

/**
 * 307차 — 손님에게 보내는 **주인 집 안 모습(읽기 전용)**.
 * 가구 배치와 그림에 드러나는 것만 싣는다 — 옷장 · 선반 · 냉장고 속 · 넣어 둔 가구 · 고양이 정 같은 주인 몫은 싣지 않는다.
 */
export interface MpHomeInteriorView {
  /** 방에 놓인 가구 */
  placed: MpHomeFurniture[];
  /** 잎이 처진(목마른) 화분 id */
  dryPlants: string[];
  /** 켜 둔 스탠드 id */
  lampsOn: string[];
  /** 수조 id → 헤엄치는 고기(종 · 몸길이 · 성별 — 그림만) */
  tanks: Record<string, { speciesId: string; lengthCm: number; sex: 'M' | 'F' }[]>;
  /** 벽 어탁 — 집주인이 낚은 가장 큰 고기(없으면 빈 한지) */
  fishPrint?: { speciesId: string; lengthCm: number };
  /** 364차 — 집에 사는 반려동물(품종 · 이름 · 개월 · 성별 — 그림만) */
  pets?: { breedId: string; name: string; months: number; sex: 'm' | 'f' }[];
}

/** 306차 — 답을 기다리는 시간(이 뒤에는 `expired`) */
export const MP_VISIT_PENDING_MS = 60_000;
/** 306차 — 끝난 방문을 응답에 남겨 두는 시간(까닭 한 줄을 양쪽이 받게) */
export const MP_VISIT_KEEP_DONE_MS = 20_000;
/** 306차 — 주인 집 모습 JSON 글자 수 상한 */
export const MP_HOME_VIEW_MAX_JSON = 120_000;
/** 306차 — 세션 하나가 들고 있는 방문 상한(끝난 것 포함) */
export const MP_VISIT_MAX_PER_SESSION = 64;

/** 306차 — 방문 요청 · 응답의 까닭 글(서버 · 클라이언트 공용) */
export const MP_VISIT_REASON_KO = {
  self: '내 집입니다.',
  noHome: '그 사람의 집을 찾을 수 없습니다.',
  away: '그 사람은 지금 함께하기에 없습니다.',
  already: '이미 청했거나 방문 중입니다.',
  busyMine: '먼저 청한 방문의 답을 기다리는 중입니다.',
  notOwner: '집주인만 답할 수 있습니다.',
  notYours: '내 방문이 아닙니다.',
  notPending: '이미 답한 방문입니다.',
  notAccepted: '들인 방문이 아닙니다.',
  tooBig: '집 모습이 너무 큽니다.',
  full: '지금은 방문을 더 청할 수 없습니다.',
  declined: '집주인이 이번에는 사양했습니다.',
  expired: '집주인이 답하지 않았습니다.',
  endedByHost: '집주인이 집 구경을 마쳤습니다.',
  endedByGuest: '손님이 집 구경을 마쳤습니다.',
  hostAway: '집주인이 자리를 비웠습니다.',
  guestAway: '손님이 자리를 비웠습니다.',
} as const;

