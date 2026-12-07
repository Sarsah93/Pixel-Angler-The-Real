/**
 * @file RegionMap.ts
 * @description 지역 상세 필드(탑다운 타일맵) 데이터 타입 및 맵 연결 그래프
 *
 * 실제 지형 지도 이미지를 색상 분류한 타일 그리드(`tools/build_region_maps.py` 산출물,
 * `public/data/<region>/<mapId>.json`)를 게임 씬(`RegionFieldScene`)이 소비한다.
 *
 * 타일 문자 규칙:
 *  '.' = 육지/도로 (이동 가능)
 *  '~' = 바다        (이동 불가, 낚시 캐스팅 대상)
 *  '#' = 건물        (충돌, 상호작용 후보)
 *  ',' = 잔디/공원   (이동 가능)
 *
 * OSM 심리스 v2 확장 (OSM_TILEMAP_SPEC §2 — 2026-08-27):
 *  'r' = 차도        (이동 가능 — 시각 구분(차선·연석) + 자전거 속도 보정 예약)
 *  'w' = 보도/인도   (이동 가능 — 차도와 분리. 차도 양옆 프린지 자동 생성)
 *  's' = 모래사장    (이동 가능, 원투 낚시 가능)
 *  'b' = 방파제·부두 (이동 가능, 낚시 캐스팅의 핵심 발판)
 *
 * 172차 어휘 확장 — 경계 이음을 표현하려면 사이에 끼는 재료가 어휘에 있어야 한다:
 *  'p' = 포장 광장·주차장 (구 '.'·'r')
 *  'd' = 흙바닥·공터     (구 '.')
 *  't' = 갯벌·습지       (구 ','·'s')
 *  'c' = 농경지          (구 ',')
 *  'f' = 숲·관목         (구 ',')
 */

/**
 * 타일 지형 종류.
 *  - road/sidewalk/sand/pier = OSM 심리스 v2 (2026-08-27)
 *  - paved/dirt/tidal/farm/wood = 172차 — 구 어휘는 8글자뿐이라 주차장·공터·갯벌·농경지·숲이
 *    전부 `'.'`(맨땅) 하나로 뭉개졌고, 그래서 포장 옆에 모래가 곧바로 붙었다(사용자 리포트).
 *    전부 OSM 태그에서 직접 나오므로 래스터 없이도 결정적으로 나뉜다.
 */
export type RegionTerrain =
  | 'land' | 'water' | 'building' | 'grass' | 'road' | 'sidewalk' | 'sand' | 'pier'
  | 'paved' | 'dirt' | 'tidal' | 'farm' | 'wood'
  // 183차 — 갯바위(걷기) · 암반 절벽(불가) · 물 위 데크(걷기)
  | 'rock' | 'cliff' | 'deck';

/** 지형 문자 → 지형 종류 매핑 */
export const TERRAIN_BY_CHAR: Record<string, RegionTerrain> = {
  '.': 'land',
  '~': 'water',
  '#': 'building',
  ',': 'grass',
  'r': 'road',
  'w': 'sidewalk',
  's': 'sand',
  'b': 'pier',
  // 172차 신설
  'p': 'paved',
  'd': 'dirt',
  't': 'tidal',
  'c': 'farm',
  'f': 'wood',
  // 183차 신설
  'k': 'rock',
  'K': 'cliff',
  'D': 'deck',
};

/** 이동 불가 지형 (그 외는 전부 걸을 수 있다) — 183차: 절벽 추가 */
const BLOCKED: ReadonlySet<RegionTerrain> = new Set<RegionTerrain>(['water', 'building', 'cliff']);

/** 이동 가능 지형 판정 (심리스 v2 + 172차 확장 — 물·건물만 막는다) */
export function isWalkableTerrain(t: RegionTerrain | undefined): boolean {
  return t !== undefined && !BLOCKED.has(t);
}

/**
 * 낚시 발판 지형 판정 — 심리스 모드의 캐스팅 규칙(OSM_TILEMAP_SPEC §5):
 * `fishableFrom = (방파제 'b' | 모래사장 's') && 인접 8방향에 바다 '~'`.
 * 인접 검사는 그리드를 가진 호출측(씬)이 수행하고, 여기는 발판 지형 여부만 답한다.
 */
