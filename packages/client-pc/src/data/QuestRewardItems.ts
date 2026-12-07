/**
 * @file QuestRewardItems.ts
 * @description 스토리 보상 전용 아이템 카탈로그 (141차) — 메인 해금형 보상(귀속 장비·가방)과 서브 아크 가방.
 *
 * - `qr_*` = 메인 스트림 **귀속(bound)** 장비. 상점 매입 목록에서 제외되고 상세보기에 '귀속' 행이 붙는다.
 *   "메인을 깨서 돈을 버는" 우회를 막고, 레벨 밴드에 비례해 고급 장비를 **이야기가** 준다.
 * - `inv_bag_*` = 서브 아크(N01-6·N06-3·N11-2)의 가방 — 귀속 아님(팔 수 있다).
 * - 가방 `bagSlots`는 값을 그대로 싣되 인벤 그리드 상한(`GRID_CAPACITY_MAX` 37 — 148차)에 `min`으로 걸린다.
 *   3/5/8/10/12 = 28/30/33/35/37칸으로 다섯 단계가 전부 분화된다(148차 이전엔 8·10·12가 30으로 뭉쳤다).
 * - `WikiCatalog.buildItemWikiCatalog`가 네 번째 소스로 합류시킨다(도감·`GameState.giveItem` 조회 경로).
 */

import { reelArtKey, rodArtKey } from './TackleTextures.js';
import type { InvItemTemplate } from '../store/InventoryStore.js';

const gear = (id: string, name: string, sub: string, basePrice: number, extra: Partial<InvItemTemplate> = {}): InvItemTemplate =>
  ({ id, name, icon: '', category: 'gear', subCategory: sub, basePrice, equippable: true, bound: true, ...extra });

