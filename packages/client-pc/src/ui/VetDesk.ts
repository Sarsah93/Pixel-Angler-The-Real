/**
 * @file VetDesk.ts
 * @description 366차 — 동물병원(보호소 겸) 접수대 · 보호 칸 창
 *
 * 사용자 결정(366 묻기 두 묶음)
 *  - 고장마다 동물병원 하나가 보호소를 겸한다(관할 위탁 보호소). 보호 칸의 아이들은 그 주(KST 월요일)마다 바뀐다.
 *  - 아이는 **이동장에 넣어 데려온다** — 진료 · 맡기기 · 데려오기 · 입양 모두 같은 이동장 길(`HomeStore.carriedPet`).
 *  - 값은 실제 시세에 가깝게 — 진료 15,000 · 약 하루 3,000 · 입양 100,000(접종 · 중성화 · 등록 포함).
 *  - 첫 강아지(속초 방파제의 황구 새끼)는 공고 10일 뒤 입양비 없이 데려간다.
 *
 * 창은 상호작용 선택 창(`InteractChoicePanel`) 한 벌이다 — 고르면 수의사의 말이 혼잣말 창(R3 — 타이핑 · ▼)으로 이어진다.
 * 계산은 전부 core(`PetClinic`)가 한다. 여기는 순서 · 돈 · 가방만.
 */
import Phaser from 'phaser';
import {
  PET_BREEDS, createPet, examPet, petGrowth, petAgeMonths, shelterRoster, vetKeeperId, VET_PRICES, PET_SICK_NAME_KO,
  rescueNoticeDaysLeft, startRescueNotice, newRescueDog, RESCUE_DOG_BREED, RESCUE_DOG_AGE_MONTHS, particle,
  type PetState, type ShelterAnimal,
} from '@tra/core';
import { InteractChoicePanel, type InteractOption } from './InteractChoicePanel.js';
import { MonologuePanel } from './MonologuePanel.js';
import { ConfirmDialog, NameDialog } from './Dialogs.js';
import { HomeStore } from '../store/HomeStore.js';
import { GameState } from '../store/GameState.js';
import { InventoryStore } from '../store/InventoryStore.js';
import { PET_ITEMS } from '../data/PetItems.js';
import { ensurePetTexture, onPetSheetReady, petFrameName } from '../vox/PetSheets.js';
import { PET_FOOT_Y, PET_CELL } from '../vox/VoxPet.js';
import { GAME_WIDTH } from '../PhaserConfig.js';
import { lateVetOptions } from './LatePetFlow.js';

/** 병원 창이 씬에 바라는 것 */
export interface VetHost {
  scene: Phaser.Scene;
  openPopup(make: (close: () => void) => Phaser.GameObjects.Container): void;
  /** 데이터 지역 키(보호 칸 목록 · 맡김 키) */
  dataRegion: string;
  /** 간판 이름(「청초동물병원」) */
  shopName: string;
  log(line: string): void;
  hint(msg: string): void;
  /** 진열장 — 같은 가게의 상점 창 */
  openShop(): void;
  /** 가방이 바뀌었다(상점 · 가방 창 새로 그림) */
  changed(): void;
}

/** 수의사 이름 — 속초는 이야기에 나오는 사람(첫 강아지 공고) · 다른 고장은 「수의사」 */
export function vetNameKo(dataRegion: string): string {
  return dataRegion === 'sokcho_v2' ? '수의사 한지우' : '수의사';
}

export const won = (n: number): string => `${n.toLocaleString('ko-KR')}원`;

/** 나이 — 1년 안이면 개월, 넘으면 살 */
export function petAgeKo(months: number): string {
  return months < 12 ? `${Math.max(1, months)}개월` : `${Math.floor(months / 12)}살`;
}

export const sexKo = (s: 'm' | 'f'): string => (s === 'm' ? '수컷' : '암컷');