export function isFishableStandTerrain(t: RegionTerrain | undefined): boolean {
  return t === 'pier' || t === 'sand' || t === 'tidal' || t === 'rock' || t === 'deck';
}

// ═══════════════════════════════════════════════════════════════════
// OSM 심리스 v2 — 지역 메타 · POI (OSM_TILEMAP_SPEC §4·§5, 2026-08-27)
// ═══════════════════════════════════════════════════════════════════

/** 지역 메타 — `pixelazed/<region>/meta.json` 로드 결과 (build_osm_tilemap.py 산출) */
export interface RegionMeta {
  region: string;
  /** (남, 서, 북, 동) — WGS84 */
  bbox: [number, number, number, number];
  /** 1타일 = N 미터 (현재 10) */
  tileMeters: number;
  width: number;
  height: number;
  /** 스폰 타일 [tx, ty] — 대략 좌표를 build가 최근접 이동가능 타일로 스냅한 값 */
  spawn?: [number, number] | null;
  spawnName?: string;
  /** 스폰이 대략값(±수백 m)임을 표시 — terrain.txt 검수 대상 */
  spawnApprox?: boolean;
}

/** OSM 추출 POI 타입 (스펙 §4 — ferry_terminal = 배낚시 확장 훅) */
export type PoiType =
  | 'shop' | 'toilet' | 'police' | 'ferry_terminal' | 'fuel' | 'restaurant'
  | 'cafe' | 'market' | 'bank' | 'pharmacy' | 'lighthouse' | 'info'
  | 'viewpoint' | 'lodging' | 'fishing_spot'
  // 183차 — 정자·쉼터(amenity=shelter · shelter_type=gazebo). 건물 블록이 아니라 지물 프롭으로 선다
  | 'pavilion';

/** OSM 심리스 POI — 타일과 분리된 `pois.json` 항목 */
import type { DineStyle } from './Dine.js';

export interface RegionPoi {
  type: PoiType;
  /** type='shop'일 때 OSM shop=* 값 보존 (seafood/convenience/supermarket …) */
  shopKind?: string;
  name: string;
  /**
   * OSM 공식 영문명(`name:en`) — 영어 로케일 라벨용 (120차).
   * 상호명은 실제 간판이라 한국어 `name` 이 정본이고, 이건 표시층 보조다.
   * OSM 에 태그가 없으면 빈 문자열이며 클라이언트 사전(`i18n/en_pois.ts`)이 메운다.
   */
  nameEn?: string;
  tx: number;
  ty: number;
  /**
   * 출입구 타일 (손 지정 오버라이드). 없으면 클라이언트가 앵커에서 가장 가까운
   * 'r'/'.' 타일을 문 위치로 자동 배치한다 (스펙 §4 출입구 규칙).
   */
  door?: [number, number];
  osmId: number;
  /**
   * 출처(217차). 없으면 OSM. `'capture'` = 사용자 지도 캡처에서 판독해 합친 가게
   * (`tools/merge_capture_pois.py` — osmId는 음수라 OSM id와 겹치지 않는다).
   */
  src?: 'osm' | 'capture';
  /** 370차 — 음식점 갈래(`tools/classify_dine.py`가 원래 이름 · cuisine으로 적는다). 없으면 클라이언트가 화면 이름으로 가른다 */
  dine?: DineStyle;
}

/** 차도 중심선 벡터 (build_osm_tilemap.py roads.json) — 타일 좌표 폴리라인 */
export interface RegionRoad {
  /** OSM highway 클래스 (primary/residential …) */
  cls: string;
  /** 차도 폭 (타일 수) */
  w: number;
  /** 방향당 차로 수 (차선 점선 개수 = lanes − 1) */
  lanes?: number;
  /** 회전교차로 링 (OSM junction=roundabout — pts 순서 = 주행 방향, 반시계) */
  roundabout?: boolean;
  /** 일방통행 (pts 순서 = 주행 방향) */
  oneway?: boolean;
  pts: [number, number][];
}

