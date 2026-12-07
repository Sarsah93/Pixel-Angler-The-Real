/**
 * @file LatePetFlow.ts
 * @description 367차 — 늦은 품종 이야기의 데려오기 흐름: 인물 사연 · 병원 게시판(구조 · 파양) · 등록 브리더 · 맹견 사육허가 다섯 단계
 *
 * 사용자 결정(367 묻기 두 묶음 — `.agents/PET_SPEC.md` §6)
 *  - 인물 사연(소유권 포기 · 은퇴)은 그 사람과의 대화에서 받는다 — 데려가겠다고 하면 이름을 짓고, 그 사람이 쓰던 이동장째 넘겨받는다.
 *  - 병원 게시판의 공고(구조 · 파양)는 어느 고장 병원에서든 본다(보호소끼리 옮겨 준다) — 입양비 100,000원.
 *  - 등록 브리더는 부산 감천 동물병원에서 건강검진을 마친 새끼를 넘겨받는다 — 실제 시세.
 *  - 핏불테리어는 다섯 단계(동물등록 · 중성화 · 책임보험 · 기질평가 · 소유자 교육)를 병원 접수대에서 하나씩 한다.
 *
 * 판정 · 값 · 사연 글은 core(`PetLateBreeds`). 여기는 순서 · 돈 · 가방 · 창만.
 */
import {
  PET_BREEDS, boardLateNotices, breederOpen, breederRoster, createBreederPet, createLateStoryPet, vetKeeperId, particle,
  PERMIT_STEPS, canDoPermitStep, completePermitStep, permitRemaining, PET_BREEDER,
  type LateStoryDef, type BreederPuppy, type PetState, type PermitStepDef,
} from '@tra/core';
import { InteractChoicePanel, type InteractOption } from './InteractChoicePanel.js';
import { ConfirmDialog, NameDialog } from './Dialogs.js';
import { HomeStore } from '../store/HomeStore.js';
import { GameState } from '../store/GameState.js';
import { InventoryStore } from '../store/InventoryStore.js';
import { PET_ITEMS } from '../data/PetItems.js';
import { GAME_WIDTH } from '../PhaserConfig.js';
import { giveFirstKit, petAgeKo, sexKo, vetSays, won, type VetHost } from './VetDesk.js';

export const defaultName = (sp: 'cat' | 'dog'): string => (sp === 'cat' ? '나비' : '복실이');

/** 그 종 칸이 비었나(또는 그 종 아이를 이동장에 넣어 왔나 — 그러면 바꿔 데려간다) */
function slotWhy(sp: 'cat' | 'dog'): string | null {
  const cur = HomeStore.pets[sp];
  if (cur && HomeStore.pets.carried !== sp) return `집에 ${cur.name}${particle(cur.name, '이', '가')} 있다. 함께 살 수 있는 건 종마다 한 마리뿐이다.`;
  if (HomeStore.pets.carried && HomeStore.pets.carried !== sp) return '이동장에 이미 다른 아이가 있다.';
  return null;
}

/** 사람이 넘겨주는 것(이동장 · 켄넬 · 사료 한 봉지) */
function giveStoryItems(story: LateStoryDef, sp: 'cat' | 'dog'): void {
  for (const g of story.gives ?? []) {
    const it = g === 'carrier' ? PET_ITEMS.pet_carrier : g === 'kennel' ? PET_ITEMS.pet_kennel : PET_ITEMS[sp === 'cat' ? 'pet_kibble_cat_2kg' : 'pet_kibble_dog_2kg'];
    if (!it) continue;
    // 이동장은 이미 맞는 것이 있으면 하나 더 주지 않는다
    if ((g === 'carrier' || g === 'kennel') && InventoryStore.items.some((i) => i.petCarrier === (g === 'carrier' ? 'small' : 'kennel') && i.qty > 0)) continue;
    InventoryStore.addItem({ ...it }, 1);
  }
}

/** 사연의 아이를 들인 결과 */
export interface LateTakeResult { ok: boolean; why?: string; kit?: boolean; swappedName?: string }

/**
 * 사연의 아이를 들인다(이름을 지은 뒤) — 넘겨받는 물건 → 이동장 → 입양비 → 끝 표시 → 기본 한 벌.
 * @param keeperRegion 같은 종 아이를 이동장에 넣어 왔을 때 그 아이를 맡길 병원 고장
 */
