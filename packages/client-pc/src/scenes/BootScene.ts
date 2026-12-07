/**
 * @file BootScene.ts
 * @description 부트 씬 — 에셋 프리로드 및 로딩 화면
 *
 * 게임 시작 시 가장 먼저 실행되는 씬.
 * 모든 에셋을 로드하고 MainMenuScene으로 이동합니다.
 */

import { CROP_PORTRAITS } from '../data/CropPortraits.js';
import { loadUiFonts, uiFontMode } from '../ui/UiTheme.js';
import { FISH_IMAGE_FILES, fishIconKey } from '../data/FishTextures.js';
import { FORAGE_IMAGE_FILES, FARM_WORM_TEX } from '../data/ForageTextures.js';
import { SHORE_CREATURE_DATABASE } from '@tra/core';
import { FURNITURE_SALES } from '../data/ShopCatalog.js';
import { ensureFurnitureIcon } from '../data/HomeFurniture.js';
import Phaser from 'phaser';
import { trimPartArtFiles } from '../ui/TrimPartIcons.js';
import { GUIDES } from '../data/GuideContent.js';
import { HELP_IMAGE_KEYS } from '../data/HelpContent.js';
import { SASHIMI_GUIDE_TEXTURE, registerSashimiGuideFrames } from '../data/SashimiGuideFrames.js';
import { hideLoadingAfterRender, setLoadingProgress, setLoadingStage, showLoading, stageForFile } from '../ui/LoadingOverlay.js';
import { ITEM_ART_ASSETS } from '../data/ItemArtManifest.js';
import { TACKLE_IMAGE_FILES } from '../data/TackleTextures.js';
import { ITEM_IMAGE_FILES } from '../data/ItemImages.js';
import { CLOTHING_ART_FILES } from '../data/ClothingArt.js';   // 359(2) 겉옷 · 우산 그림(복셀 인형에서 옷만)
import { FACE_PORTRAITS } from '../data/FacePortraits.js';
import { FACE_LAYERS } from '../data/FaceLayers.js';
import { prerenderFiles } from './field/PropArt.js';
import { townBuildingFiles } from './field/TownArt.js';
import { vehicleSheetFiles } from './field/VehicleArt.js';
import { preloadSashimiSpeciesPieces } from '../ui/SashimiSpeciesArt.js';
import { beginPacked, finishPacked, packManifestReady } from '../boot/PackedImages.js';

export class BootScene extends Phaser.Scene {
  constructor() {
    super({ key: 'BootScene' });
  }

  preload(): void {
    this.createLoadingScreen();
  }

  /**
   * 371 앞 — 그림 목록(묶은 판)을 받은 뒤에 싣는다. 목록에 든 그림은 낱개 대신 판으로 받고 잘라 원래 키로 등록한다
   * (`boot/PackedImages` — GitHub Pages 요청 수 제한). 목록이 없으면(dev) 예전처럼 낱개로 받는다.
   */
  create(): void {
    void (async () => {
      await packManifestReady();
      if (!this.sys || this.sys.settings.status >= Phaser.Scenes.SHUTDOWN) return;
      beginPacked(this);
      this.loadAssets();
      await new Promise<void>((resolve) => {
        this.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
        this.load.start();
      });
      await finishPacked(this);
      if (!this.sys || this.sys.settings.status >= Phaser.Scenes.SHUTDOWN) return;
      this.afterLoad();
    })();
  }

  private afterLoad(): void {
    // 190차 — 생활용품점 가구 아이콘(가구 그림을 구운 텍스처)
    for (const e of FURNITURE_SALES) if (e.furnKind) ensureFurnitureIcon(this, e.furnKind);
    // 삼면뜨기 픽셀 가이드 시트 → 47컷 그리드 프레임 등록 (지오메트리 = core 단일 소스)
    registerSashimiGuideFrames(this);
    // 335차 — 픽셀 글꼴이 실린 뒤에 첫 글자를 그린다(Text는 한 번 그린 그림을 글꼴이 실린 뒤 다시 그리지 않는다). 못 실어도 5초 뒤 넘어간다
    //  ⚠ `scene.isActive()`로 막지 않는다 — create() 안에서는 아직 RUNNING이 아니라, 곧바로 부르는 길(기본 글꼴)이 멈춘다
    let started = false;
    const go = (): void => {
      if (started || !this.sys || this.sys.settings.status >= Phaser.Scenes.SHUTDOWN) return;
      started = true;
      hideLoadingAfterRender(this.game, 3);   // 219차 — 메인 화면이 그려진 뒤 가림막을 걷는다
      this.scene.start('MainMenuScene');
    };
    if (uiFontMode() === 'pixel') void loadUiFonts().then(go); else go();
  }