/** 수동 배치 프롭 (dev 맵 편집기 — patch.json) */
export interface RegionProp {
  /** 타일 좌표 — **소수 허용**(106차 자유 배치: 겹침 허용 모드에서 타일 격자에 스냅하지 않는다) */
  tx: number;
  ty: number;
  /** 프롭 id (client SeamlessChunks PROP_DEFS 키) */
  id: string;
  /** 회전 (0=0° 1=90° 2=180° 3=270°) — 편집기 R/Shift+R */
  rot?: 0 | 1 | 2 | 3;
  /** 좌우 반전 */
  fx?: boolean;
  /** 상하 반전 */
  fy?: boolean;
  /** 겹침 허용으로 놓인 것 — 충돌 바디를 만들지 않는다(테트라포드 무더기 등) */
  free?: boolean;
}

/**
 * 타일 그림 오버라이드(106차) — 편집기에서 **개별 시트 셀**을 지형 위에 찍은 것.
 * 걷기·충돌은 여전히 지형 문자(`tiles`)가 결정하고, 이 목록은 **그림만** 바꾼다.
 */
export interface RegionTileTex {
  tx: number;
  ty: number;
  /** 텍스처 키 (TileCatalog.PLACEABLE_TILES.key) */
  tex: string;
  rot?: 0 | 1 | 2 | 3;
  fx?: boolean;
  fy?: boolean;
}

/**
 * dev 맵 편집기 패치 — `pixelazed/<region>/patch.json` (정본) = `public/data/<region>/patch.json`.
 * 타일 오버라이드는 build_region_maps가 seamless.json에 굽고, 런타임도 로드 시 한 번 더 덮어쓴다
 * (재빌드 없이 F5 반영). 프롭·지붕 오버라이드는 런타임 전용.
 */
export interface RegionPatch {
  /** [col, row, 타일 문자] */
  tiles: [number, number, string][];
  props: RegionProp[];
  /** 건물 컴포넌트 좌상단 "c,r" → 지붕 팔레트 인덱스 */
  roofs: Record<string, number>;
  /** 도로 벡터 전체 오버라이드 (편집기 도로 툴 — 있으면 roads.json 대신 이 목록을 쓴다) */
  roads?: RegionRoad[];
  /** 개별 타일 그림 오버라이드 (106차 — 그림만, 걷기는 tiles가 결정) */
  tileTex?: RegionTileTex[];
  /**
   * 고도 층(183차) — `[col, row, level]`. 없는 타일은 0층. 이동은 같은 층끼리 또는 계단을 통해서만
   * (`rules/Elevation.ts`). 층 경계는 절벽(옆면·그림자)으로 그려지고 벽으로 막힌다.
   */
  levels?: [number, number, number][];
  /** 계단(183차) — 층 사이 1타일 전이 */
  stairs?: RegionStair[];
  /** 방파제 피복 지정(183차) — 성분별 테트라포드/사석 + 물 쪽 방위 */
  armor?: RegionArmor[];
  /** 고가도로·대교 상판(184차) — 지면 위 두 번째 층 (`rules/Overpass.ts`) */
  overpasses?: RegionOverpass[];
}

// 184차 — 고가 계약도 규칙 모듈이 정본이다
import type { RegionOverpass } from '../rules/Overpass.js';
export type { RegionOverpass };

// 183차 — 계단·피복 계약은 규칙 모듈이 정본이다(판정 함수와 한 파일)
import type { RegionStair, RegionArmor } from '../rules/Elevation.js';
export type { RegionStair, RegionArmor };

/**
 * 지역 렌더 모드 — 'seamless'면 SEAMLESS_REGIONS에 등록된 지역은
 * 심리스 단일 맵(청크 스트리밍)으로 열리고 맵 그래프(엣지 전환)를 무시한다.
 * 미등록 지역(부산·홈타운 등)은 모드와 무관하게 legacy 그래프로 동작한다.
 * legacy 7맵 체인(SOKCHO_MAP_GRAPH)은 삭제하지 않는다 — 폴백용 보존 (스펙 §5).
 */
export const ACTIVE_REGION_MODE: 'legacy' | 'seamless' = 'seamless';