/** 수의사의 말을 혼잣말 창으로 — 따옴표 「」로 감싼다 */
export function vetSays(host: VetHost, lines: string[], after?: () => void): void {
  host.openPopup((close) => new MonologuePanel(host.scene, lines.map((l) => (l.startsWith('「') ? l : `「${l}」`)), () => { close(); after?.(); }, vetNameKo(host.dataRegion)));
}

/** 접수대 [F] — 진료 · 맡기기 · 데려오기 · 구조한 강아지 · 진열장 */
export function openVetDesk(host: VetHost): void {
  const carried = HomeStore.carriedPet();
  const keeper = vetKeeperId(host.dataRegion);
  const boarded = HomeStore.boardedAt(keeper);
  const opts: InteractOption[] = [];

  if (carried) {
    opts.push({
      label: `${carried.name} 진료 받기`,
      note: carried.sick ? `${PET_SICK_NAME_KO[carried.sick.kind]} 같다` : `진료비 ${won(Math.round(VET_PRICES.exam * HomeStore.vetCostMult()))}부터`,
      run: () => doExam(host, carried),
    });
    opts.push({ label: `${carried.name} 맡기기`, note: '언제든 데리러 온다', run: () => doBoard(host, carried) });
  } else {
    opts.push({ label: '진료 받기', note: '이동장에 넣어 데려와야 한다', run: () => vetSays(host, ['아이는 이동장에 넣어서 데려와 주세요.', '이동장은 저쪽 진열장에도 있어요.']) });
  }
  if (boarded.length) {
    opts.push({
      label: '맡긴 아이 데려오기',
      note: boarded.map((p) => p.name).join(', '),
      sub: () => boarded.map((p) => ({ label: p.name, note: PET_BREEDS[p.breedId].nameKo, run: () => doRetrieve(host, p, keeper) })),
    });
  }
  const rescue = HomeStore.care.rescue;
  if (host.dataRegion === 'sokcho_v2' && rescue && (rescue.stage === 'found' || rescue.stage === 'noticed')) {
    opts.push({ label: '방파제에서 데려온 강아지', note: rescue.stage === 'found' ? '맡긴다' : '공고를 묻는다', run: () => doRescue(host) });
  }
  opts.push(...lateVetOptions(host));   // 367차 — 게시판 · 브리더 · 맹견 허가
  opts.push({ label: '물건 보기', note: '사료 · 이동장 · 약', run: () => host.openShop() });

  const x = Math.round(GAME_WIDTH / 2 - 260);
  host.openPopup((close) => new InteractChoicePanel(host.scene, x, 150, opts.map((o) => (o.run ? { ...o, run: () => { close(); o.run!(); } } : o)), close, host.shopName));
}

/** 진료 — 값을 먼저 보고 치른다(모자라면 진료하지 않는다) */
function doExam(host: VetHost, pet: PetState): void {
  const now = Date.now();
  // 값 미리 셈 — 진료는 되돌릴 수 없으니 복사본으로 잰다
  const mult = HomeStore.vetCostMult();   // 367차 — 맹견 책임보험
  const probe = examPet(structuredClone(pet), now, mult);
  const coins = GameState.player?.inventory.coins ?? 0;
  if (coins < probe.cost) {
    vetSays(host, [`진료비가 ${won(probe.cost)} 나와요.`, '준비되면 다시 오세요.']);
    return;
  }
  const r = examPet(pet, now, mult);
  GameState.addCoins(-r.cost, true, 'clinic');
  GameState.markDirty();
  host.log(`[동물병원] ${pet.name} 진료 — ${won(r.cost)}`);
  vetSays(host, [...r.linesKo, ...(mult < 1 ? ['맹견 책임보험으로 진료비랑 약값은 반만 받을게요.'] : []), `오늘은 ${won(r.cost)}이에요.`]);
}