export function takeLateStoryPet(story: LateStoryDef, name: string, keeperRegion: string): LateTakeResult {
  const sp = PET_BREEDS[story.breedId!].species;
  const why = slotWhy(sp);
  if (why) return { ok: false, why };
  if (story.fee > 0 && (GameState.player?.inventory.coins ?? 0) < story.fee) return { ok: false, why: `입양비 ${won(story.fee)}이 모자란다.` };
  const now = Date.now();
  const pet = createLateStoryPet(story, name, now);
  giveStoryItems(story, sp);
  const r = HomeStore.takeNewPet(pet, vetKeeperId(keeperRegion), now);
  if (!r.ok) return { ok: false, why: r.why };
  if (story.fee > 0) GameState.addCoins(-story.fee, true, 'clinic');
  HomeStore.late.done.push(story.id);
  const kit = giveFirstKit(sp);
  HomeStore.syncOwnerMults();
  GameState.markDirty();
  return { ok: true, kit, swappedName: r.swapped?.name };
}

/** 이동장에 넣은 한 줄(지역 채널) */
export function lateTakeLog(name: string, r: LateTakeResult): string {
  return `${name}${particle(name, '이', '가')} 이동장에 들어갔다${r.swappedName ? ` — ${r.swappedName}${particle(r.swappedName, '은', '는')} 동물병원에 맡겼다` : ''}`;
}

/** 게시판 공고의 아이를 데려간다 — 칸 · 입양비 확인 → 이름 짓기 → 들이기 → 수의사의 말 */
function adoptBoardStory(host: VetHost, story: LateStoryDef): void {
  const sp = PET_BREEDS[story.breedId!].species;
  const why = slotWhy(sp);
  if (why) { host.hint(why); return; }
  if ((GameState.player?.inventory.coins ?? 0) < story.fee) {
    vetSays(host, [`입양비는 ${won(story.fee)}이에요.`, '접종이랑 등록까지 들어 있어요.']);
    return;
  }
  host.openPopup((close) => new NameDialog(host.scene, '이름 짓기', defaultName(sp), (name) => {
    close();
    const r = takeLateStoryPet(story, name, host.dataRegion);
    if (!r.ok) { if (r.why) host.hint(r.why); host.changed(); return; }
    host.changed();
    host.log(`[동물병원] ${lateTakeLog(name, r)}`);
    const extra = PET_BREEDS[story.breedId!].dangerous ? ['허가 받는 건 여기 접수대에서 하나씩 하면 돼요.'] : [];
    vetSays(host, [`${name}. 좋은 이름이네요.`, ...story.takeKo, ...(r.kit ? ['밥그릇이랑 화장실, 사료 조금 같이 챙겨 드릴게요.'] : []), ...extra]);
  }, close));
}

/** 병원 접수대에 더할 줄 — 게시판 · 브리더 · 맹견 허가 */
export function lateVetOptions(host: VetHost): InteractOption[] {
  const out: InteractOption[] = [];
  const st = HomeStore.late;
  const notices = boardLateNotices(st);
  if (notices.length) {
    out.push({
      label: '게시판 보기',
      note: `공고 ${notices.length}장`,
      sub: () => notices.map((n) => ({ label: n.titleKo, note: n.noticeKo ?? '', run: () => readNotice(host, n) })),
    });
  }
  if (breederOpen(st) && host.dataRegion === PET_BREEDER.regionKey) {
    out.push({ label: '브리더 분양', note: PET_BREEDER.nameKo, run: () => openBreeder(host) });
  }
  const dog = HomeStore.ownedPets().find((p) => PET_BREEDS[p.breedId].dangerous && !p.permit);
  if (dog) {
    out.push({
      label: '맹견 사육허가',
      note: `${dog.name} ${PERMIT_STEPS.length - permitRemaining(dog).length} / ${PERMIT_STEPS.length}`,
      sub: () => permitRemaining(dog).map((s) => ({ label: s.nameKo, note: s.cost ? won(s.cost) : '무료', run: () => doPermitStep(host, dog, s) })),
    });
  }
  return out;
}

/** 공고 한 장 — 수의사가 사연을 들려주고, 데려갈지 묻는다(브리더 안내는 듣기만) */
function readNotice(host: VetHost, n: LateStoryDef): void {
  vetSays(host, n.talkKo, () => {
    if (n.kind === 'breeder') {
      HomeStore.late.done.push(n.id);
      GameState.markDirty();
      host.log('[동물병원] 부산 감천 동물병원에서 등록 브리더 분양을 받을 수 있다');
      return;
    }
    const b = PET_BREEDS[n.breedId!];
    host.openPopup((close) => new ConfirmDialog(host.scene, `${b.nameKo}${particle(b.nameKo, '을', '를')} 데려간다. (${won(n.fee)})`,
      () => { close(); adoptBoardStory(host, n); },
      () => { close(); vetSays(host, [n.waitKo]); }, { yes: '데려가기', no: '더 생각하기' }));
  });
}