  /**
   * 219차 — 로딩 화면은 HTML 가림막(`ui/LoadingOverlay`)이 맡는다. 파일 이름을 하나씩 보여 주던 줄을 걷고
   * 단계 이름(지도 · 인물 · 물고기 그림 · 구성요소)과 진행 막대만 남겼다(사용자 지시).
   */
  private createLoadingScreen(): void {
    const { width, height } = this.cameras.main;
    this.add.rectangle(0, 0, width, height, 0x0a0e14).setOrigin(0, 0);
    showLoading('구성요소 불러오는 중');
    this.load.on('progress', (value: number) => setLoadingProgress(value));
    this.load.on('fileprogress', (file: { key: string; url?: unknown; type?: string }) => {
      setLoadingStage(stageForFile(file));
    });
    this.load.on('complete', () => setLoadingStage('게임 준비 중'));
  }

  private loadAssets(): void {
    // ─── 폰트 로드 (Google Fonts — 온라인 환경)
    const fontLink = document.createElement('link');
    fontLink.rel = 'stylesheet';
    fontLink.href = 'https://fonts.googleapis.com/css2?family=Press+Start+2P&family=Noto+Sans+KR:wght@400;700&display=swap';
    document.head.appendChild(fontLink);

    // ─── 월드맵 픽셀 배경 이미지 ───
    // webglmap_pixelazed.png: VWorld 위성 이미지를 픽셀화 처리한 대한민국 지도
    this.load.image('korea_pixel_map', 'webglmap_pixelazed.png');

    // ─── 지역 상세 픽셀 지도 (줌인 진입용) ───
    // pixelazed/{slug}_2_pixelazed.png → 텍스처 키 zoom_{slug}
    // WORLD_NODE_DATABASE.mapSlug 와 매핑됨. 아직 준비되지 않은 지역(예: taean)은
    // 파일이 없어 loaderror가 발생하지만, WorldMapScene에서 존재 여부를 확인해 안전 처리.
    const REGION_MAP_SLUGS = [
      'sokcho', 'incheon', 'taean', 'pohang', 'ulsan',
      'busan', 'geoje', 'yeosu', 'jeju', 'ulleung', 'dokdo',
    ];
    REGION_MAP_SLUGS.forEach((slug) => {
      this.load.image(`zoom_${slug}`, `pixelazed/${slug}_2_pixelazed.png`);
    });

    // 준비되지 않은 지역 지도(404) 로드 실패는 치명적이지 않으므로 조용히 로그만 남김
    this.load.on('loaderror', (file: { key: string }) => {
      if (file.key.startsWith('zoom_')) {
        console.warn(`[BootScene] 지역 지도 미준비: ${file.key} (해당 지역은 '준비중'으로 표시됨)`);
      }
    });

    // ─── 통합 가이드 허브 삽화 19장 (game_guide_hub.html SVG → PNG 640×300) ───
    // 파이트 5 · 회수 4 · 밑밥 5 · 회뜨기 5 — 텍스처 키/문구는 data/GuideContent.ts
    const guideKeys = new Set<string>();   // 같은 삽화를 여러 페이지가 공유(116차 bite 카테고리) — 중복 로드 방지
    for (const cat of GUIDES) {
      for (const pg of cat.pages) {
        if (guideKeys.has(pg.textureKey)) continue;
        guideKeys.add(pg.textureKey);
        this.load.image(pg.textureKey, `guide/${pg.textureKey}.png`);
        // 영어판 삽화 — 현재 guide_fight_6만 존재(나머지 목업 SVG는 한국어판 유지)
        if (pg.textureKey === 'guide_fight_6') this.load.image(`${pg.textureKey}_en`, `guide/${pg.textureKey}_en.png`);
      }
    }

    // ─── 도움말 라이브러리 실캡처 (116차 — tools/capture_help_images.cjs 산출, 주석 오버레이 포함) ───
    for (const key of HELP_IMAGE_KEYS) this.load.image(key, `guide/help/${key}.png`);
    // 영어 로케일용 주석판 — 파일이 없으면 로드 실패로 끝나고(404 무해)
    // 패널은 textures.exists로 한국어판에 폴백한다 (119차 ⑥)
    for (const key of HELP_IMAGE_KEYS) this.load.image(`${key}_en`, `guide/help/${key}_en.png`);

    // ─── 삼면뜨기 픽셀 가이드 시트 (선행 9컷 + 본편 38컷, 2024×2154 단일 시트) ───
    // 개별 컷은 자르지 않고 create()에서 그리드 프레임으로 등록 (SashimiGuideFrames)
    this.load.image(SASHIMI_GUIDE_TEXTURE, 'guide/sashimi_pixel_guide.png');

    // ─── 음식/생선 아이템 이미지 에셋 ───
    // food/: 아이템 아이콘 (인벤토리/상점 소켓용, 64x64 도트)
    // fish/: 어획 연출용 실사 픽셀화 생선 이미지 (낚시 성공 팝업/상세보기)
    this.load.image('food_assorted_sashimi', 'food/assorted_sashimi.png');
    // 불요리 완성 요리 실사 — 서더리(stew_red)와 통생선(stew_red_whole)은 재료 구성이 달라 그림도 다르다(170차)
    this.load.image('food_stew_red', 'food/stew_red.png');                   // 서더리 매운탕
    this.load.image('food_stew_red_whole', 'food/stew_red_whole.png');       // 통생선 매운탕
    // 나머지 레시피 7종(255차 — Gemini · 매운탕과 같은 셀 3px · 188칸 · `tools/dish_photos.cjs`가 `food assets/dishes/`에서 굽는다)
    for (const id of ['stew_clear', 'grill_fish', 'braise_fish', 'stirfry_squid', 'soup_clam', 'porridge_abalone', 'grill_eel', 'stirfry_namul',   // 284차 나물 볶음
      'stew_cod_geoje', 'grill_tilefish_jeju', 'braise_saury_guryongpo', 'stew_hamo_yeosu']) {   // 303차 지역 레시피 넷
      this.load.image(`food_${id}`, `food/${id}.png`);
    }
    // 255차 — 칸 아이콘 판(긴 변 64px · `food/icon/`) — 가방 · 상점 칸은 570px 사진을 줄여 그리지 않는다(`fitFishTexture`)
    for (const id of ['assorted_sashimi', 'stew_red', 'stew_red_whole', 'stew_clear', 'grill_fish', 'braise_fish', 'stirfry_squid', 'soup_clam', 'porridge_abalone', 'grill_eel', 'stirfry_namul',
      'stew_cod_geoje', 'grill_tilefish_jeju', 'braise_saury_guryongpo', 'stew_hamo_yeosu']) {
      this.load.image(`food_${id}__icon`, `food/icon/${id}.png`);
    }

    // ─── 과증식 해양생물 실사 4종 (170차) ───
    // 필드 렌더는 core `NuisanceArt` 절차 도트가 담당하고, 이 실사는 상세보기·도감용이다.
    this.load.image('nuisance_moon_jelly', 'nuisance/moon_jelly.png');       // 보름달물해파리
    this.load.image('nuisance_nomura_jelly', 'nuisance/nomura_jelly.png');   // 노무라입깃해파리
    this.load.image('nuisance_blue_bat_star', 'nuisance/blue_bat_star.png'); // 별불가사리
    this.load.image('nuisance_amur_star', 'nuisance/amur_star.png');         // 아무르불가사리

    // ─── 어종 외 아이템·해루질 자원 투명 도트 아이콘 ───
    // 인벤토리 슬롯과 상세보기에서 같은 키를 공유한다. 누락 시 기존 px/절차 아이콘으로 폴백.
    // 249차 — 낚시 장비 그림(사용자 그림 · Gemini 그림)은 카드(228×90 안) + 64px 아이콘만 싣는다(`TACKLE_IMAGE_FILES` · `tools/tackle_cards.cjs`).
    //   원본(1,000px 안팎 — 장당 텍스처 6MB)은 `food assets/tackle/`에 있다. 아래 표에는 장비 밖의 것만 남았다.
    const ITEM_ICON_ASSETS: Record<string, string> = {
      forage_octopus_vulgaris: 'fish/common_octopus.png',   // 하모니 — 채집한 돌문어도 낚은 참문어와 같은 그림
      [fishIconKey('forage_octopus_vulgaris')]: 'fish/icon/common_octopus.png',   // 248차 — 가방 칸은 64px 아이콘
      honmushi_straight_px: 'item-icons/honmushi_straight_px.png',   // 229차 — 파기 판에서 끌려 나오는 1자형 혼무시(원본은 food assets/tackle/)
    };
    for (const [key, path] of Object.entries(ITEM_ICON_ASSETS)) this.load.image(key, path);
    for (const [key, file] of Object.entries(TACKLE_IMAGE_FILES)) {
      this.load.image(key, `tackle/${file}`);
      this.load.image(fishIconKey(key), `tackle/icon/${file}`);
    }
    // 255차 — 장비 밖 아이템 그림(Gemini — 먹을거리 · 살림 · 설치 · 가구 · 농사)도 카드(228×90 안) + 64px 아이콘만(`tools/item_cards.cjs`).
    //   옛 코드 그림 키(`art_*`)는 키를 그대로 두고 그림만 바뀐다 — `tools/item_art/build.py`가 그 키를 굽지 않는다.
    for (const [key, file] of Object.entries(ITEM_IMAGE_FILES)) {
      this.load.image(key, `items/${file}`);
      this.load.image(fishIconKey(key), `items/icon/${file}`);
    }
    // 359(2) 겉옷 · 우산 — 복셀 인형에서 옷만 구운 그림(`tools/bake_clothing_art.mjs` — 카드 · 64px 아이콘)
    for (const [key, file] of Object.entries(CLOTHING_ART_FILES)) {
      this.load.image(key, `items/clothing/${file}`);
      this.load.image(fishIconKey(key), `items/clothing/icon/${file}`);
    }
    // 248차 — 갯것 · 생미끼 그림은 카드(300×160 안) + 64px 아이콘만 싣는다(`tools/forage_cards.cjs` — 원본은 food assets/forage/)
    for (const [key, file] of Object.entries(FORAGE_IMAGE_FILES)) {
      this.load.image(key, `forage/${file}`);
      this.load.image(fishIconKey(key), `forage/icon/${file}`);
    }
    // 248차 — 해루질 생물 전부의 채집 놀이 판 그림(44px · 머리 왼쪽)과 필드 점 그림(24px). 텃밭 땅지렁이도 같은 굽기
    for (const c of SHORE_CREATURE_DATABASE) {
      if (c.harvestItemId) continue;   // 299차 — 산나물은 코드 도트 포기(`WildGreenSprites` — 299(2))를 쓴다 — 판 · 점 그림 파일이 없다
      this.load.image(`forageboard_${c.id}`, `forage-board/${c.id}.png`);
      this.load.image(`forage_dot_${c.id}`, `forage-dot/${c.id}.png`);
    }
    this.load.image(FARM_WORM_TEX, 'forage-dot/earthworm.png');
    // 코드로 그린 아이템 그림(`tools/item_art/build.py` → `data/ItemArtManifest.ts`) — 사진 · 도트가 없는 아이템의 그림.
    // 아이템 id 로 찾으므로(`ui/ItemIcon.itemArtKeyOf`) 세이브에 든 옛 아이템에도 바로 적용된다.
    for (const [key, path] of Object.entries(ITEM_ART_ASSETS)) this.load.image(key, path);
    // 회썰기(사시미) 미니게임 — 필렛 2뷰 (tools/gen_sashimi_fillet.cjs 생성, 원본 실사 리매핑)
    //  탑뷰 = 일반 회뜨기(위에서 본 필렛) / 측면 = 고급 회뜨기(완만한 슬랩)
    this.load.image('sashimi_fillet_top_bream', 'sashimi/fillet_top_bream.png');
    this.load.image('sashimi_fillet_top_amberjack', 'sashimi/fillet_top_amberjack.png');
    this.load.image('sashimi_fillet_top_halibut', 'sashimi/fillet_top_halibut.png');
    this.load.image('sashimi_fillet_side_bream', 'sashimi/fillet_side_bream.png');
    this.load.image('sashimi_fillet_side_amberjack', 'sashimi/fillet_side_amberjack.png');
    this.load.image('sashimi_fillet_side_halibut', 'sashimi/fillet_side_halibut.png');
    // 회 조각 아이콘 — 탑뷰 살코기 한 점 슬라이스 (인벤 아이콘 + 도마 조각 스테이징)
    this.load.image('sashimi_piece_bream', 'sashimi/piece_bream.png');
    this.load.image('sashimi_piece_amberjack', 'sashimi/piece_amberjack.png');
    this.load.image('sashimi_piece_halibut', 'sashimi/piece_halibut.png');
    // 316 — 어종별 회 한 점(작다 — 회 조각 아이콘이 세이브에 남는다). 탑뷰 · 측면은 회썰기 창을 열 때 그 어종 것만(SashimiSpeciesArt)
    preloadSashimiSpeciesPieces(this.load);
    // (252차 — 메인 메뉴 타이틀 로고는 그림 파일 없이 ui/TitleLogo.ts가 굽는다)
    // trimmings/: 손질 부산물 아이콘 (회뜨기 산출 — 머리/중골/내장/껍질/필렛).
    // 머리는 감성돔 기준 원본 → 타 돔류는 런타임 색 변형(참돔 붉게·돌돔 아가미 줄무늬 등, ButcheryPanel.trimHeadKey).
    // 손질 부산물(trimmings) — 어종군(돔류/방어류) 분리 + 공통 3종 (2026-07-30 사용자 매핑):
    //  머리/척추뼈/갈빗대/순수 필렛 = 돔류(bream)·방어류(amberjack) 별도 에셋,
    //  껍질/내장/지아이뼈 = 물고기류 공통. 필렛 중간 산출물 2종(갈빗대 유/무)은 공통 에셋
    //  + 어종명 접두 아이템명("껍질과 갈빗대가 붙어있는 잿방어 필렛").
    this.load.image('trim_head_bream', 'trimmings/head_black_sea_bream.png');
    this.load.image('trim_head_amberjack', 'trimmings/head_amberjack.png');
    this.load.image('trim_spine_bream', 'trimmings/rests_main_spine_bream.png');
    this.load.image('trim_spine_amberjack', 'trimmings/rests_main_spine_amberjack.png');
    this.load.image('trim_rib_bream', 'trimmings/rib_bone_bream.png');
    this.load.image('trim_rib_amberjack', 'trimmings/rib_bone_amberjack.png');
    this.load.image('trim_fillet_bream', 'trimmings/pure_pillet_bream.png');
    this.load.image('trim_fillet_amberjack', 'trimmings/pure_pillet_amberjack.png');
    this.load.image('trim_fillet_ribs', 'trimmings/skinned_pillet_with_ribs.png');
    this.load.image('trim_fillet_skin', 'trimmings/skinned_pillet_without_ribs.png');
    // 지아이뼈 분리 후 나오는 '껍질이 붙어있는 순살 필렛' — 어종군 분리 (사용자 지시 2026-07-31)
    this.load.image('trim_fillet_skinonly_bream', 'trimmings/skinned_pillet_bream.png');
    this.load.image('trim_fillet_skinonly_amberjack', 'trimmings/skinned_pillet_amberjack.png');
    this.load.image('trim_pin', 'trimmings/pin_bone.png');
    this.load.image('trim_guts', 'trimmings/pile_of_fish_guts.png');
    this.load.image('trim_skin', 'trimmings/fish_skin.png');
    // 327차 — 어종별 머리 · 척추뼈 그림(Gemini — `TrimPartArt` 목록 · 없으면 그 어종 도마 그림에서 오려 낸 머리 · 어종군 사진)
    for (const [key, file] of trimPartArtFiles()) this.load.image(key, file);
    // ── 넙치류(광어) 다섯장뜨기 부산물 (2026-08-05 — 사용자 에셋 12종 중 9종 사용) ──
    //  ⚠ 소스 파일명 오탈자 rib_bone_hailbut → 복사 시 rib_bone_halibut로 정정 /
    //    'inventory icon' 공백 파일명 → engawa_halibut_icon으로 정정.
    this.load.image('trim_head_halibut', 'trimmings/head_halibut.png');
    this.load.image('trim_spine_halibut', 'trimmings/main_spine_bone_halibut.png');
    this.load.image('trim_rib_halibut', 'trimmings/rib_bone_halibut.png');   // 예비 (현 트리 미사용)
    //  껍질+엔가와 필렛 = **반쪽 단위 에셋** (2026-08-07 사용자 교체 — 구 _1/_2는 등·배 포 2장이
    //  한 덩어리로 붙은 3면뜨기용 이미지라 다섯장뜨기 결과물과 어긋났다):
    //  upper = 내장이 **없는** 쪽 반 필렛 / under = **내장쪽** 반 필렛 (사용자 확정 명명).
    this.load.image('trim_fillet_engw_halibut_upper', 'trimmings/skinned_upper_pillet_halibut.png');
    this.load.image('trim_fillet_engw_halibut_under', 'trimmings/skinned_under_pillet_halibut.png');
    //  구 키 2종은 **구세이브 아이콘 호환**으로만 유지 (기지급 아이템의 iconTexture 문자열이 세이브에 남음)
    this.load.image('trim_fillet_engw_halibut_1', 'trimmings/skinned_pillet_with_ribs_halibut_1.png');
    this.load.image('trim_fillet_engw_halibut_2', 'trimmings/skinned_pillet_with_ribs_halibut_2.png');
    this.load.image('trim_fillet_skinonly_halibut', 'trimmings/skinned_pillet_without_engawa_halibut.png');
    this.load.image('trim_engawa_skin', 'trimmings/skinned_engawa_halibut.png');   // 껍질 붙은 엔가와
    this.load.image('trim_engawa', 'trimmings/engawa_halibut.png');                // 순수 엔가와 (스트립)
    this.load.image('trim_engawa_icon', 'trimmings/engawa_halibut_icon.png');      // 순수 엔가와 인벤 아이콘
    // 손질 연출 — 사시미칼(야나기바) 픽셀 스프라이트 (포 뜨기 칼 팔로우 연출.
    //  ref5 실사 비례를 따라 자체 제작 — 규약: 가로·칼끝 오른쪽·칼날 아래쪽. 84차)
    this.load.image('butchery_knife', 'butchery/knife_sashimi.png');
    // 267차 — 그림(Gemini) 얼굴 초상 — 있는 것만(FacePortraits.ts 자동 목록 · `tools/gemini_face_art.cjs --install`). 없으면 32×32 절차 초상 그대로
    for (const k of FACE_PORTRAITS) this.load.image(`face_${k}`, `faces/${k}.png`);
    // 271차 — 주인공 얼굴 층(기본 머리 · 라벨 마스크 · 머리 모양 · 수염 — FaceLayers.ts 자동 목록 · `tools/face_layers.cjs --install`). 대화창이 합성한다(`ui/FacePhoto.ts`)
    for (const k of FACE_LAYERS) this.load.image(`facelayer_${k}`, `faces/layers/${k}.png`);
    // 348 · 349차 — 3D로 구운 나무 · 풀 · 길가 소품(세로축 각도 — 나무는 자리마다, 벤치 · 가로등은 바라보는 쪽 — `field/PropArt.prerenderPick`)
    for (const [key, file] of prerenderFiles()) this.load.image(key, file);
    // PIXEL_GRID 6 — 3D로 구운 설계 지도 건물 껍데기 · 1층 부품(문 · 창 · 간판 · 차양 · 셔터)
    for (const [key, file] of townBuildingFiles()) this.load.image(key, file);
    // PIXEL_GRID 3 — 3D로 구운 차 · 배(모습 하나 = 16방향 가로 띠)
    for (const v of vehicleSheetFiles()) this.load.spritesheet(v.key, v.file, { frameWidth: v.fw, frameHeight: v.fh });
    // 241차 — 작물 초상(사진 → 도트 · tools/pixelize_crops.cjs) — 있는 것만(CropPortraits.ts 자동 목록). 없으면 16px 손그림(px:) 그대로
    for (const id of CROP_PORTRAITS) {
      // 244차 — 상세 창 카드(≤ 228×90)를 싣는다. 셀 6px 원본(1,170px · 장당 텍스처 5MB)은 위키 재료라 싣지 않는다
      this.load.image(`cropimg_${id}`, `crops/${id}_card.png`);
      this.load.image(`cropicon_${id}`, `crops/${id}_icon.png`);
    }
    // 246차 — 어종 그림은 표(`data/FishTextures.ts` FISH_IMAGE_FILES) 하나로 싣는다(아래 「어종 그림」)
    // ── 두족류 부산물 (2026-08-05 — food assets/trimmings/{squid,octopus}) ──
    //  squid 폴더: 이름에 어종이 없으면 오징어류 3종 공용 / '무늬오징어, 한치' = 갑오징어 제외 /
    //  '갑오징어' = 갑오징어 전용. 한글 파일명은 복사 시 ASCII 키명으로 정규화했다.
    this.load.image('trim_ceph_mantle_squid', 'trimmings/ceph_mantle_squid.png');           // 무늬오징어·한치 몸통살
    this.load.image('trim_ceph_mantle_cuttlefish', 'trimmings/ceph_mantle_cuttlefish.png'); // 갑오징어 몸통살
    this.load.image('trim_ceph_fin', 'trimmings/ceph_fin_squid.png');                       // 무늬오징어·한치 날개
    this.load.image('trim_ceph_pen', 'trimmings/ceph_pen.png');                             // 무늬오징어 연골
    this.load.image('trim_ceph_cuttlebone', 'trimmings/ceph_cuttlebone.png');               // 갑오징어 갑(뼈)
    this.load.image('trim_ceph_mantle_skin', 'trimmings/ceph_mantle_skin.png');             // 껍질 붙은 몸통 (박피 전)
    this.load.image('trim_ceph_arms', 'trimmings/ceph_arms.png');                           // 다리 (촉완 포함 — 분리 전)
    this.load.image('trim_ceph_arms_only', 'trimmings/ceph_arms_only.png');                 // 촉완 제거된 다리부
    this.load.image('trim_ceph_tentacle', 'trimmings/ceph_tentacle.png');                   // 촉완 2가닥
    this.load.image('trim_ceph_head', 'trimmings/ceph_head.png');                           // 머리 (공용)
    this.load.image('trim_ceph_beak', 'trimmings/ceph_beak.png');                           // 입 (공용)
    this.load.image('trim_ceph_viscera', 'trimmings/ceph_viscera.png');                     // 내장 주변부 (공용)
    this.load.image('trim_ceph_head_mass', 'trimmings/ceph_head_mass.png');                 // 촉완 붙은 다리부+머리부 (분할 전 덩어리)
    this.load.image('trim_octo_whole', 'trimmings/octo_whole.png');                         // 손질된 문어 (098차 — 손질 완료 실사 도트)
    this.load.image('trim_octo_viscera', 'trimmings/octo_viscera.png');                     // 문어 내장
    this.load.image('trim_octo_beak', 'trimmings/octo_beak.png');                           // 문어 입(악판)
    // ── 삶은 문어 계열 (098차 — gen_octo_assets.cjs 생성. 불요리 산출 → 다리 분리 → 숙회) ──
    this.load.image('trim_octo_boiled', 'trimmings/octo_boiled.png');                       // 삶은 문어 (통) — 아이콘·도마
    this.load.image('trim_octo_boiled_head', 'trimmings/octo_boiled_head.png');             // 삶은 문어 머리
    this.load.image('trim_octo_boiled_leg', 'trimmings/octo_boiled_leg.png');               // 삶은 문어 다리 — 아이콘·회뜨기 도마
    this.load.image('sashimi_piece_octopus', 'sashimi/piece_octopus.png');                  // 문어 숙회 한 점 (접시 조각)

    // ── 어종 그림 (246차 — 표 하나: `data/FishTextures.ts` FISH_IMAGE_FILES) ──
    //  카드 `fish/<파일>`(가장 큰 칸 410×166에 맞춘 면적 평균 — 어획 결과 창 · 상세 · 도마 미리보기 · 도감)과
    //  64px 아이콘 `fish/icon/<파일>`(가방 · 쿨러 칸)만 싣는다. 원본은 `food assets/fish/` — `node tools/fish_cards.cjs`가 굽는다.
    //  어종 id → 텍스처 키는 FISH_TEXTURE · resolveFishTexture(돌돔 · 용치놀래기 분기). 원본 53장을 그대로 싣던 때 텍스처 ≈ 181MB.
    for (const [key, file] of Object.entries(FISH_IMAGE_FILES)) {
      this.load.image(key, `fish/${file}`);
      this.load.image(fishIconKey(key), `fish/icon/${file}`);
    }

    this.load.on('complete', () => {
      console.log('[BootScene] 에셋 로드 완료');
    });
  }
}
