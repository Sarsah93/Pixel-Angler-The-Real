/**
 * @file WildFlowerDatabase.ts
 * @description 356차 — 바닷가 들꽃 8종(사용자 결정 2026-12-04 — `.agents/FLORA_SPEC.md` §1).
 *
 * 피는 때는 평년(남부 · 동해안 해안 기준)이고, 그해 실측 기온이 앞뒤로 민다(`FloraEngine.bloomShiftDays`).
 * 지역은 그 꽃이 실제로 흔한 바닷가만 — 수국 · 유채는 제주, 동백은 남해 · 제주 · 울릉(사용자 결정).
 */
import type { WildFlowerSpecies } from '../types/Flora.js';

const EAST = ['gangwon_sokcho', 'gyeongbuk_pohang', 'ulsan', 'hometown'];
const SOUTH = ['busan', 'gyeongnam_geoje', 'jeonnam_yeosu'];
const WEST = ['chungnam_taean', 'incheon'];

export const WILD_FLOWER_DATABASE: readonly WildFlowerSpecies[] = [
  {
    id: 'flower_haedanghwa', nameKo: '해당화', nameEn: 'Beach rose', scientific: 'Rosa rugosa',
    bloomFrom: 520, bloomTo: 720, regions: [...EAST, ...WEST, 'busan', 'ulleungdo'], spots: ['dune', 'roadside'],
    plants: [3, 5], pickMode: 'pick', basePrice: 900, color: 0xe0457a,
    noteKo: '바닷가 모래언덕의 가시 덤불에 피는 진분홍 꽃. 향이 짙다.',
    noteEn: 'A deep pink rose on thorny shrubs along the dunes. Strongly scented.',
  },
  {
    id: 'flower_gaetmekkot', nameKo: '갯메꽃', nameEn: 'Beach morning glory', scientific: 'Calystegia soldanella',
    bloomFrom: 510, bloomTo: 630, regions: [...EAST, ...SOUTH, ...WEST, 'jeju', 'ulleungdo'], spots: ['dune'],
    plants: [4, 6], pickMode: 'pick', basePrice: 400, color: 0xf0a0c0,
    noteKo: '모래 위를 기는 덩굴에 연분홍 나팔꽃이 핀다.',
    noteEn: 'Pale pink trumpets on vines creeping over the sand.',
  },
  {
    id: 'flower_wonchuri', nameKo: '원추리', nameEn: 'Daylily', scientific: 'Hemerocallis fulva',
    bloomFrom: 615, bloomTo: 820, regions: [...EAST, ...SOUTH, ...WEST, 'jeju', 'ulleungdo'], spots: ['hill', 'roadside'],
    plants: [3, 5], pickMode: 'pick', basePrice: 600, color: 0xf08a24,
    noteKo: '긴 꽃대 끝의 주황 꽃. 한 송이는 하루만 핀다.',
    noteEn: 'Orange blooms atop tall stalks. Each flower lasts a single day.',
  },
  {
    id: 'flower_suguk', nameKo: '수국', nameEn: 'Hydrangea', scientific: 'Hydrangea macrophylla',
    bloomFrom: 610, bloomTo: 731, regions: ['jeju'], spots: ['roadside'],
    plants: [3, 4], pickMode: 'pick', basePrice: 1500, color: 0x7f9be8,
    noteKo: '제주 길가를 덮는 둥근 꽃송이. 흙에 따라 푸르거나 붉다.',
    noteEn: 'Round flower heads lining Jeju roads. Blue or pink depending on the soil.',
  },
  {
    id: 'flower_haeguk', nameKo: '해국', nameEn: 'Seashore aster', scientific: 'Aster spathulifolius',
    bloomFrom: 915, bloomTo: 1120, regions: [...EAST, 'busan', 'ulleungdo', 'dokdo', 'jeju'], spots: ['rock'],
    plants: [3, 6], pickMode: 'pick', basePrice: 700, color: 0xb6a0e0,
    noteKo: '갯바위 틈에 붙어 피는 연보라 들국화. 바닷바람에도 꺾이지 않는다.',
    noteEn: 'A pale purple aster clinging to sea rocks. Unbent by the sea wind.',
  },
  {
    id: 'flower_gujeolcho', nameKo: '구절초', nameEn: 'Korean chrysanthemum', scientific: 'Chrysanthemum zawadskii',
    bloomFrom: 910, bloomTo: 1031, regions: [...EAST, ...SOUTH, ...WEST], spots: ['hill', 'meadow'],
    plants: [4, 6], pickMode: 'pick', basePrice: 500, color: 0xf4f0f4,
    noteKo: '가을 산자락의 흰 들국화. 꽃잎 끝이 연분홍으로 물든다.',
    noteEn: 'A white wild chrysanthemum of autumn hillsides, its petal tips blushing pink.',
  },
  {
    id: 'flower_yuchae', nameKo: '유채꽃', nameEn: 'Canola flower', scientific: 'Brassica napus',
    bloomFrom: 310, bloomTo: 430, regions: ['jeju'], spots: ['meadow', 'roadside'],
    plants: [5, 6], pickMode: 'pick', basePrice: 300, color: 0xf4d43a,
    noteKo: '제주의 봄을 알리는 노란 꽃밭.',
    noteEn: 'Yellow fields that announce spring on Jeju.',
  },
  {
    id: 'flower_dongbaek', nameKo: '동백꽃', nameEn: 'Camellia', scientific: 'Camellia japonica',
    bloomFrom: 1201, bloomTo: 331, regions: [...SOUTH, 'jeju', 'ulleungdo'], spots: ['hill', 'roadside'],
    plants: [3, 5], pickMode: 'fallen', basePrice: 800, color: 0xd42a3a,
    noteKo: '한겨울에 피는 붉은 꽃. 질 때 송이째 떨어진다.',
    noteEn: 'A red flower of deep winter. It falls whole when it is done.',
  },
];

const BY_ID = new Map(WILD_FLOWER_DATABASE.map((f) => [f.id, f]));

/** id → 들꽃(없으면 undefined) */
export function wildFlowerOf(id: string): WildFlowerSpecies | undefined {
  return BY_ID.get(id);
}

/** 가방 아이템 id가 들꽃인가(356 — 꽃 아이템 id = 종 id) */
export function isWildFlowerItem(itemId: string): boolean {
  return BY_ID.has(itemId);
}