function doBoard(host: VetHost, pet: PetState): void {
  const p = HomeStore.boardCarried(vetKeeperId(host.dataRegion));
  if (!p) return;
  GameState.markDirty();
  host.log(`[동물병원] ${pet.name}${particle(pet.name, '을', '를')} 맡겼다`);
  vetSays(host, ['네, 잘 돌볼게요.', '언제든 데리러 오세요.']);
}

function doRetrieve(host: VetHost, pet: PetState, keeper: string): void {
  const r = HomeStore.retrieveBoarded(pet.uid, keeper);
  if (!r.ok) { if (r.why) host.hint(r.why); return; }
  GameState.markDirty();
  host.log(`[동물병원] ${pet.name}${particle(pet.name, '을', '를')} 이동장에 넣었다${r.swapped ? ` — ${r.swapped.name}${particle(r.swapped.name, '은', '는')} 병원에 맡겼다` : ''}`);
  vetSays(host, [`${pet.name}, 집에 가자.`, '얌전히 잘 있었어요.']);
}

/** 첫 강아지 — 데려온 날 맡기고 공고 · 10일 뒤 입양 */
function doRescue(host: VetHost): void {
  const st = (HomeStore.care.rescue ??= newRescueDog());
  const now = Date.now();
  if (st.stage === 'found') {
    startRescueNotice(st, now);
    GameState.markDirty();
    host.log('[동물병원] 방파제의 강아지를 맡겼다 — 주인 찾기 공고 10일');
    vetSays(host, [
      '묶여 있었다고요? 목줄이 살을 파고들었네요.',
      '다친 데는 소독했어요. 며칠 먹이면 금방 기운 차릴 거예요.',
      '법으로 열흘은 주인 찾는 공고를 내야 해요.',
      '열흘 지나도 아무도 안 오면… 그때 다시 이야기해요.',
    ]);
    return;
  }
  const left = rescueNoticeDaysLeft(st, now);
  if (left > 0) {
    vetSays(host, [`공고는 ${left}일 남았어요.`, '밥도 잘 먹고, 꼬리도 잘 흔들어요.']);
    return;
  }
  vetSays(host, [
    '공고가 끝났어요.',
    '찾으러 온 사람은 없었어요.',
    '그 녀석, 문소리만 나면 고개를 들어요. 데리러 온 사람이 누군지 아나 봐요.',
    '데려가실래요? 입양비는 안 받을게요. 접종이랑 등록은 해 뒀어요.',
  ], () => {
    host.openPopup((close) => new ConfirmDialog(host.scene, '강아지를 데려간다.', () => { close(); nameAndTake(host, null); }, close, { yes: '데려가기', no: '나중에' }));
  });
}

/**
 * 보호 칸의 아이 · 구조한 강아지를 데려간다 — 이름 짓기 → 이동장 → (보호소면) 입양비.
 * `animal === null` = 첫 강아지(입양비 없음 · 이동장 · 기본 한 벌을 병원이 챙겨 준다).
 */
function nameAndTake(host: VetHost, animal: ShelterAnimal | null): void {
  const breedId = animal ? animal.breedId : RESCUE_DOG_BREED;
  const breed = PET_BREEDS[breedId];
  const def = animal ? (breed.species === 'cat' ? '나비' : '복실이') : '방파';
  host.openPopup((close) => new NameDialog(host.scene, '이름 짓기', def, (name) => { close(); finishTake(host, animal, name); }, close));
}