/** 심리스 지역 정의 — 데이터 폴더(`public/` 기준)와 표시 이름 */
export interface SeamlessRegionDef {
  /** 데이터 지역 키 (pixelazed·public/data 폴더명 — regions_config.py의 키) */
  dataRegion: string;
  dataDir: string;
  name: string;
  /** 영문 표시 이름 — 영어 로케일 전용 (120차). 비면 사전(`i18n/places.ts`) 폴백 */
  nameEn?: string;
  /** `lights.json`(항로표지 — `tools/extract_lights.py`) 보유 여부. 없는 지역에서 로드하면
   *  Vite dev SPA 폴백이 index.html을 돌려줘 JSON 파싱 pageerror가 난다(함정 — 17차 depthProfileUrl과 동일). */
  hasLights?: boolean;
  /** `fishfarms.json`(어촌계 어장 폴리곤 — `tools/extract_fishfarms.py`) 보유 여부. 같은 SPA 폴백 함정 */
  hasFishFarms?: boolean;
  /** 239차 — `buildings.json`(OSM 건물 윤곽 · 종류 · 층수 — `tools/extract_osm_buildings.py`) 보유 여부. 같은 SPA 폴백 함정 */
  hasBuildings?: boolean;
}

/**
 * 262차 — 한 WorldMap 지역 안에 **데이터 지역(bbox)이 여럿**일 때의 구역별 매핑.
 * 속초는 bbox 하나가 출조 구역 둘(속초항 · 동명항)을 다 덮지만, 부산은 감천항 · 암남공원(감천 bbox)과
 * 백운포(10 km 동쪽 — 별도 bbox)가 한 지도에 들어가지 않는다(속초 크기 bbox 규칙 — `tools/regions_config.py`).
 * 키 = 출조 구역의 `RegionAreaNode.fieldMapId`(WorldMapScene이 필드에 넘기는 `mapId`). 표에 없는 구역은
 * `SEAMLESS_REGIONS[regionId]`(지역 기본)로 간다.
 */
export const SEAMLESS_AREA_REGIONS: Record<string, SeamlessRegionDef> = {};

/**
 * 239차 — OSM 건물 하나(buildings.json · `tools/extract_osm_buildings.py`). '#' 타일은 걷기 · 충돌 정본이고,
 * 이 폴리곤은 **그림**(벽 · 지붕 · 종류)의 정본이다 — 대각선 건물도 타일 계단이 아니라 기울어진 윤곽으로 그린다.
 */
export interface RegionBuilding {
  id: string;
  /** 종류 — OSM building=*를 묶은 것 */
  kind: 'apartments' | 'commercial' | 'house' | 'public' | 'industrial' | 'roof' | 'yes';
  /** 층수(building:levels) — 없으면 종류 · 면적으로 어림 */
  levels?: number;
  name?: string;
  /** 윤곽(타일 좌표 · 소수 · 시계 방향 · 닫지 않음) */
  pts: [number, number][];
}

/** 항로표지(등대·등주) — `lights.json` 1건 (114차). OSM `seamark` 노드에서 추출 */
export interface RegionLight {
  tx: number;
  ty: number;
  /** 등화 색 — 한국 항로표지 관례: red = 홍색 등대(우현) · green = 백색 등대 + 녹색 등화(좌현) · white */
  colour: 'red' | 'green' | 'white';
  /** lighthouse = 등대 탑 · beacon = 등주(기둥 + 두표) */
  kind: 'lighthouse' | 'beacon';
  /** 언덕 위 대형 등대(`light_major`) — 방파제 등대보다 큰 스프라이트 */
  major?: boolean;
  name?: string;
}

/**
 * 262차 — 부산 데이터 지역 둘(속초 크기 bbox · `tools/regions_config.py` `busan_gamcheon` · `busan_baegunpo`).
 * 등대 · 건물 파일은 워크플로 「OSM 지역 수집」이 항상 써 둔다(빈 배열이라도) — 플래그는 파일이 있을 때만(SPA 폴백 함정).
 * 어장 폴리곤(`fishfarms.json`)은 원본 SHP(114 MB · gitignore)가 있어야 뽑을 수 있어 아직 없다.
 */
