/**
 * @file DevConsolePanel.ts
 * @description 개발 전용 크리에이티브 콘솔 오버레이 (F10 토글)
 *
 * 마인크래프트 크리에이티브 모드 컨셉 — localhost dev 서버 전용:
 *  - 무적(갓모드): 신선도 동결 · 채비/미끼 손실 없음 · 줄터짐 없음 (DevMode.god)
 *  - 재화 조작 / 스태미나·피로 회복
 *  - 아이템 지급·제거 (시드+상점 전 카탈로그 검색)
 *  - 어종 어획물 지급 (FISH_DATABASE 전 어종 — 활어·평균 밴드 랜덤)
 *  - 287차 — 갯것(해루질) 지급(실제로 캔 것과 같은 개체 · 채집 1회로 셈 — 이야기 채집 목표가 오른다) · 작물 · 텃밭 물건 지급
 *  - 288차 — 해루질 손놀림 놀이 바로 시작(21종 · 도구 고르기 · 물속 · 이기면 가방에) — 필드에서만
 *  - 도감/위키 전체 해금·초기화 (DiscoveryStore)
 *  - 276차 — 모든 지역 열기(세계 지도 장 순서 잠금 건너뛰기 · 세이브 무관)
 *
 * DevTuningPanel(F8)과 동일한 DOM 오버레이 패턴 —
 * 프로덕션 빌드에서는 initDevConsolePanel()이 즉시 반환하고 vite가 데드코드 제거.
 */

import type Phaser from 'phaser';
import { kstParts, REGIONAL_SPECIALTIES, FISH_DATABASE, SHORE_CREATURE_DATABASE, STORY_QUESTS, FESTIVALS, festivalById, festivalPeriodLabel, festivalPhase, LATE_STORIES, PERMIT_STEPS, completePermitStep } from '@tra/core';
import { devSetFestivalDate, festivalDevOverride } from '../data/FestivalClock.js';   // 298차
import { getLicenseByType, type LicenseType } from '@tra/core';
import { GameState } from '../store/GameState.js';
import { InventoryStore } from '../store/InventoryStore.js';
import { MailboxStore } from '../store/MailboxStore.js';   // 296차
import { DiscoveryStore } from '../store/DiscoveryStore.js';
import { DevMode, DevHooks, setAllRegionsOpen } from './DevMode.js';
import { buildItemWikiCatalog } from '../data/WikiCatalog.js';
import { StoryStore } from '../store/StoryStore.js';
import { devGrantForage } from '../scenes/field/ForageSystem.js';
import { CROP_ITEM_TEMPLATES, EARTHWORM_TEMPLATE } from '../data/CropItems.js';
import { MILL_ITEM_TEMPLATES } from '../data/MillItems.js';
import { CURE_ITEM_TEMPLATES } from '../data/CureItems.js';
import { cropOfProduce, creatureTools, forageGameKindOf, FORAGE_TOOL_LABEL, type ForageTool } from '@tra/core';
import { FORAGE_GAME_LABEL } from '../ui/ForageGamePanel.js';
import type { InvItemTemplate } from '../store/InventoryStore.js';
import { PET_BREED_IDS, PET_BREEDS, createPet, kstDayIndex } from '@tra/core';
import { HomeStore } from '../store/HomeStore.js';
import { PET_ITEMS } from '../data/PetItems.js';   // 365차
import { FarmStore } from '../store/FarmStore.js';   // 368차
import { TownNewsStore } from '../store/TownNewsStore.js';   // 413차
import { catchMark, TUNING } from '@tra/core';
import { SCENT_JOBS } from '@tra/core';

let mounted = false;
let root: HTMLDivElement | null = null;

/** 엔트리(game.ts)에서 1회 호출 — F10 토글 리스너 등록 (DEV 전용) */
export function initDevConsolePanel(): void {
  if (!import.meta.env.DEV) return;      // 프로덕션 차단
  if (mounted) return;
  mounted = true;

  window.addEventListener('keydown', (e) => {
    if (e.code === 'F10') { e.preventDefault(); toggle(); }
  });
}

function toggle(): void {
  if (root) { root.remove(); root = null; return; }
  root = buildPanel();
  document.body.appendChild(root);
}

// ── UI 헬퍼 ─────────────────────────────────────

function styleBtn(b: HTMLButtonElement, primary = false): void {
  Object.assign(b.style, {
    padding: '3px 8px', cursor: 'pointer', fontSize: '11px',
    background: primary ? '#1c5a3d' : '#1c3d5a', color: '#e8f4fd',
    border: '1px solid #2a5a8a', borderRadius: '4px', marginRight: '4px',
  });
}

function section(box: HTMLElement, label: string): HTMLDivElement {
  const h = document.createElement('div');
  h.textContent = label;
  Object.assign(h.style, { margin: '12px 0 6px', color: '#7fe0b0', fontWeight: '700' });
  box.appendChild(h);
  const body = document.createElement('div');
  box.appendChild(body);
  return body;
}

function flash(el: HTMLElement, msg: string): void {
  const prev = el.textContent;
  el.textContent = msg;
  setTimeout(() => { el.textContent = prev; }, 900);
}

// ── 패널 본체 ────────────────────────────────────

function buildPanel(): HTMLDivElement {
  const box = document.createElement('div');
  Object.assign(box.style, {
    position: 'fixed', top: '12px', left: '12px', width: '330px',
    maxHeight: '90vh', overflowY: 'auto', zIndex: '99999',
    background: 'rgba(10,20,30,0.96)', border: '1px solid #3d8a5a',
    borderRadius: '8px', padding: '10px', font: '12px "Noto Sans KR",sans-serif',
    color: '#e8f4fd', boxShadow: '0 4px 18px rgba(0,0,0,0.5)',
  });

  const title = document.createElement('div');
  title.textContent = 'Dev Console (F10) — 크리에이티브';
  Object.assign(title.style, { fontWeight: '700', marginBottom: '4px', color: '#7fe0b0' });
  box.appendChild(title);

  const note = document.createElement('div');
  note.textContent = 'localhost dev 전용 — 프로덕션 빌드에는 존재하지 않음';
  Object.assign(note.style, { fontSize: '10px', color: '#5a8fab', marginBottom: '6px' });
  box.appendChild(note);

  buildGodSection(box);
  buildRegionSection(box);
  buildScriptPilotSection(box);
  buildPlayerSection(box);
  buildItemSection(box);
  buildMailSection(box);   // 296차
  buildTownNewsSection(box);   // 413차
  buildPetSection(box);   // 364차
  buildFishSection(box);
  buildForageSection(box);
  buildForageGameSection(box);
  buildFarmSection(box);
  buildDiscoverySection(box);
  buildLicenseSection(box);
  buildStoryActionSection(box);

  return box;
}