function finishTake(host: VetHost, animal: ShelterAnimal | null, name: string): void {
  const now = Date.now();
  const rescue = animal === null;
  const pet = createPet({
    breedId: animal ? animal.breedId : RESCUE_DOG_BREED, name, nowMs: now,
    ageMonths: animal ? animal.ageMonths : RESCUE_DOG_AGE_MONTHS,
    route: rescue ? 'rescue' : 'shelter', sex: animal?.sex ?? 'm',
    affection: rescue ? 45 : 20, vaccinated: true, neutered: !rescue && (animal?.ageMonths ?? 0) >= 6,
  });
  pet.registered = true;
  if (rescue && !InventoryStore.items.some((i) => i.petCarrier && i.qty > 0)) {
    // 첫 강아지 — 이동장을 병원이 하나 내준다
    const c = PET_ITEMS.pet_carrier;
    if (c) InventoryStore.addItem({ ...c }, 1);
  }
  const coins = GameState.player?.inventory.coins ?? 0;
  if (!rescue && coins < VET_PRICES.adoption) {
    vetSays(host, [`입양비는 ${won(VET_PRICES.adoption)}이에요.`, '접종이랑 중성화, 등록까지 들어 있어요.']);
    return;
  }
  const r = HomeStore.takeNewPet(pet, vetKeeperId(host.dataRegion), now);
  if (!r.ok) { if (r.why) host.hint(r.why); host.changed(); return; }
  if (!rescue) {
    GameState.addCoins(-VET_PRICES.adoption, true, 'clinic');
    HomeStore.care.shelterTaken = [...(HomeStore.care.shelterTaken ?? []), animal!.id].slice(-60);
  } else {
    (HomeStore.care.rescue ??= newRescueDog()).stage = 'adopted';
  }
  // 처음 맞는 종이면 기본 한 벌(화장실 · 밥그릇 · 사료 한 봉지)
  const firstOfKind = giveFirstKit(PET_BREEDS[pet.breedId].species);
  GameState.markDirty();
  host.changed();
  host.log(`[동물병원] ${name}${particle(name, '이', '가')} 이동장에 들어갔다${r.swapped ? ` — ${r.swapped.name}${particle(r.swapped.name, '은', '는')} 병원에 맡겼다` : ''}`);
  vetSays(host, rescue
    ? [`${name}. 좋은 이름이네요.`, '이동장은 병원 걸 가져가세요. 패드랑 사료도 조금 챙겨 뒀어요.', '아프면 언제든 데려오세요.']
    : [`${name}. 좋은 이름이네요.`, firstOfKind ? '밥그릇이랑 화장실, 사료 조금 같이 챙겨 드릴게요.' : '잘 부탁드려요.', '아프면 언제든 데려오세요.']);
}

/** 처음 맞는 종이면 기본 한 벌(화장실 · 밥그릇 · 물그릇 · 사료 한 봉지 · 강아지 패드) — @returns 주었는가 */
export function giveFirstKit(sp: 'cat' | 'dog'): boolean {
  if (HomeStore.placedOrStoredHas(sp === 'cat' ? 'litter_box' : 'pad_tray')) return false;
  HomeStore.addStored(sp === 'cat' ? 'litter_box' : 'pad_tray');
  if (!HomeStore.placedOrStoredHas('pet_bowl')) HomeStore.addStored('pet_bowl');
  if (!HomeStore.placedOrStoredHas('water_bowl')) HomeStore.addStored('water_bowl');
  const bag = PET_ITEMS[sp === 'cat' ? 'pet_kibble_cat_1kg' : 'pet_kibble_dog_1kg'];
  if (bag) InventoryStore.addItem({ ...bag }, 1);
  if (sp === 'dog') { const pads = PET_ITEMS.pet_pads; if (pads) InventoryStore.addItem({ ...pads }, 1); }
  return true;
}