export const QUEST_REWARD_ITEMS: InvItemTemplate[] = [
  { id: 'quest_ice_crate', name: '정옥선의 심부름용 얼음 상자', icon: '', iconTexture: 'art_ice_crate', category: 'quest', subCategory: '심부름',
    basePrice: 0, equippable: false, bound: true },
  // 235차 — 심부름 지점에서 받아 드는 물건(N19-1 · N19-3 받침 / N19-2 반찬통). 내려놓으면 가방에서 빠진다
  { id: 'qd_bamboo_tray', name: '탁만수의 대나무 얼음 받침', icon: '', iconTexture: 'px:it_bamboo_tray', category: 'quest', subCategory: '심부름',
    basePrice: 0, equippable: false, bound: true },
  { id: 'qd_food_box', name: '정옥선의 반찬통', icon: '', iconTexture: 'px:it_food_box', category: 'quest', subCategory: '심부름',
    basePrice: 0, equippable: false, bound: true },
  // 368차 — 냄새 일감: 강아지가 냄새로 찾아낸 잃은 물건(그 사람에게 돌려주면 가방에서 빠진다)
  { id: 'quest_scent_keys', name: '문필구의 찌방 열쇠 꾸러미', icon: '', iconTexture: 'px:it_quest_keys', category: 'quest', subCategory: '잃은 물건',
    basePrice: 0, equippable: false, bound: true },
  { id: 'quest_scent_ring', name: '정옥선의 은가락지', icon: '', iconTexture: 'px:it_quest_ring', category: 'quest', subCategory: '잃은 물건',
    basePrice: 0, equippable: false, bound: true },
  { id: 'quest_scent_knife', name: '탁만수의 대나무 깎는 칼', icon: '', iconTexture: 'px:it_quest_knife', category: 'quest', subCategory: '잃은 물건',
    basePrice: 0, equippable: false, bound: true },
  // 188차 — 프롤로그(M1-01): 아버지의 낚시 상자에서 나온 가족사진. 뒷면(상세보기)에 「영금정」
  { id: 'quest_family_photo', name: '가족사진', icon: '', iconTexture: 'art_family_photo', category: 'quest', subCategory: '이야기 물건',
    basePrice: 0, equippable: false, bound: true },
  // ── Ch1 — 실습생 ──
  { id: 'qr_tackle_pouch', name: '옛 계원의 채비 주머니', icon: '', iconTexture: 'art_tackle_pouch', category: 'gear', subCategory: '가방', basePrice: 15000,
    equippable: true, bound: true, bagSlots: 3 },
  gear('qr_rod_heirloom', '아버지의 릴대 (손에 맞춘 것)', '손도구', 210000, { tool: 'rod', iconTexture: rodArtKey('qr_rod_heirloom') }),
  gear('qr_reel_heirloom', '아버지의 릴 (드랙 재조정)', '릴', 120000, { iconTexture: reelArtKey('qr_reel_heirloom') }),
  { id: 'qr_knife_okseon', name: '정옥선의 손질 칼', icon: '', iconTexture: 'art_knife_okseon', category: 'etc', subCategory: '조리도구', basePrice: 60000,
    equippable: true, bound: true, tool: 'knife' },
  { id: 'qr_headlamp_trainee', name: '어촌계 실습생 헤드랜턴 (1,000lm)', icon: '', iconTexture: 'art_headlamp_trainee', category: 'etc', subCategory: '해루질 도구',
    basePrice: 40000, equippable: false, bound: true, lampLumens: 1000 },
  // ── Ch2 — 위판 ──
  gear('qr_rod_gamcheon', '도현수의 감천 튜닝 대', '손도구', 260000, { tool: 'rod', iconTexture: rodArtKey('qr_rod_gamcheon') }),
  { id: 'qr_bag_field', name: '촬영 스태프 필드백', icon: '', iconTexture: 'art_bag_field', category: 'gear', subCategory: '가방', basePrice: 45000,
    equippable: true, bound: true, bagSlots: 5 },
  gear('qr_reel_winter', '겨울 바다용 스피닝릴 (동결 드랙)', '릴', 180000, { iconTexture: reelArtKey('qr_reel_winter') }),
  // ── Ch3 — 배 ──
  gear('qr_rod_jig', '고래마루 지깅 로드', '손도구', 320000, { tool: 'rod', iconTexture: rodArtKey('qr_rod_jig') }),
  { id: 'qr_bag_expedition', name: '어촌계 원정 가방', icon: '', iconTexture: 'art_bag_expedition', category: 'gear', subCategory: '가방', basePrice: 70000,
    equippable: true, bound: true, bagSlots: 8 },
  gear('qr_rod_bamboo', '탁만수의 새 죽간', '손도구', 450000, { tool: 'rod', iconTexture: rodArtKey('qr_rod_bamboo') }),
  // ── Ch4 — 손님 ──
  gear('qr_reel_captain', '선장용 스피닝릴 (고속 기어)', '릴', 260000, { iconTexture: reelArtKey('qr_reel_captain') }),
  gear('qr_rod_surf', '탁새벽의 서프 대', '손도구', 380000, { tool: 'rod', iconTexture: rodArtKey('qr_rod_surf') }),
  // ── Ch5 — 제주 ──
  { id: 'qr_bag_guide', name: '가이드 가방 (구명조끼·멀미약·계측자)', icon: '', iconTexture: 'art_bag_guide', category: 'gear', subCategory: '가방', basePrice: 90000,
    equippable: true, bound: true, bagSlots: 10 },
  gear('qr_rod_tournament', '제주 대회 부상 로드 (각인)', '손도구', 620000, { tool: 'rod', iconTexture: rodArtKey('qr_rod_tournament') }),
  gear('qr_reel_tournament', '제주 대회 부상 릴 (각인)', '릴', 380000, { iconTexture: reelArtKey('qr_reel_tournament') }),
  // ── Ch6 — 돌아오는 길 ──
  { id: 'qr_headlamp_keeper', name: '등대지기의 랜턴 (1,400lm)', icon: '', iconTexture: 'art_lantern_keeper', category: 'etc', subCategory: '해루질 도구',
    basePrice: 90000, equippable: false, bound: true, lampLumens: 1400 },
  { id: 'qr_bag_voyage', name: '원거리 항해 가방', icon: '', iconTexture: 'art_bag_voyage', category: 'gear', subCategory: '가방', basePrice: 120000,
    equippable: true, bound: true, bagSlots: 12 },
  // ── Ch7 — 조행록 ──
  gear('qr_rod_final', '탁새벽의 대 (마지막 캐스팅)', '손도구', 900000, { tool: 'rod', iconTexture: rodArtKey('qr_rod_final') }),
  gear('qr_reel_final', '탁새벽의 릴 (마지막 캐스팅)', '릴', 520000, { iconTexture: reelArtKey('qr_reel_final') }),

  // ── 서브 아크 가방 (귀속 아님 — 137차 이후 참조만 있던 id를 실물화) ──
  { id: 'inv_bag_mountain', name: '바람의 마운틴 백팩', icon: '', iconTexture: 'art_bag_mountain', category: 'gear', subCategory: '가방', basePrice: 85000,
    equippable: true, bagSlots: 8 },
  { id: 'inv_bag_tackle_vest', name: '씨바스터즈 태클 베스트', icon: '', iconTexture: 'art_tackle_vest', category: 'gear', subCategory: '가방', basePrice: 60000,
    equippable: true, bagSlots: 5 },
  { id: 'inv_bag_dry', name: '채파도의 드라이백', icon: '', iconTexture: 'art_dry_bag', category: 'gear', subCategory: '가방', basePrice: 40000,
    equippable: true, bagSlots: 5 },

  // ── 286차 — 대본(주고받는 장면) 속에서 건네받는 물건 ──
  // N01-5 「해녀의 딸」 — 바람이 「내가 신뢰하는 남자(여자 주인공이면 여자)에겐 담배 한 갑도 곧바로 줄 수 있다네」 하며 건넨다(사용자 대본 · 287 성별). 귀속 아님 · 무지 갑(상표 없음)
  { id: 'inv_cigarette_pack', name: '담배 한 갑', icon: '', iconTexture: 'px:it_breadpack', category: 'etc', subCategory: '기호품', basePrice: 4500,
    equippable: false },
];

/** id → 이름 (일지·대화창 보상 표기용) */
export function questRewardItemName(id: string): string | undefined {
  return QUEST_REWARD_ITEMS.find((i) => i.id === id)?.name;
}