/** ⑥ 면허 즉시 발급 (121차 — 해루질·통발 검증용) */
function buildLicenseSection(box: HTMLElement): void {
  const body = section(box, '⑥ 면허 (해루질·통발)');
  const types: LicenseType[] = ['shore_hunting_basic', 'shore_hunting_advanced', 'trap_basic', 'trap_advanced', 'commercial_trap'];
  for (const t of types) {
    const b = document.createElement('button');
    const refresh = (): void => { b.textContent = `${getLicenseByType(t)?.nameKo ?? t}${GameState.hasLicense(t) ? ' (보유)' : ''}`; };
    refresh();
    Object.assign(b.style, { display: 'block', width: '100%', marginBottom: '3px', textAlign: 'left' });
    b.onclick = () => { GameState.acquireLicense(t); GameState.markDirty(); refresh(); flash(b, '발급'); };
    body.appendChild(b);
  }
}

/** ① 무적(갓모드) 토글 */
function buildGodSection(box: HTMLElement): void {
  const body = section(box, '① 무적 (갓모드)');
  const label = document.createElement('label');
  Object.assign(label.style, { display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' });
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.checked = DevMode.god;
  cb.onchange = () => { DevMode.god = cb.checked; };
  const txt = document.createElement('span');
  txt.textContent = '신선도 동결 · 채비/미끼 손실 없음 · 줄터짐 없음';
  label.appendChild(cb);
  label.appendChild(txt);
  body.appendChild(label);
}

/**
 * ①-2 모든 지역 열기 (276차) — 세계 지도의 장 순서 잠금을 건너뛴다.
 * 이야기 진행 · 세이브는 그대로다(브라우저 저장소에만 기억). 지도가 없는 지역은 계속 잠긴다.
 * 세계 지도가 열려 있으면 그 자리에서 다시 그린다.
 */
function buildRegionSection(box: HTMLElement): void {
  const body = section(box, '①-2 모든 지역 열기');
  const label = document.createElement('label');
  Object.assign(label.style, { display: 'flex', alignItems: 'center', gap: '6px', cursor: 'pointer' });
  const cb = document.createElement('input');
  cb.type = 'checkbox';
  cb.id = 'dev-all-regions';
  cb.checked = DevMode.allRegions;
  cb.onchange = () => {
    setAllRegionsOpen(cb.checked);
    const game = (globalThis as { __PIXEL_ANGLER_GAME?: Phaser.Game }).__PIXEL_ANGLER_GAME;
    if (game?.scene.isActive('WorldMapScene')) game.scene.getScene('WorldMapScene').scene.restart();
  };
  const txt = document.createElement('span');
  txt.textContent = '세계 지도 장 잠금 건너뛰기 (이야기 · 세이브는 그대로)';
  label.appendChild(cb);
  label.appendChild(txt);
  body.appendChild(label);
}

/**
 * ①-3 대본 시범 (286차) — N01-5 「해녀의 딸」을 받는 자리부터 다시 보고, 서귀포항(바람 · 해솔 · 부순덕이 선 곳)으로 바로 간다.
 * 그 편의 진행 · 대화 길 · 건네받기만 지운다(다른 세이브는 그대로). 장 · 레벨 · 앞 편 조건은 건너뛴다.
 */
function buildScriptPilotSection(box: HTMLElement): void {
  const body = section(box, '①-3 대본 시범 — 해녀의 딸');
  const go = document.createElement('button');
  go.textContent = '받는 자리부터 다시 · 서귀포로';
  styleBtn(go, true);
  go.onclick = () => {
    StoryStore.devOfferQuest('N01-5');
    const game = (globalThis as { __PIXEL_ANGLER_GAME?: Phaser.Game }).__PIXEL_ANGLER_GAME;
    const field = game?.scene.getScene('RegionFieldScene');
    if (game && field) {
      for (const k of ['WorldMapScene', 'HomeInteriorScene']) if (game.scene.isActive(k)) game.scene.stop(k);
      field.scene.start('RegionFieldScene', { region: 'jeju', mapId: 'jeju_seogwipo_1' });
    }
    flash(go, '바람에게 말을 걸면 시작');
  };
  body.appendChild(go);
}

/** ② 재화·상태 */
function buildPlayerSection(box: HTMLElement): void {
  const body = section(box, '② 재화 · 상태');

  const coinRow = document.createElement('div');
  Object.assign(coinRow.style, { marginBottom: '4px' });
  const coinLabel = document.createElement('span');
  const refreshCoin = (): void => {
    coinLabel.textContent = `보유 ${GameState.player.inventory.coins.toLocaleString()}원  `;
  };
  refreshCoin();
  coinRow.appendChild(coinLabel);
  for (const [label, delta] of [['+10만', 100_000], ['+100만', 1_000_000], ['0으로', 0]] as const) {
    const b = document.createElement('button');
    b.textContent = label;
    styleBtn(b);
    b.onclick = () => {
      if (delta === 0) GameState.player.inventory.coins = 0;
      else GameState.player.inventory.coins += delta;
      GameState.markDirty();
      refreshCoin();
    };
    coinRow.appendChild(b);
  }
  body.appendChild(coinRow);

  const statRow = document.createElement('div');
  const heal = document.createElement('button');
  heal.textContent = '스태미나·피로 회복';
  styleBtn(heal, true);
  heal.onclick = () => {
    GameState.player.stamina = 100;
    GameState.player.fatigue = 0;
    GameState.markDirty();
    flash(heal, '회복됨');
  };
  statRow.appendChild(heal);
  body.appendChild(statRow);
}

/** ③ 아이템 지급/제거 — 카탈로그 검색 목록 */
function buildItemSection(box: HTMLElement): void {
  const body = section(box, '③ 아이템 지급 · 제거');

  const search = document.createElement('input');
  search.placeholder = '이름/소분류 검색…';
  Object.assign(search.style, {
    width: '100%', boxSizing: 'border-box', marginBottom: '5px', padding: '4px 6px',
    background: '#0e1c2d', color: '#e8f4fd', border: '1px solid #2a5a8a', borderRadius: '4px',
    font: '11px "Noto Sans KR",sans-serif',
  });
  body.appendChild(search);

  const list = document.createElement('div');
  Object.assign(list.style, {
    maxHeight: '190px', overflowY: 'auto', border: '1px solid #1f3d5a',
    borderRadius: '4px', padding: '3px',
  });
  body.appendChild(list);

  const renderList = (): void => {
    list.textContent = '';
    const q = search.value.trim().toLowerCase();
    const entries = buildItemWikiCatalog()
      .filter((e) => !q || e.name.toLowerCase().includes(q) || e.subCategory.toLowerCase().includes(q))
      .slice(0, 60);   // 상위 60개만 (검색으로 좁혀 쓰는 UI)
    for (const e of entries) {
      const row = document.createElement('div');
      Object.assign(row.style, {
        display: 'flex', alignItems: 'center', gap: '4px', padding: '2px 2px',
        borderBottom: '1px solid #16283a',
      });
      const held = InventoryStore.find(e.id)?.qty ?? 0;
      const name = document.createElement('span');
      name.textContent = `${e.icon} ${e.name}`;
      Object.assign(name.style, { flex: '1', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' });
      name.title = `${e.subCategory} · ${e.basePrice.toLocaleString()}원`;
      const qty = document.createElement('span');
      qty.textContent = held > 0 ? `×${held}` : '';
      Object.assign(qty.style, { color: '#7fe0b0', minWidth: '28px', textAlign: 'right', fontSize: '10px' });
      row.appendChild(name);
      row.appendChild(qty);
      // '+최대' = 크리에이티브 모드식 즉시 만재 (99개 — 스택 상한과 무관하게 addItem이 소켓을 늘린다)
      for (const [label, n] of [['+1', 1], ['+10', 10], ['+최대', 99], ['−1', -1]] as const) {
        const b = document.createElement('button');
        b.textContent = label;
        styleBtn(b);
        b.style.marginRight = '0';
        b.style.padding = '1px 5px';
        b.onclick = () => {
          if (n > 0) InventoryStore.addItem(e.tpl, n);
          else InventoryStore.removeQty(e.id, 1);
          GameState.markDirty();
          renderList();
        };
        row.appendChild(b);
      }
      list.appendChild(row);
    }
    if (entries.length === 0) {
      const empty = document.createElement('div');
      empty.textContent = '검색 결과 없음';
      Object.assign(empty.style, { color: '#5a8fab', padding: '4px' });
      list.appendChild(empty);
    }
  };
  search.oninput = renderList;
  renderList();
}

/** ④ 어종 어획물 지급 */
/** ③-3 반려동물 — 364차. 품종 · 개월을 골라 들이기(같은 종 칸이 차 있으면 앞 아이는 이웃에게 맡김) · 배고프게 · 나이 바꾸기 */
function buildPetSection(box: HTMLElement): void {
  const body = section(box, '③-3 반려동물 (364 · 365)');
  const row = document.createElement('div');
  Object.assign(row.style, { display: 'flex', gap: '4px', flexWrap: 'wrap', alignItems: 'center' });
  const sel = document.createElement('select');
  for (const id of PET_BREED_IDS) { const o = document.createElement('option'); o.value = id; o.textContent = `${PET_BREEDS[id].nameKo}${PET_BREEDS[id].late ? ' (늦게)' : ''}`; sel.appendChild(o); }
  const age = document.createElement('select');
  for (const [m, l] of [[2, '2개월'], [6, '6개월'], [24, '2살'], [130, '10살+']] as const) { const o = document.createElement('option'); o.value = String(m); o.textContent = l; age.appendChild(o); }
  age.value = '24';
  row.append(sel, age);
  const give = document.createElement('button'); give.textContent = '들이기'; styleBtn(give);
  give.onclick = () => {
    const b = PET_BREEDS[sel.value as keyof typeof PET_BREEDS];
    const pet = createPet({ breedId: b.id, name: b.nameKo.replace(/ 고양이$/, ''), ageMonths: Number(age.value), route: 'story', nowMs: Date.now(), affection: 40, vaccinated: true });
    HomeStore.adoptPet(pet);
    GameState.markDirty();
    info.textContent = `${b.nameKo} 들임 — 집에 다시 들어가면 보인다`;
  };
  const hungry = document.createElement('button'); hungry.textContent = '배고프게'; styleBtn(hungry);
  hungry.onclick = () => { for (const p of HomeStore.homePets()) p.stats.full = 5; info.textContent = '배부름 5'; };
  const older = document.createElement('button'); older.textContent = '+10개월'; styleBtn(older);
  older.onclick = () => { for (const p of HomeStore.homePets()) p.adoptedDay -= 10; info.textContent = '10개월 더 먹음(그림은 다시 들어가면)'; };
  const clear = document.createElement('button'); clear.textContent = '모두 보내기'; styleBtn(clear);
  clear.onclick = () => { HomeStore.pets = { cat: null, dog: null, boarded: [] }; info.textContent = '반려동물 비움'; };
  row.append(give, hungry, older, clear);
  body.appendChild(row);
  // 365차 — 돌봄 시험: 용품 · 먹이 한 벌 · 반려용품 가구 9 · 길고양이(나타나기 · 이틀 밥 준 셈)
  const row2 = document.createElement('div');
  Object.assign(row2.style, { display: 'flex', gap: '4px', flexWrap: 'wrap', alignItems: 'center', marginTop: '3px' });
  const kit = document.createElement('button'); kit.textContent = '용품 · 먹이'; styleBtn(kit);
  kit.onclick = () => {
    for (const id of ['pet_kibble_cat_2kg', 'pet_kibble_dog_2kg', 'pet_pouch_cat', 'pet_can_dog', 'pet_litter', 'pet_pads', 'pet_shampoo', 'pet_brush', 'pet_clipper', 'pet_wand', 'pet_ball']) {
      const t = PET_ITEMS[id]; if (t) InventoryStore.addItem({ ...t } as InvItemTemplate, id.startsWith('pet_pouch') || id.startsWith('pet_can') ? 3 : 1);
    }
    for (const id of ['pet_treat_cat', 'pet_treat_dog']) { const t = PET_ITEMS[id]; if (t) InventoryStore.addItem({ ...t } as InvItemTemplate, 10); }
    info.textContent = '반려용품 · 먹이 지급';
  };
  const furn = document.createElement('button'); furn.textContent = '용품 가구 9'; styleBtn(furn);
  furn.onclick = () => {
    for (const k of ['pet_bowl', 'water_bowl', 'litter_box', 'pad_tray', 'cat_tower', 'scratcher', 'pet_cushion', 'dog_house', 'toy_basket'] as const) HomeStore.addStored(k);
    info.textContent = '넣어 둔 가구에 9종';
  };
  const stray = document.createElement('button'); stray.textContent = '길고양이 나타남'; styleBtn(stray);
  stray.onclick = () => { GameState.setFlag('pet.trip.out'); HomeStore.care.stray.appeared = true; HomeStore.care.stray.adopted = false; info.textContent = '홈타운에 다시 들어가면 우편함 옆'; };
  const stray2 = document.createElement('button'); stray2.textContent = '길고양이 이틀 밥 줌'; styleBtn(stray2);
  stray2.onclick = () => { const d = kstDayIndex(Date.now()); HomeStore.care.stray.fedDays = [d - 2, d - 1]; info.textContent = '오늘 주면 사흘째(들어옴)'; };
  row2.append(kit, furn, stray, stray2);
  body.appendChild(row2);
  // 366차 — 병원 시험: 이동장 둘 · 배탈/피부병 · 강아지 구조(속초 방파제 · 공고 끝)
  const row3 = document.createElement('div');
  Object.assign(row3.style, { display: 'flex', gap: '4px', flexWrap: 'wrap', alignItems: 'center', marginTop: '3px' });
  const carrier = document.createElement('button'); carrier.textContent = '이동장 · 켄넬'; styleBtn(carrier);
  carrier.onclick = () => {
    for (const id of ['pet_carrier', 'pet_kennel']) { const t = PET_ITEMS[id]; if (t) InventoryStore.addItem({ ...t } as InvItemTemplate, 1); }
    info.textContent = '이동장 · 켄넬 지급';
  };
  const sick = document.createElement('button'); sick.textContent = '배탈 · 피부병'; styleBtn(sick);
  sick.onclick = () => {
    const now = Date.now();
    const [a, b] = HomeStore.homePets();
    if (a) a.sick = { kind: 'tummy', sinceMs: now };
    if (b) b.sick = { kind: 'skin', sinceMs: now };
    info.textContent = a ? '첫째 배탈 · 둘째 피부병' : '반려동물이 없다';
  };
  const pup = document.createElement('button'); pup.textContent = '방파제 강아지'; styleBtn(pup);
  pup.onclick = () => {
    const cat = HomeStore.pets.cat;
    if (cat) cat.adoptedDay = Math.min(cat.adoptedDay, kstDayIndex(Date.now()) - 2);
    HomeStore.care.rescue = { stage: 'none', noticeDay: 0 };
    info.textContent = cat ? '속초에 다시 들어가면 방파제에' : '고양이가 먼저 있어야 한다';
  };
  const pupEnd = document.createElement('button'); pupEnd.textContent = '공고 끝'; styleBtn(pupEnd);
  pupEnd.onclick = () => {
    HomeStore.care.rescue = { stage: 'noticed', noticeDay: kstDayIndex(Date.now()) - 10 };
    info.textContent = '속초 동물병원 접수대에서 데려가기';
  };
  row3.append(carrier, sick, pup, pupEnd);
  body.appendChild(row3);
  // 367차 — 늦은 품종: 사연 전부 들어옴 · 핏불 허가 다섯 단계 끝
  const row4 = document.createElement('div');
  Object.assign(row4.style, { display: 'flex', gap: '4px', flexWrap: 'wrap', alignItems: 'center', marginTop: '3px' });
  const lateAll = document.createElement('button'); lateAll.textContent = '사연 전부 들어옴'; styleBtn(lateAll);
  lateAll.onclick = () => {
    const d = kstDayIndex(Date.now());
    const L = HomeStore.late;
    for (const st of LATE_STORIES) if (!L.arrived.some((a) => a.id === st.id)) L.arrived.push({ id: st.id, day: d });
    L.lastDay = d;
    info.textContent = `사연 ${L.arrived.length}편 · 인물에게 「무슨 일 있으세요?」 · 병원 게시판`;
  };
  const permitAll = document.createElement('button'); permitAll.textContent = '맹견 허가 끝'; styleBtn(permitAll);
  permitAll.onclick = () => {
    const dog = HomeStore.ownedPets().find((p) => p.breedId === 'dog_pitbull');
    if (!dog) { info.textContent = '핏불이 없다'; return; }
    for (const s of PERMIT_STEPS) completePermitStep(dog, s.id);
    HomeStore.syncOwnerMults();
    info.textContent = '허가 — 진료비 반 · 훈련 두 배';
  };
  // 368차 — 산책: 목줄 · 입마개 · 배변봉투 · 공 지급 · 냄새 일감 바로 받기 · 텃밭 짐승 밤(지난 사흘 다시 굴림)
  const walkKit = document.createElement('button'); walkKit.textContent = '산책 용품'; styleBtn(walkKit);
  walkKit.onclick = () => {
    const harness = Object.keys(PET_ITEMS).filter((k) => k.startsWith('pet_harness_'));   // 368(2) 하네스 셋 × 몸집 셋
    for (const id of ['pet_leash', 'pet_muzzle', 'pet_poop_bags', 'pet_ball', ...harness]) {
      const d = PET_ITEMS[id];
      if (d && !InventoryStore.find(id)) InventoryStore.addItem({ ...d } as InvItemTemplate, 1);
    }
    info.textContent = '목줄 · 입마개 · 배변봉투 · 공 · 하네스 9 — 집에서 강아지 [F] 「산책 가자」';
  };
  const jobNow = document.createElement('button'); jobNow.textContent = '냄새 일감 받기'; styleBtn(jobNow);
  jobNow.onclick = () => {
    const ws = HomeStore.walkSave;
    const next = SCENT_JOBS.find((j) => ws.jobs[j.id]?.stage !== 'done');
    if (!next) { info.textContent = '냄새 일감을 다 했다'; return; }
    ws.jobs[next.id] = { stage: 'active', day: kstDayIndex(Date.now()) };
    info.textContent = `${next.itemKo} — 속초에서 산책`;
  };
  const raidNow = document.createElement('button'); raidNow.textContent = '텃밭 사흘 밤'; styleBtn(raidNow);
  raidNow.onclick = () => {
    const back = kstDayIndex(Date.now()) - 4;
    for (const id of FarmStore.plotIds()) { const p = FarmStore.plot(id); if (p.site === 'plot') p.raidDay = back; }
    FarmStore.advanceAll(Date.now());
    info.textContent = FarmStore.takeNotices(6).join(' / ') || '지난 사흘 밤 — 아무 일 없었다';
  };
  row4.append(lateAll, permitAll, walkKit, jobNow, raidNow);
  body.appendChild(row4);
  const info = document.createElement('div');
  Object.assign(info.style, { color: '#7fe0b0', fontSize: '10px', marginTop: '3px' });
  info.textContent = `오늘 KST 날 ${kstDayIndex(Date.now())}`;
  body.appendChild(info);
}

/** ③-2 우편함 — 296차. 시험 편지(물건 둘 붙임)를 넣어 깃발 · 알림 · 받기를 바로 본다(홈타운 집 앞 우편함) */
/** 413차 — 주민 소식: 만들기 · 잠 넘기기 · 지나가는 말 바로 */
function buildTownNewsSection(box: HTMLElement): void {
  const body = section(box, '③-4 주민 소식 (413)');
  const btn = (label: string, run: () => string): void => {
    const b = document.createElement('button'); b.textContent = label; styleBtn(b);
    b.onclick = () => { const msg = run(); GameState.markDirty(); flash(b, msg); };
    body.appendChild(b);
  };
  const region = GameState.currentRegionId;
  btn('큰 고기 (광어 75cm)', () => { TownNewsStore.add(catchMark('flatfish', 75, region, 60, 5), 'breakwater'); return '올림'; });
  btn('처음 (고등어 36cm)', () => { TownNewsStore.add(catchMark('chub_mackerel', 36, region, undefined, 0), 'shore'); return '올림'; });
  btn('내 기록 (감성돔 45cm)', () => { TownNewsStore.add(catchMark('black_seabream', 45, region, 41, 5), 'breakwater'); return '올림'; });
  btn('놓아준 큰 고기 (농어 85cm)', () => { TownNewsStore.add(catchMark('sea_bass', 85, region, 60, 5), 'breakwater', true); return '올림'; });
  btn('공동작업 잘함', () => { TownNewsStore.addHandwork(region); return '올림'; });
  btn('꽝 친 날', () => { for (let i = 0; i < TUNING.townNews.blankCasts; i++) TownNewsStore.cast(region); return '올림'; });
  btn('맡은 부탁 채우기', () => (TownNewsStore.devFillAsk(region) ? '채움' : '맡은 부탁이 없다'));
  btn('부탁 쉬는 날 지우기', () => { TownNewsStore.devSkipRest(); return '지움'; });
  btn('열 잠 비우기', () => { for (let i = 0; i < TUNING.townNews.longAwaySleeps; i++) StoryStore.advanceDay(); TownNewsStore.enter(region); return '돌아왔다'; });
  btn('한 잠 넘기기', () => { const d = StoryStore.advanceDay(); TownNewsStore.enter(region); return `이야기 ${d}일`; });
  btn('지나가는 말 바로', () => { DevHooks.townTalkNow?.(); return DevHooks.townTalkNow ? '곧 나온다' : '필드에서만'; });
}

function buildMailSection(box: HTMLElement): void {
  const body = section(box, '③-2 우편함 시험 편지');
  const b = document.createElement('button');
  b.textContent = '시험 편지 넣기 (물건 2)';
  styleBtn(b, true);
  b.onclick = () => {
    const picks = buildItemWikiCatalog().filter((e) => e.tpl.category === 'etc').slice(0, 2);
    MailboxStore.send({
      kind: 'overflow', from: '시험', title: '시험 편지',
      body: '우편함 시험용 편지다. 붙어 온 물건을 받아 보고, 다 받으면 지운다.',
      items: picks.map((e) => ({ tpl: { ...e.tpl }, qty: 1 })),
    });
    GameState.markDirty();
    flash(b, `편지 ${MailboxStore.all.length}통`);
  };
  body.appendChild(b);
  const b3 = document.createElement('button');
  b3.textContent = '선물 하루 제한 풀기 (297)';
  styleBtn(b3);
  b3.onclick = () => { StoryStore.devResetGiftDay(); GameState.markDirty(); flash(b3, `풀림 · 아주 좋아함 ${StoryStore.giftLovedCount()}명`); };
  body.appendChild(b3);
  // 298차 — 축제 시계(세이브 안 됨): 절정 첫날 · 축제 달 하루로 옮긴다
  const festRow = document.createElement('div');
  Object.assign(festRow.style, { marginTop: '6px', display: 'flex', gap: '6px', alignItems: 'center' });
  const festLabel = document.createElement('span'); festLabel.textContent = '축제 시계 (298)'; festLabel.style.fontSize = '11px';
  const festSel = document.createElement('select');
  Object.assign(festSel.style, { background: '#0e1c2d', color: '#e8f4fd', border: '1px solid #2a5a8a', fontSize: '10px', maxWidth: '220px' });
  const addOpt = (v: string, label: string): void => { const o = document.createElement('option'); o.value = v; o.textContent = label; festSel.appendChild(o); };
  addOpt('', '축제 시계: 실시간');
  for (const f of FESTIVALS) { addOpt(`${f.id}:peak`, `${f.nameKo} 절정(${festivalPeriodLabel(f)})`); addOpt(`${f.id}:month`, `${f.nameKo} 축제 달`); }
  const cur = festivalDevOverride();
  festSel.onchange = () => {
    const [id, ph] = festSel.value.split(':');
    const f = id ? festivalById(id) : undefined;
    if (!f) { devSetFestivalDate(null); festLabel.textContent = '축제 시계 (298)'; return; }
    const y = Number(kstParts().y);
    const pad = (n: number): string => String(n).padStart(2, '0');
    let ymd = `${y}-${pad(f.peak.from[0])}-${pad(f.peak.from[1])}`;
    if (ph === 'month') {
      for (let d = 1; d <= 28; d++) {
        const probe = new Date(Date.UTC(y, f.month - 1, d, 3));
        if (festivalPhase(f, probe) === 'month') { ymd = `${y}-${pad(f.month)}-${pad(d)}`; break; }
      }
    }
    devSetFestivalDate(ymd);
    festLabel.textContent = `축제 시계 ${ymd}`;
  };
  if (cur) festLabel.textContent = `축제 시계 ${cur}`;
  festRow.appendChild(festLabel); festRow.appendChild(festSel);
  body.appendChild(festRow);
  const b2 = document.createElement('button');
  b2.textContent = '우편함 비우기';
  styleBtn(b2);
  b2.onclick = () => { MailboxStore.resetAll(); GameState.markDirty(); flash(b2, '비움'); };
  body.appendChild(b2);
}

function buildFishSection(box: HTMLElement): void {
  const body = section(box, '④ 어종 어획물 지급 (활어·랜덤 사이즈)');

  const search = document.createElement('input');
  search.placeholder = '어종명 검색…';
  Object.assign(search.style, {
    width: '100%', boxSizing: 'border-box', marginBottom: '5px', padding: '4px 6px',
    background: '#0e1c2d', color: '#e8f4fd', border: '1px solid #2a5a8a', borderRadius: '4px',
    font: '11px "Noto Sans KR",sans-serif',
  });
  body.appendChild(search);

  const list = document.createElement('div');
  Object.assign(list.style, {
    maxHeight: '150px', overflowY: 'auto', border: '1px solid #1f3d5a',
    borderRadius: '4px', padding: '3px',
  });
  body.appendChild(list);

  const renderList = (): void => {
    list.textContent = '';
    const q = search.value.trim();
    const fishes = FISH_DATABASE
      .filter((f) => !q || f.nameKo.includes(q))
      .slice(0, 40);
    for (const f of fishes) {
      const row = document.createElement('div');
      Object.assign(row.style, {
        display: 'flex', alignItems: 'center', gap: '4px', padding: '2px 2px',
        borderBottom: '1px solid #16283a',
      });
      const name = document.createElement('span');
      name.textContent = `${f.nameKo}`;
      Object.assign(name.style, { flex: '1', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' });
      name.title = `${f.avgSizeRangeCm[0]}~${f.avgSizeRangeCm[1]}cm`;
      row.appendChild(name);
      const b = document.createElement('button');
      b.textContent = '지급';
      styleBtn(b, true);
      b.style.marginRight = '0';
      b.style.padding = '1px 6px';
      b.onclick = () => {
        const ok = InventoryStore.devGrantFish(f.id);
        GameState.markDirty();
        flash(b, ok ? '완료' : '실패');
      };
      row.appendChild(b);
      list.appendChild(row);
    }
  };
  search.oninput = renderList;
  renderList();
}

/** 검색 입력 한 칸(아이템 · 어종 칸과 같은 모양) */
function searchInput(body: HTMLElement, placeholder: string): HTMLInputElement {
  const search = document.createElement('input');
  search.placeholder = placeholder;
  Object.assign(search.style, {
    width: '100%', boxSizing: 'border-box', marginBottom: '5px', padding: '4px 6px',
    background: '#0e1c2d', color: '#e8f4fd', border: '1px solid #2a5a8a', borderRadius: '4px',
    font: '11px "Noto Sans KR",sans-serif',
  });
  body.appendChild(search);
  return search;
}

function listBox(body: HTMLElement, maxH: number): HTMLDivElement {
  const list = document.createElement('div');
  Object.assign(list.style, { maxHeight: `${maxH}px`, overflowY: 'auto', border: '1px solid #1f3d5a', borderRadius: '4px', padding: '3px' });
  body.appendChild(list);
  return list;
}

function listRow(list: HTMLElement, label: string, title: string): HTMLDivElement {
  const row = document.createElement('div');
  Object.assign(row.style, { display: 'flex', alignItems: 'center', gap: '4px', padding: '2px 2px', borderBottom: '1px solid #16283a' });
  const name = document.createElement('span');
  name.textContent = label;
  name.title = title;
  Object.assign(name.style, { flex: '1', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' });
  row.appendChild(name);
  list.appendChild(row);
  return row;
}

function smallBtn(row: HTMLElement, label: string, onClick: (b: HTMLButtonElement) => void, primary = false): void {
  const b = document.createElement('button');
  b.textContent = label;
  styleBtn(b, primary);
  b.style.marginRight = '0';
  b.style.padding = '1px 5px';
  b.onclick = () => onClick(b);
  row.appendChild(b);
}

/**
 * ④-2 갯것(해루질) 지급 — 287차. 실제로 캔 것과 같은 개체(크기 · 무게)가 가방에 들어온다(미끼 갯것은 미끼로).
 * 「채집으로 셈」이 켜져 있으면 채집 1회로 쳐서 이야기 채집 목표(「제주 물가에서 갯것 셋」 등)가 오른다 — 지역 조건은 지금 있는 지역.
 */
function buildForageSection(box: HTMLElement): void {
  const body = section(box, '④-2 갯것(해루질) 지급 (개체 · 랜덤 크기)');
  const opt = document.createElement('label');
  Object.assign(opt.style, { display: 'block', fontSize: '10px', color: '#8faabf', marginBottom: '4px' });
  const chk = document.createElement('input');
  chk.type = 'checkbox';
  chk.checked = true;
  opt.appendChild(chk);
  opt.appendChild(document.createTextNode(' 채집으로 셈(레벨 · 이야기 채집 목표 — 지금 지역)'));
  body.appendChild(opt);
  const where = document.createElement('div');
  Object.assign(where.style, { fontSize: '10px', color: '#5a8fab', marginBottom: '4px' });
  body.appendChild(where);
  const search = searchInput(body, '갯것 이름 검색…');
  const list = listBox(body, 150);
  const renderList = (): void => {
    where.textContent = `지금 지역: ${GameState.currentRegionId}`;
    list.textContent = '';
    const q = search.value.trim();
    const items = SHORE_CREATURE_DATABASE.filter((c) => !q || c.nameKo.includes(q) || c.category.includes(q));
    for (const c of items) {
      const row = listRow(list, `${c.nameKo}${c.baitItemId ? ' (미끼)' : ''}`, `${c.category} · ${c.id}`);
      for (const n of [1, 3]) {
        smallBtn(row, n === 1 ? '지급' : '×3', (b) => {
          let got = 0;
          for (let i = 0; i < n; i++) if (devGrantForage(c, chk.checked)) got++;
          GameState.markDirty();
          flash(b, got === n ? '완료' : got > 0 ? `${got}` : '가득');
        }, n === 1);
      }
    }
  };
  search.oninput = renderList;
  renderList();
}

/**
 * ④-2b 해루질 놀이 바로 시작 — 288차. 사용자 「해루질 미니게임 버그/에러 없는 지, 실검증을 dev 모드에서 곧바로 해볼 수 있도록 …
 * 갯강구 미니게임 시작하기, 거북손 시작하기 등」. 스팟 · 물때 · 면허 · 도구 보유 없이 그 갯것의 손놀림 놀이 창을 바로 연다(필드에서만).
 * 시작하면 이 콘솔은 접힌다(놀이 창을 가리지 않게) — 다시 F10.
 */
function buildForageGameSection(box: HTMLElement): void {
  const body = section(box, '④-2b 해루질 놀이 바로 시작 (필드에서)');
  const opts = document.createElement('div');
  Object.assign(opts.style, { display: 'flex', gap: '10px', fontSize: '10px', color: '#8faabf', marginBottom: '4px' });
  const mkChk = (label: string, on: boolean): HTMLInputElement => {
    const l = document.createElement('label');
    const c = document.createElement('input');
    c.type = 'checkbox'; c.checked = on;
    l.appendChild(c); l.appendChild(document.createTextNode(` ${label}`));
    opts.appendChild(l);
    return c;
  };
  const under = mkChk('물속(얕은 물)', false);
  const keep = mkChk('이기면 가방에', true);
  body.appendChild(opts);
  const status = document.createElement('div');
  Object.assign(status.style, { fontSize: '10px', color: '#ffb45a', minHeight: '12px', marginBottom: '3px' });
  body.appendChild(status);
  const search = searchInput(body, '갯것 · 놀이 이름 검색…(예: 갯강구 · 떼기)');
  const list = listBox(body, 170);
  const renderList = (): void => {
    list.textContent = '';
    const q = search.value.trim();
    for (const c of SHORE_CREATURE_DATABASE) {
      const kind = FORAGE_GAME_LABEL[forageGameKindOf(c)];
      if (q && !c.nameKo.includes(q) && !kind.includes(q)) continue;
      const row = listRow(list, `${c.nameKo} · ${kind}`, `${c.id}`);
      const sel = document.createElement('select');
      Object.assign(sel.style, { background: '#0e1c2d', color: '#e8f4fd', border: '1px solid #2a5a8a', fontSize: '10px', maxWidth: '64px' });
      for (const tl of creatureTools(c)) {
        const o = document.createElement('option');
        o.value = tl; o.textContent = FORAGE_TOOL_LABEL[tl];
        sel.appendChild(o);
      }
      row.appendChild(sel);
      smallBtn(row, '시작', (b) => {
        const run = DevHooks.playForageGame;
        if (!run) { status.textContent = '필드에 있을 때만 열 수 있습니다'; flash(b, '필드 아님'); return; }
        const err = run(c.id, sel.value as ForageTool, under.checked, keep.checked);
        if (err) { status.textContent = err; flash(b, '실패'); return; }
        status.textContent = '';
        toggle();   // 콘솔을 접는다 — 놀이 창이 보이게
      }, true);
    }
  };
  search.oninput = renderList;
  renderList();
}

/**
 * ④-3 작물 · 텃밭 물건 지급 — 287차. 씨앗 · 모종 · 받은 씨앗 · 농산물(3등급) · 조각 · 먹는 부산물 · 밭 부산물 · 농사 도구 ·
 * 방앗간 기름 · 갈무리 · 땅지렁이. 일반 아이템 칸(③)은 상위 60개만 보여 텃밭 물건을 찾기 어려웠다.
 * 「거두기로 셈」이 켜져 있으면 농산물을 줄 때 그 작물을 한 번 거둔 것으로 친다(이야기 「거둔다」 목표).
 */
function buildFarmSection(box: HTMLElement): void {
  const body = section(box, '④-3 작물 · 텃밭 물건 지급');
  const all: InvItemTemplate[] = [...CROP_ITEM_TEMPLATES, ...MILL_ITEM_TEMPLATES, ...CURE_ITEM_TEMPLATES, EARTHWORM_TEMPLATE];
  const subs = ['전체', ...new Set(all.map((t) => t.subCategory))];
  const bar = document.createElement('div');
  Object.assign(bar.style, { display: 'flex', flexWrap: 'wrap', gap: '3px', marginBottom: '4px' });
  body.appendChild(bar);
  let sub = '전체';
  const opt = document.createElement('label');
  Object.assign(opt.style, { display: 'block', fontSize: '10px', color: '#8faabf', marginBottom: '4px' });
  const chk = document.createElement('input');
  chk.type = 'checkbox';
  chk.checked = false;
  opt.appendChild(chk);
  opt.appendChild(document.createTextNode(' 농산물은 거두기로 셈(이야기 「거둔다」 목표)'));
  body.appendChild(opt);
  const search = searchInput(body, '작물 · 물건 이름 검색…(예: 상추 · 참깨 · 시래기)');
  const count = document.createElement('div');
  Object.assign(count.style, { fontSize: '10px', color: '#5a8fab', marginBottom: '3px' });
  body.appendChild(count);
  const list = listBox(body, 210);
  const renderList = (): void => {
    list.textContent = '';
    const q = search.value.trim();
    const hit = all.filter((t) => (sub === '전체' || t.subCategory === sub) && (!q || t.name.includes(q) || t.id.includes(q)));
    const shown = hit.slice(0, 120);
    count.textContent = `${hit.length}개${hit.length > shown.length ? ` 중 ${shown.length}개 — 검색으로 좁히세요` : ''}`;
    for (const t of shown) {
      const held = InventoryStore.find(t.id)?.qty ?? 0;
      const row = listRow(list, `${t.name}${held > 0 ? `  ×${held}` : ''}`, `${t.subCategory} · ${t.id} · ${t.basePrice.toLocaleString()}원`);
      for (const [label, n] of [['+1', 1], ['+10', 10], ['+최대', 99], ['−1', -1]] as const) {
        smallBtn(row, label, () => {
          if (n > 0) {
            if (InventoryStore.addItem({ ...t, conditionSinceMs: Date.now() }, n)) {
              DiscoveryStore.record('item', t.id, 'dev');
              const crop = chk.checked ? cropOfProduce(t.id) : undefined;
              if (crop) StoryStore.event({ kind: 'farm', action: 'harvest', cropId: crop.id });
            }
          } else InventoryStore.removeQty(t.id, 1);
          GameState.markDirty();
          renderList();
        });
      }
    }
  };
  for (const name of subs) {
    const b = document.createElement('button');
    b.textContent = name;
    styleBtn(b, name === sub);
    b.style.padding = '1px 5px';
    b.onclick = () => {
      sub = name;
      for (const x of Array.from(bar.children) as HTMLButtonElement[]) styleBtn(x, x.textContent === sub);
      renderList();
    };
    bar.appendChild(b);
  }
  search.oninput = renderList;
  renderList();
}

/** ⑤ 도감/위키 발견 조작 */
function buildDiscoverySection(box: HTMLElement): void {
  const body = section(box, '⑤ 도감 · 위키 발견');

  const status = document.createElement('div');
  Object.assign(status.style, { fontSize: '10px', color: '#8faabf', marginBottom: '4px' });
  const refreshStatus = (): void => {
    // 아이템은 카탈로그 교집합으로 센다 — 개체형(어획물 등) 발견 id가 섞여 총수를 넘기지 않게
    const catalog = buildItemWikiCatalog();
    const itemFound = catalog.filter((e) => DiscoveryStore.isDiscovered('item', e.id)).length;
    status.textContent =
      `어종 ${DiscoveryStore.countByKind('fish')}/${FISH_DATABASE.length} · ` +
      `생물 ${DiscoveryStore.countByKind('creature')}/${SHORE_CREATURE_DATABASE.length} · ` +
      `아이템 ${itemFound}/${catalog.length}`;
  };
  refreshStatus();
  body.appendChild(status);

  const unlockAll = document.createElement('button');
  unlockAll.textContent = '전체 해금';
  styleBtn(unlockAll, true);
  unlockAll.onclick = () => {
    DiscoveryStore.devUnlockAll('fish', FISH_DATABASE.map((f) => f.id));
    DiscoveryStore.devUnlockAll('creature', SHORE_CREATURE_DATABASE.map((c) => c.id));
    DiscoveryStore.devUnlockAll('item', buildItemWikiCatalog().map((e) => e.id));
    DiscoveryStore.devUnlockAll('specialty', REGIONAL_SPECIALTIES.map((d) => d.id));   // 295차
    GameState.markDirty();
    refreshStatus();
    flash(unlockAll, '해금됨');
  };
  body.appendChild(unlockAll);

  const reset = document.createElement('button');
  reset.textContent = '발견 초기화';
  styleBtn(reset);
  reset.onclick = () => {
    DiscoveryStore.devResetAll();
    GameState.markDirty();
    refreshStatus();
    flash(reset, '초기화됨');
  };
  body.appendChild(reset);
}

/** ⑦ actionKey 시나리오 검증 — DEV 전용. 선행 퀘스트를 건너뛰되 실제 필드 이벤트는 그대로 탄다. */
function buildStoryActionSection(box: HTMLElement): void {
  const body = section(box, '⑦ 스토리 actionKey 테스트');
  const note = document.createElement('div');
  note.textContent = '활성화 후 콘솔을 닫고 필드에서 실제 장소·제작·검사·선택을 수행하세요.';
  Object.assign(note.style, { fontSize: '10px', color: '#8faabf', marginBottom: '5px' });
  body.appendChild(note);
  const quests = STORY_QUESTS.filter((q) => q.objectives.some((o) => !!o.actionKey));
  for (const q of quests) {
    const row = document.createElement('div');
    Object.assign(row.style, { display: 'flex', alignItems: 'center', gap: '3px', marginBottom: '3px' });
    const objIdx = q.objectives.findIndex((o) => !!o.actionKey);
    const status = document.createElement('span');
    Object.assign(status.style, { flex: '1', overflow: 'hidden', whiteSpace: 'nowrap', textOverflow: 'ellipsis' });
    const refresh = (): void => { status.textContent = `${q.id} ${q.titleKo} · ${StoryStore.actionStep(q.id, objIdx)}/3`; };
    refresh();
    row.appendChild(status);
    const activate = document.createElement('button'); activate.textContent = '활성'; styleBtn(activate, true); activate.style.padding = '1px 5px';
    activate.onclick = () => { StoryStore.devActivateAction(q.id); refresh(); flash(activate, '완료'); };
    const reset = document.createElement('button'); reset.textContent = '0'; styleBtn(reset); reset.style.padding = '1px 5px';
    reset.onclick = () => { StoryStore.devSetActionStep(q.id, 0); refresh(); };
    const next = document.createElement('button'); next.textContent = '+1'; styleBtn(next); next.style.padding = '1px 5px';
    next.onclick = () => { StoryStore.devSetActionStep(q.id, StoryStore.actionStep(q.id, objIdx) + 1); refresh(); };
    row.append(activate, reset, next); body.appendChild(row);
  }
}