/** 보호 칸 [F] — 이번 주 이 고장 병원에 있는 아이들 */
export function openShelter(host: VetHost): void {
  const now = Date.now();
  const roster = shelterRoster(host.dataRegion, now, HomeStore.care.shelterTaken ?? []);
  if (!roster.length) {
    vetSays(host, ['이번 주는 다들 새 가족을 찾아갔어요.', '다음 주 월요일에 새로 들어와요.']);
    return;
  }
  const opts: InteractOption[] = roster.map((a) => {
    const b = PET_BREEDS[a.breedId];
    return {
      label: `${b.nameKo} ${petAgeKo(a.ageMonths)}`,
      note: `${sexKo(a.sex)}  ${a.noteKo}`,
      run: () => {
        vetSays(host, [
          `${a.noteKo}`,
          `${b.nameKo}, ${petAgeKo(a.ageMonths)}, ${sexKo(a.sex)}이에요.`,
          `입양비는 ${won(VET_PRICES.adoption)}이에요. 접종이랑 중성화, 등록까지 들어 있어요.`,
        ], () => {
          host.openPopup((close) => new ConfirmDialog(host.scene, `${b.nameKo}${particle(b.nameKo, '을', '를')} 데려간다. (${won(VET_PRICES.adoption)})`,
            () => { close(); nameAndTake(host, a); }, close, { yes: '데려가기', no: '더 생각하기' }));
        });
      },
    };
  });
  const x = Math.round(GAME_WIDTH / 2 + 20);
  host.openPopup((close) => new InteractChoicePanel(host.scene, x, 150, opts.map((o) => ({ ...o, run: () => { close(); o.run!(); } })), close, '보호 중인 아이'));
}

/**
 * 보호 칸에 이번 주 아이들을 그린다(칸마다 한 마리 · 앞을 본다). 그림이 아직 안 구워졌으면 구워지는 대로 놓는다.
 * @returns 지우기(실내를 나갈 때 겹층이 함께 지우므로 대개 필요 없다 — 리스너만 떼는 용도)
 */
export function placeShelterAnimals(
  scene: Phaser.Scene, dataRegion: string,
  place: (fixtureId: string, key: string, frame: string, originY: number) => Phaser.GameObjects.Image | null,
): () => void {
  const now = Date.now();
  const roster = shelterRoster(dataRegion, now, HomeStore.care.shelterTaken ?? []).slice(0, 4);
  const rescue = HomeStore.care.rescue;
  const animals: { breedId: ShelterAnimal['breedId']; months: number }[] = roster.map((a) => ({ breedId: a.breedId, months: a.ageMonths }));
  // 공고 중인 첫 강아지도 속초 병원 칸에 있다(목록 수가 넷이면 마지막 칸을 내준다)
  if (dataRegion === 'sokcho_v2' && rescue?.stage === 'noticed') {
    animals.splice(Math.min(animals.length, 3), animals.length, { breedId: RESCUE_DOG_BREED, months: RESCUE_DOG_AGE_MONTHS });
  }
  const placed = new Set<number>();
  const tryPlace = (): void => {
    animals.forEach((a, i) => {
      if (placed.has(i)) return;
      const key = ensurePetTexture(scene, a.breedId, petGrowth(PET_BREEDS[a.breedId], a.months));
      if (!key) return;
      if (place(`pen_${i}`, key, petFrameName(0, 0), PET_FOOT_Y / PET_CELL)) placed.add(i);
    });
  };
  tryPlace();
  const off = onPetSheetReady(() => tryPlace());
  return off;
}

/** 맡아 주는 이웃 집 바닥에 맡긴 아이들을 그린다(366차) */
export function placeBoardedPets(
  scene: Phaser.Scene, keeperId: string,
  place: (nth: number, key: string, frame: string, originY: number) => Phaser.GameObjects.Image | null,
): () => void {
  const pets = HomeStore.boardedAt(keeperId);
  const placed = new Set<number>();
  const tryPlace = (): void => {
    pets.forEach((p, i) => {
      if (placed.has(i)) return;
      const key = ensurePetTexture(scene, p.breedId, petGrowth(PET_BREEDS[p.breedId], petAgeMonths(p, Date.now())));
      if (!key) return;
      if (place(i, key, petFrameName(0, 0), PET_FOOT_Y / PET_CELL)) placed.add(i);
    });
  };
  tryPlace();
  return onPetSheetReady(() => tryPlace());
}