/** 브리더 분양 — 그 주의 새끼들 · 검진 기록과 함께 */
function openBreeder(host: VetHost): void {
  const list = breederRoster(Date.now(), HomeStore.late.breederTaken);
  if (!list.length) { vetSays(host, ['이번 주에 온 아이들은 다 새 집을 찾았어요.', '다음 주 월요일에 또 와요.']); return; }
  const opts: InteractOption[] = list.map((p) => {
    const b = PET_BREEDS[p.breedId];
    return { label: `${b.nameKo} ${petAgeKo(p.ageMonths)}`, note: `${sexKo(p.sex)}  ${won(p.price)}`, run: () => buyFromBreeder(host, p) };
  });
  const x = Math.round(GAME_WIDTH / 2 + 20);
  host.openPopup((close) => new InteractChoicePanel(host.scene, x, 150, opts.map((o) => ({ ...o, run: () => { close(); o.run!(); } })), close, PET_BREEDER.nameKo));
}

function buyFromBreeder(host: VetHost, p: BreederPuppy): void {
  const b = PET_BREEDS[p.breedId];
  vetSays(host, [
    `${b.nameKo}, ${petAgeKo(p.ageMonths)}, ${sexKo(p.sex)}이에요. 어미 곁에서 두 달 넘게 컸어요.`,
    '1차 접종이랑 등록은 브리더가 해 왔고, 오늘 검진도 깨끗해요.',
    `분양가는 ${won(p.price)}이에요. 혈통서랑 검진 기록 같이 드릴게요.`,
  ], () => {
    host.openPopup((close) => new ConfirmDialog(host.scene, `${b.nameKo}${particle(b.nameKo, '을', '를')} 데려간다. (${won(p.price)})`, () => {
      close();
      const why = slotWhy(b.species);
      if (why) { host.hint(why); return; }
      if ((GameState.player?.inventory.coins ?? 0) < p.price) { vetSays(host, [`분양가는 ${won(p.price)}이에요.`]); return; }
      host.openPopup((c2) => new NameDialog(host.scene, '이름 짓기', defaultName(b.species), (name) => {
        c2();
        const now = Date.now();
        const pet = createBreederPet(p, name, now);
        const r = HomeStore.takeNewPet(pet, vetKeeperId(host.dataRegion), now);
        if (!r.ok) { if (r.why) host.hint(r.why); return; }
        GameState.addCoins(-p.price, true, 'clinic');
        HomeStore.late.breederTaken = [...HomeStore.late.breederTaken, p.id].slice(-60);
        const kit = giveFirstKit(b.species);
        GameState.markDirty();
        host.changed();
        host.log(`[동물병원] ${name}${particle(name, '이', '가')} 이동장에 들어갔다 — ${won(p.price)}`);
        vetSays(host, [`${name}. 좋은 이름이네요.`, ...(kit ? ['밥그릇이랑 화장실, 사료 조금 같이 챙겨 드릴게요.'] : []), '중성화는 6개월 넘으면 데려오세요.']);
      }, c2));
    }, close, { yes: '데려가기', no: '더 생각하기' }));
  });
}

/** 맹견 허가 한 단계 */
function doPermitStep(host: VetHost, dog: PetState, s: PermitStepDef): void {
  const here = HomeStore.carriedPet()?.uid === dog.uid;
  const can = canDoPermitStep(dog, s.id, here);
  if (!can.ok) { vetSays(host, [can.whyKo ?? '지금은 할 수 없어요.']); return; }
  if ((GameState.player?.inventory.coins ?? 0) < s.cost) { vetSays(host, [`${s.nameKo}${particle(s.nameKo, '은', '는')} ${won(s.cost)}이에요.`]); return; }
  if (s.cost) GameState.addCoins(-s.cost, true, 'clinic');
  const granted = completePermitStep(dog, s.id);
  if (granted) HomeStore.syncOwnerMults();
  GameState.markDirty();
  host.changed();
  host.log(`[동물병원] ${dog.name} — ${s.nameKo}${s.cost ? ` ${won(s.cost)}` : ''}`);
  vetSays(host, [...s.doneKo, ...(granted ? [
    '다섯 가지 다 마쳤어요. 맹견 사육허가가 나왔어요.',
    `이제 ${dog.name}${particle(dog.name, '은', '는')} 허가받은 개예요. 밖에서는 입마개랑 짧은 줄, 잊지 마세요.`,
  ] : [`남은 건 ${permitRemaining(dog).map((x) => x.nameKo).join(', ')}이에요.`])]);
}