const BUSAN_GAMCHEON: SeamlessRegionDef = {
  dataRegion: 'busan_gamcheon', dataDir: 'data/busan_gamcheon', name: '부산 감천항', nameEn: 'Busan Gamcheon Port',
  hasLights: true, hasBuildings: true,
};
const BUSAN_BAEGUNPO: SeamlessRegionDef = {
  dataRegion: 'busan_baegunpo', dataDir: 'data/busan_baegunpo', name: '부산 백운포', nameEn: 'Busan Baegunpo',
  hasLights: true, hasBuildings: true,
};

/** 262차 — 다른 육지 지역 11 데이터 지역(속초 크기 bbox — `tools/regions_config.py` v4). 울릉 · 독도(배 전용)는 아직 */
const def = (dataRegion: string, name: string, nameEn: string): SeamlessRegionDef =>
  ({ dataRegion, dataDir: `data/${dataRegion}`, name, nameEn, hasLights: true, hasBuildings: true });
const ULSAN_BANGEOJIN = def('ulsan', '울산 방어진', 'Ulsan Bangeojin');
const POHANG_GURYONGPO = def('pohang_guryongpo', '포항 구룡포', 'Pohang Guryongpo');
const GEOJE_JISEPO = def('geoje_east', '거제 지세포', 'Geoje Jisepo');
const GEOJE_HAEGEUMGANG = def('geoje_south', '거제 해금강', 'Geoje Haegeumgang');
const YEOSU_CITY = def('yeosu_city', '여수', 'Yeosu');
const TAEAN_ANHEUNG = def('taean_anheung', '태안 안흥', 'Taean Anheung');
const TAEAN_MANRIPO = def('taean_manripo', '태안 만리포', 'Taean Mallipo');
const JEJU_DODU = def('jeju_city', '제주 도두', 'Jeju Dodu');
const JEJU_MOSEULPO = def('jeju_moseulpo', '제주 모슬포', 'Jeju Moseulpo');
const JEJU_SEOGWIPO = def('jeju_seogwipo', '제주 서귀포', 'Jeju Seogwipo');
const INCHEON_YEONAN = def('incheon_yeonan', '인천 연안부두', 'Incheon Yeonan Pier');
// 294차 — 배 전용 섬 지역(6 · 7장). 울릉은 동남 해안(사동 · 도동 · 행남등대 · 저동)만 굽는다 · 독도는 동도 접안시설 둘레
const ULLEUNG_DODONG = def('ulleung', '울릉도 도동', 'Ulleungdo Dodong');
const DOKDO_DONGDO = def('dokdo', '독도', 'Dokdo');

/** WorldMap 지역 ID → 심리스 지역 정의 (등록 = 심리스 개방). 구역별로 다른 데이터 지역은 `SEAMLESS_AREA_REGIONS` */
export const SEAMLESS_REGIONS: Record<string, SeamlessRegionDef> = {
  gangwon_sokcho: { dataRegion: 'sokcho_v2', dataDir: 'data/sokcho_v2', name: '속초', nameEn: 'Sokcho', hasLights: true, hasFishFarms: true, hasBuildings: true },
  // 262차 — 지역 기본은 감천(감천항 서 · 동방파제 · 암남공원). 백운포 구역만 아래 표가 다른 데이터 지역으로 보낸다
  busan: BUSAN_GAMCHEON,
  // 262차 — 지역 기본(첫 구역). 둘째 · 셋째 구역은 아래 표
  ulsan: ULSAN_BANGEOJIN,
  gyeongbuk_pohang: POHANG_GURYONGPO,
  gyeongnam_geoje: GEOJE_JISEPO,
  jeonnam_yeosu: YEOSU_CITY,
  chungnam_taean: TAEAN_ANHEUNG,
  jeju: JEJU_DODU,
  incheon: INCHEON_YEONAN,
  ulleungdo: ULLEUNG_DODONG,   // 294차
  dokdo: DOKDO_DONGDO,         // 294차
};
SEAMLESS_AREA_REGIONS['busan_baegunpo_1'] = BUSAN_BAEGUNPO;
SEAMLESS_AREA_REGIONS['busan_namhang_1'] = BUSAN_GAMCHEON;   // 263차 — 남항 · 공동어시장(감천 bbox 북쪽 확장분)
SEAMLESS_AREA_REGIONS['geoje_haegeumgang_1'] = GEOJE_HAEGEUMGANG;
SEAMLESS_AREA_REGIONS['taean_manripo_1'] = TAEAN_MANRIPO;
SEAMLESS_AREA_REGIONS['jeju_moseulpo_1'] = JEJU_MOSEULPO;
SEAMLESS_AREA_REGIONS['jeju_seogwipo_1'] = JEJU_SEOGWIPO;

/**
 * 현재 모드에서 이 지역이 심리스로 열리는가 (아니면 undefined = legacy 경로).
 * 262차 — `mapId`(출조 구역의 fieldMapId)를 주면 구역별 데이터 지역(`SEAMLESS_AREA_REGIONS`)이 지역 기본보다 먼저다.
 */
export function seamlessRegionOf(regionId: string, mapId?: string): SeamlessRegionDef | undefined {
  if (ACTIVE_REGION_MODE !== 'seamless') return undefined;
  return (mapId ? SEAMLESS_AREA_REGIONS[mapId] : undefined) ?? SEAMLESS_REGIONS[regionId];
}

/** 262차 — 등록된 심리스 데이터 지역 전부(지역 기본 + 구역별) — 이름 사전 등록 · 점검용. 같은 정의는 한 번만 */
export function allSeamlessRegionDefs(): SeamlessRegionDef[] {
  const out: SeamlessRegionDef[] = [];
  for (const d of [...Object.values(SEAMLESS_REGIONS), ...Object.values(SEAMLESS_AREA_REGIONS)]) {
    if (!out.some((x) => x.dataRegion === d.dataRegion)) out.push(d);
  }
  return out;
}

/** 맵 상의 관심지점(POI) — 식당/카페/마트 등 아이콘 추론 결과 */
export interface RegionMapPoi {
  /** 타일 열 좌표 */
  col: number;
  /** 타일 행 좌표 */
  row: number;
  /** POI 종류 (현재 아이콘 색 추론: 'food' 등) */
  kind: string;
}

/**
 * 지역 상세 맵 1장의 타일 데이터 (JSON 스키마)
 * `tools/build_region_maps.py`가 생성.
 */
export interface RegionMapData {
  /** 맵 고유 ID (파일명과 동일) */
  id: string;
  /** 표시 이름 */
  name: string;
  /** 원본 이미지 픽셀 / 타일 (분류 해상도) */
  tile: number;
  /** 그리드 열 수 */
  cols: number;
  /** 그리드 행 수 */
  rows: number;
  /** 지형 문자 그리드 (행 배열, 각 행은 cols 길이 문자열) */
  terrain: string[];
  /** 추출된 POI 목록 */
  pois: RegionMapPoi[];
}

/** 맵 가장자리 방향 */
export type EdgeDir = 'N' | 'S' | 'E' | 'W';

/** 반대 방향 헬퍼 (전환 시 진입 엣지 계산용) */
export const OPPOSITE_EDGE: Record<EdgeDir, EdgeDir> = {
  N: 'S', S: 'N', E: 'W', W: 'E',
};

/** 한 맵의 가장자리별 이웃 맵 연결 정의 */
export interface RegionMapLinks {
  N?: string;
  S?: string;
  E?: string;
  W?: string;
}

/** 지역 맵 그래프 노드 (맵 ID → 이웃 연결) */
export interface RegionMapNode {
  /** 맵 ID */
  id: string;
  /** 표시 이름 */
  name: string;
  /** 영문 표시 이름 — 영어 로케일 전용 (120차). 비면 사전(`i18n/places.ts`) 폴백 */
  nameEn?: string;
  /** 가장자리별 이웃 맵 연결 */
  links: RegionMapLinks;
}

/** 지역 맵 그래프 (지역 ID → 노드 배열 + 진입 시작 맵) */
export interface RegionMapGraph {
  /** 지역 ID (WorldMap regionDatabaseId 계열) */
  region: string;
  /** WorldMap에서 진입 시 시작하는 맵 ID */
  entryMapId: string;
  /** 정적 파일 경로 접두 (`public/` 기준) */
  dataDir: string;
  /**
   * 실측 연안 수심 프로필 JSON 경로 (`public/` 기준).
   * 미지정 지역은 로드 시도 자체를 하지 않는다 — Vite dev의 SPA 폴백이
   * 404 대신 index.html을 돌려줘 JSON 파싱 에러가 나기 때문.
   * (`tools/build_depth_profiles.py`로 생성 후 여기에 경로 등록)
   */
  depthProfileUrl?: string;
  /** 맵 노드 목록 */
  nodes: RegionMapNode[];
}

/**
 * 속초 지역 맵 연결 그래프
 *
 * 공간 배치 (사용자 명세):
 *  - 속초항: 세로 스택 — 북측(1) 위, 중앙(2) 가운데, 남측(3) 아래
 *  - 속초항 북측(1)의 우측(E)에 연결로(브릿지)
 *  - 브릿지 우측(E)에 동명항 북측(1)
 *  - 동명항: 세로 스택 — 북측(1) 위, 중앙(2), 남측(3) 아래 (방파제)
 *
 * 이동 체인:
 *  속초항 남측 ↕ 속초항 중앙 ↕ 속초항 북측 ↔ 연결로 ↔ 동명항 북측 ↕ 동명항 중앙 ↕ 동명항 남측
 */
export const SOKCHO_MAP_GRAPH: RegionMapGraph = {
  region: 'gangwon_sokcho',
  entryMapId: 'sokcho_sokchohang_1',
  dataDir: 'data/sokcho',
  depthProfileUrl: 'data/depth/gangwon_sokcho.json',
  nodes: [
    { id: 'sokcho_sokchohang_3', name: '속초항 (남측)', nameEn: 'Sokcho Port (South)',
      links: { N: 'sokcho_sokchohang_2' } },
    { id: 'sokcho_sokchohang_2', name: '속초항 (중앙)', nameEn: 'Sokcho Port (Central)',
      links: { N: 'sokcho_sokchohang_1', S: 'sokcho_sokchohang_3' } },
    { id: 'sokcho_sokchohang_1', name: '속초항 (북측)', nameEn: 'Sokcho Port (North)',
      links: { S: 'sokcho_sokchohang_2', E: 'sokcho_sokchohang_dongmyeonghang' } },
    { id: 'sokcho_sokchohang_dongmyeonghang', name: '속초항·동명항 연결로', nameEn: 'Sokcho–Dongmyeong Link Road',
      links: { W: 'sokcho_sokchohang_1', E: 'sokcho_dongmyeonghang_1' } },
    { id: 'sokcho_dongmyeonghang_1', name: '동명항 (북측)', nameEn: 'Dongmyeong Port (North)',
      links: { W: 'sokcho_sokchohang_dongmyeonghang', S: 'sokcho_dongmyeonghang_2' } },
    { id: 'sokcho_dongmyeonghang_2', name: '동명항 (중앙)', nameEn: 'Dongmyeong Port (Central)',
      links: { N: 'sokcho_dongmyeonghang_1', S: 'sokcho_dongmyeonghang_3' } },
    { id: 'sokcho_dongmyeonghang_3', name: '동명항 (남측·방파제)', nameEn: 'Dongmyeong Port (South · Breakwater)',
      links: { N: 'sokcho_dongmyeonghang_2' } },
  ],
};

/**
 * 부산 지역 맵 연결 그래프 (2026-07-17, 사용자 명세)
 *
 * 4개 출조 구역 — 그래프는 3개의 분리된 컴포넌트로 구성된다
 * (서방파제 / 동방파제+암남 / 백운포. 구역 간 직접 연결은 동방파제↔암남뿐):
 *
 *  감천항 서방파제 : 감천동(1) ↕ 방파제(2)                  — 1이 스폰 맵
 *  감천항 동방파제 : 제3부두(1) ↕ 수산시장(2) ↕ 동방파제(3)  — 1이 스폰 맵
 *                    제3부두(1) ↔E↔ 암남공원 주차장(1)
 *  암남공원 주차장 : 단일 맵 — 동방파제 1번과 W 연결          — 스폰 맵
 *  백운포 체육공원 : 공원(1) ↕ 방파제(2, 바다쪽 브릿지 아래)   — 1이 스폰 맵
 *
 * 각 구역의 스폰 맵은 WorldMap의 RegionAreaNode.fieldMapId로 지정된다.
 * entryMapId는 구역 미지정 진입 시의 폴백일 뿐이다.
 */
export const BUSAN_MAP_GRAPH: RegionMapGraph = {
  region: 'busan',
  entryMapId: 'busan_gamcheon_west_1',
  dataDir: 'data/busan',
  nodes: [
    // ── 감천항 서방파제 (마을 위 ↕ 방파제 아래) ──
    { id: 'busan_gamcheon_west_1', name: '감천항 서방파제 (감천동)', nameEn: 'Gamcheon West Breakwater (Gamcheon-dong)',
      links: { S: 'busan_gamcheon_west_2' } },
    { id: 'busan_gamcheon_west_2', name: '감천항 서방파제', nameEn: 'Gamcheon West Breakwater',
      links: { N: 'busan_gamcheon_west_1' } },

    // ── 감천항 동방파제 (부두 위 ↕ 수산시장 ↕ 방파제 아래, 부두 동쪽 ↔ 암남) ──
    { id: 'busan_gamcheon_east_1', name: '감천항 제3부두·모지포', nameEn: 'Gamcheon Pier 3 · Mojipo',
      links: { S: 'busan_gamcheon_east_2', E: 'busan_amnam_1' } },
    { id: 'busan_gamcheon_east_2', name: '감천항 제4부두·수산시장', nameEn: 'Gamcheon Pier 4 · Fish Market',
      links: { N: 'busan_gamcheon_east_1', S: 'busan_gamcheon_east_3' } },
    { id: 'busan_gamcheon_east_3', name: '감천항 동방파제', nameEn: 'Gamcheon East Breakwater',
      links: { N: 'busan_gamcheon_east_2' } },

    // ── 암남공원 주차장 (서쪽으로 동방파제 부두와 연결) ──
    { id: 'busan_amnam_1', name: '암남공원 주차장', nameEn: 'Amnam Park Parking',
      links: { W: 'busan_gamcheon_east_1' } },

    // ── 백운포 체육공원 (공원 위 ↕ 방파제 아래) ──
    { id: 'busan_baegunpo_1', name: '백운포 체육공원', nameEn: 'Baegunpo Sports Park',
      links: { S: 'busan_baegunpo_2' } },
    { id: 'busan_baegunpo_2', name: '백운포 방파제', nameEn: 'Baegunpo Breakwater',
      links: { N: 'busan_baegunpo_1' } },
  ],
};

/**
 * 홈타운(집) 맵 그래프 (HOMETOWN_HOME_SPEC 2026-07-28)
 * 단일 맵 — 엣지 연결 없음(4방 경계 이동 불가). 저장은 집 실내 침대에서만.
 * 오브젝트 초기 배치·스폰은 core/types/HomeBase.ts (HOMETOWN_OBJECTS/HOMETOWN_SPAWN).
 */
export const HOMETOWN_MAP_GRAPH: RegionMapGraph = {
  region: 'hometown',
  entryMapId: 'hometown_home',
  dataDir: 'data/hometown',
  nodes: [
    { id: 'hometown_home', name: '홈타운 (집)', nameEn: 'Hometown (Home)', links: {} },
  ],
};

/** 지역 ID → 맵 그래프 조회 */
export const REGION_MAP_GRAPHS: Record<string, RegionMapGraph> = {
  hometown: HOMETOWN_MAP_GRAPH,
  gangwon_sokcho: SOKCHO_MAP_GRAPH,
  busan: BUSAN_MAP_GRAPH,
};

/** 특정 맵 ID가 속한 그래프 노드 조회 */
export function getRegionMapNode(graph: RegionMapGraph, mapId: string): RegionMapNode | undefined {
  return graph.nodes.find((n) => n.id === mapId);
}
