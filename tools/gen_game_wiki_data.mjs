/**
 * @file gen_game_wiki_data.mjs
 * @description 조행록 퀘스트 아티팩트를 게임 전체 위키 데이터로 확장한다.
 *
 * 실행:
 *   node tools/gen_game_wiki_data.mjs          -> JSON
 *   node tools/gen_game_wiki_data.mjs --html   -> tools/game_wiki_template.html 주입 HTML
 * 선행:
 *   pnpm --filter @tra/core run build          (core dist)
 *   py tools/gen_wiki_images.py                (썸네일 + manifest.json — 없으면 이미지 없이 굽는다)
 *   node tools/dump_quest_scenes.cjs           (장면 — 없으면 장면 절 생략)
 *
 * ⚖ 수치·문구는 전부 dist/클라 카탈로그에서 읽는다. 여기서 손으로 적지 않는다.
 */
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
// Windows Node는 C:\ 절대 경로를 ESM specifier로 받지 않으므로 file:// URL로 변환한다.
const core = await import(pathToFileURL(path.join(ROOT, 'packages/core/dist/index.js')).href);

const questJson = execFileSync(process.execPath, [path.join(ROOT, 'tools/gen_quest_wiki_data.mjs')], {
  cwd: ROOT, encoding: 'utf8', maxBuffer: 32 * 1024 * 1024,
});
const quests = JSON.parse(questJson);

// ─────────────────────────────────────────────
// 이미지 — 게임 텍스처 키 → 썸네일 파일명 (gen_wiki_images.py 산출)
// ─────────────────────────────────────────────
const IMG_DIR = path.join(ROOT, 'tools/wiki_img');
const manifest = fs.existsSync(path.join(IMG_DIR, 'manifest.json'))
  ? JSON.parse(fs.readFileSync(path.join(IMG_DIR, 'manifest.json'), 'utf8')) : {};
const imgOf = (key) => (key && manifest[key] ? manifest[key].f : null);

// ─────────────────────────────────────────────
// 아이템 카탈로그 — 클라 WikiCatalog를 그대로 굽는다(id/분류/가격/설명/판매처)
// ─────────────────────────────────────────────
const ITEM_DUMP = path.join(ROOT, 'tools/wiki_items.json');
const itemCatalog = fs.existsSync(ITEM_DUMP) ? JSON.parse(fs.readFileSync(ITEM_DUMP, 'utf8')) : [];

// ─────────────────────────────────────────────
// 시스템 페이지 요약
// ─────────────────────────────────────────────
const readSystemPages = () => fs.readdirSync(path.join(ROOT, 'docs/wiki/02-SYSTEMS'))
  .filter((name) => name.endsWith('.md'))
  .sort()
  .map((name) => {
    const text = fs.readFileSync(path.join(ROOT, 'docs/wiki/02-SYSTEMS', name), 'utf8');
    const heading = text.match(/^#\s+(.+)$/m)?.[1] ?? name.replace(/\.md$/, '');
    const summary = text.split(/\r?\n\r?\n/).find((part) => part.trim() && !part.trim().startsWith('#'))
      ?.replace(/[`*_]/g, '').replace(/\r?\n/g, ' ').trim().slice(0, 320) ?? '';
    return { id: name.replace(/\.md$/, ''), title: heading, summary };
  });

// ─────────────────────────────────────────────
// 요리 — 레시피 상세 + 완성도 구간 + 어종 변형
// ─────────────────────────────────────────────
const ROLE_KO = {
  main: '주재료', base: '밑국물', veg: '채소', season: '양념',
  liquid: '물·육수', oil: '기름', grain: '곡물', finish: '마무리',
};
const UNIT_KO = { g: 'g', ea: '개', spoon: '큰술', cup: '컵(200ml)' };
const COOKWARE_KO = core.COOKWARE_KIND_KO ?? { pot: '냄비', pan: '팬', grate: '석쇠' };
const DONE_KO = { mainCooked: '주재료가 익으면', reduced: '국물이 졸아들면', allCooked: '재료가 전부 익으면' };
const ingName = (id) => core.getCookIngredient?.(id)?.nameKo ?? id;

const reqLine = (r) => {
  const names = (Array.isArray(r.ing) ? r.ing : [r.ing]).map(ingName);
  return {
    name: names.join(' 또는 '),
    choice: names.length > 1,
    role: r.role, roleLabel: ROLE_KO[r.role] ?? r.role,
    unit: UNIT_KO[core.getCookIngredient?.(Array.isArray(r.ing) ? r.ing[0] : r.ing)?.unit] ?? '',
    min: r.min, max: r.max, ideal: r.ideal ?? null, stage: r.stage,
  };
};

/**
 * 별 N개를 실제로 만들어 내는 대표 점수 세트 (별 임계 0.72 · 완성도 게이트 0.6).
 * ⚠ 온도 별은 `dish.base.temp`가 아니라 **서빙 온도에서 다시 계산**되므로(`evalTempAt`)
 *   원하는 온도 점수를 `tv`로 주고 `tempAtDoneC`를 역산한다.
 */
const STAR_CASES = [
  { s: { season: 0.80, temp: 0.50, texture: 0.50, fresh: 0.50, finish: 0.50 }, tv: 0.50 },
  { s: { season: 0.80, temp: 0.80, texture: 0.50, fresh: 0.50, finish: 0.50 }, tv: 0.80 },
  { s: { season: 0.80, temp: 0.80, texture: 0.80, fresh: 0.50, finish: 0.50 }, tv: 0.80 },
  { s: { season: 0.85, temp: 0.85, texture: 0.85, fresh: 0.85, finish: 0.60 }, tv: 0.85 },
  { s: { season: 0.92, temp: 0.92, texture: 0.92, fresh: 0.92, finish: 0.92 }, tv: 0.95 },
];

const synthDish = (recipe, scores, tv, burnt = false) => ({
  recipeId: recipe.id, cookedAtMs: 0,
  tempAtDoneC: 40 + tv * (recipe.servingC - 40),
  base: scores,
  saltLabel: 'ok', sugarLabel: 'ok', contents: [], stoveKind: 'field',
  cookwareId: '', burnt, servings: recipe.servings, skillRank: 0, missingRequired: 0,
});

const REF_PRIMARY = { speciesId: null, nameKo: null, nameEn: null, weightG: 0, freshness01: 1 };

const REF_WEIGHT_G = core.TUNING.cook.dishEffect.refWeightG; // 1x 기준 중량

/** 완성도(별) 구간별 실지급 — 기준 중량·신선도 100%·평균 어종 프로필 */
const starRows = (recipe) => {
  const ref = { ...REF_PRIMARY, weightG: REF_WEIGHT_G };
  const rows = STAR_CASES.map(({ s, tv }) => {
    const dish = synthDish(recipe, s, tv);
    const st = core.dishStarsAt(dish, recipe, 0);
    const inst = core.createDishInstance(recipe, dish, ref, 0);
    return {
      stars: st.stars, total: st.total, value: inst.result.sellPrice,
      hunger: inst.result.hungerRestore, hydration: inst.result.hydrationRestore,
      effect: inst.result.effects[0]?.descKo ?? null, burnt: false,
    };
  });
  const burnt = core.createDishInstance(recipe, synthDish(recipe, STAR_CASES[4].s, STAR_CASES[4].tv, true), ref, 0);
  rows.unshift({
    stars: 0, total: 0, value: burnt.result.sellPrice,
    hunger: burnt.result.hungerRestore, hydration: burnt.result.hydrationRestore,
    effect: null, burnt: true,
  });
  return rows;
};

/** 어종별 변형 — 전용 설명이 있는 어종만(도감 항목과 같은 단위) */
const variantRows = (recipe) => {
  const lore = core.DISH_VARIANT_LORE?.[recipe.id];
  if (!lore) return { rows: [], candidates: 0 };
  const candidates = core.dishVariantCandidates?.(recipe.id)?.length ?? 0;
  const rows = Object.entries(lore).map(([speciesId, text]) => {
    const fish = core.getFishById?.(speciesId);
    const inst = core.createDishInstance(recipe, synthDish(recipe, STAR_CASES[4].s, STAR_CASES[4].tv), {
      speciesId, nameKo: fish?.nameKo ?? speciesId, nameEn: fish?.nameEn ?? speciesId,
      weightG: REF_WEIGHT_G, freshness01: 1,
    }, 0);
    const prof = core.fishCookingProfileOf(speciesId);
    return {
      speciesId, species: fish?.nameKo ?? speciesId,
      name: inst.result.nameKo, desc: text.descKo,
      value: inst.result.sellPrice, hunger: inst.result.hungerRestore,
      hydration: inst.result.hydrationRestore,
      effect: inst.result.effects[0]?.descKo ?? null,
      fatness: prof.fatness, texture: prof.texture, broth: prof.brothContribution,
      img: imgOf(FISH_TEX[speciesId]),
    };
  });
  return { rows, candidates };
};

// 어종 텍스처 맵 — 클라 FishTextures.ts를 파싱(중복 정의 금지)
const FISH_TEX = (() => {
  const src = fs.readFileSync(path.join(ROOT, 'packages/client-pc/src/data/FishTextures.ts'), 'utf8');
  const body = src.slice(src.indexOf('FISH_TEXTURE'));
  const map = {};
  for (const m of body.matchAll(/^\s{2}([a-z_]+):\s*'([a-z_]+)'/gm)) map[m[1]] = m[2];
  return map;
})();
/**
 * 어종 그림 — 암수가 눈에 띄게 다른 어종은 **두 장 다** 싣는다(170차 사용자 지적).
 *  돌돔은 30cm를 넘겨야 암수가 갈리고(수컷만 줄무늬 소실), 용치놀래기는 성전환으로 체색이 통째로 바뀐다.
 */
const SEX_VARIANTS = {
  stone_beakperch: [['female', '30cm 미만 · 암컷'], ['male', '30cm 이상 수컷 (줄무늬 소실)']],
  rainbow_wrasse: [['female', '암컷'], ['male', '수컷 (혼인색)']],
};
const fishImgs = (id) => {
  const vs = SEX_VARIANTS[id];
  if (vs) {
    const out = vs.map(([sfx, label]) => ({ src: imgOf(`fish_${id}_${sfx}`), label })).filter((v) => v.src);
    if (out.length) return out;
  }
  const one = imgOf(FISH_TEX[id]) ?? imgOf(`fish_${id}`);
  return one ? [{ src: one, label: '' }] : [];
};

/**
 * 255차 — 요리 이름 규칙(사용자 「어떤 생선이 들어갔느냐에 따라 이름과 효과가 달라져야 … 'OOO 지리(맑은탕)'처럼」).
 *  변형 레시피는 주재료 이름 + 요리(예 넷) · 주재료 후보 수 · 효과를 움직이는 재료 특성. 전복죽은 이름이 고정이다.
 */
const NAME_EXAMPLE_SPECIES = ['black_rockfish', 'chub_mackerel', 'hairtail', 'flatfish', 'pacific_cod', 'black_seabream',
  'swordtip_squid', 'flying_squid', 'cuttlefish', 'squid', 'conger_eel', 'hagfish'];
const EFFECT_DRIVER_KO = { fatness: '지방감', texture: '살 식감', clean: '비린 향이 적은 정도', flavorStrength: '풍미',
  brothContribution: '국물 맛', moistureRetention: '촉촉함', sweetness: '단맛', freshness: '신선도' };
const VARIANT_KIND_KO = { fish: '생선', squid: '오징어류', eel: '장어류', shellfish: '조개' };
const nameRuleOf = (r) => {
  if (!core.isVariantRecipe?.(r.id)) return r.id === 'porridge_abalone' ? { fixed: true } : null;
  const cands = core.dishVariantCandidates(r.id);
  const pick = [...NAME_EXAMPLE_SPECIES.filter((s) => cands.includes(s)), ...cands].filter((s, i, a) => a.indexOf(s) === i).slice(0, 4);
  const w = core.TUNING?.cook?.variantEffect?.[r.id]?.weights ?? (r.family === 'stew_red' ? { fatness: 1 } : {});
  return {
    fixed: false,
    kind: VARIANT_KIND_KO[core.dishVariantKind?.(r.id)] ?? '주재료',
    examples: pick.map((s) => core.dishDiscoveryName(core.dishDiscoveryId(r.id, s))),
    candidates: cands.length,
    drivers: Object.entries(w).sort((a, b) => b[1] - a[1]).map(([k]) => EFFECT_DRIVER_KO[k] ?? k),
  };
};

const recipes = core.FIRE_RECIPES.map((r) => {
  const lore = core.RECIPE_LORE?.[r.id] ?? {};
  const eff = core.recipeEffectOf?.(r.id) ?? null;
  const v = variantRows(r);
  return {
    id: r.id, name: r.nameKo, nameEn: r.nameEn,
    family: r.family, familyLabel: core.RECIPE_FAMILY_KO?.[r.family] ?? r.family,
    desc: r.descKo,
    shortDesc: lore.shortDescriptionKo ?? '',
    cookingTip: lore.cookingTipKo ?? '', ingredientTip: lore.ingredientTipKo ?? '',
    img: (r.photoKey ? imgOf(r.photoKey) : null) ?? imgOf(`px:it_dish_${r.family}`),
    cookware: r.cookware.map((k) => COOKWARE_KO[k] ?? k),
    cookMin: r.cookMin, servings: r.servings,
    doneWhen: DONE_KO[r.doneWhen] ?? r.doneWhen,
    tempBand: r.tempBand, servingC: r.servingC, coolTauMin: r.coolTauMin,
    targetSaltPct: r.targetSaltPct, targetSugarSpoons: r.targetSugarSpoons,
    maxExtraKinds: r.maxExtraKinds,
    baseValue: r.baseValueKrw,
    vitals: { hunger: r.vitals.hungerRestore, hydration: r.vitals.hydrationRestore },
    effect: eff ? { name: eff.nameKo, desc: eff.descKo, kind: core.FOOD_EFFECT_KIND_KO?.[eff.kind] ?? eff.kind } : null,
    required: r.required.map(reqLine),
    optional: r.optional.map(reqLine),
    stages: r.stages.map((s, i) => ({ no: i + 1, label: s.labelKo })),
    stars: starRows(r),
    variants: v.rows, variantCandidates: v.candidates,
    nameRule: nameRuleOf(r),
    refWeightG: REF_WEIGHT_G,
  };
});

const ingredients = core.COOK_INGREDIENTS.map((i) => ({
  id: i.id, name: i.nameKo, unit: UNIT_KO[i.unit] ?? i.unit,
  kind: i.kind, kindLabel: ROLE_KO[i.kind] ?? i.kind,
  massG: i.massGPerUnit, saltG: i.saltGPerUnit, sugarG: i.sugarGPerUnit,
  cookMinC: i.cookMinC, burnC: i.burnC,
  usedIn: core.FIRE_RECIPES.filter((r) => [...r.required, ...r.optional]
    .some((q) => (Array.isArray(q.ing) ? q.ing : [q.ing]).includes(i.id))).map((r) => r.nameKo),
}));

// ─────────────────────────────────────────────
// 어종·수산생물 — 어류/패류/갑각류/두족류/기타 5분류
// ─────────────────────────────────────────────
const SPECIES_GROUPS = [
  { id: 'fish', label: '어류', desc: '지느러미와 아가미로 헤엄치는 척추동물. 낚시로 낚는 대부분이 여기에 든다.' },
  { id: 'cephalopod', label: '두족류', desc: '연체동물 두족강 — 오징어·갑오징어·문어. 에기·문어 걸이로 노린다.' },
  { id: 'shellfish', label: '패류', desc: '조개와 고둥. 갯벌·갯바위에서 손으로 캐거나 떼어낸다.' },
  { id: 'crustacean', label: '갑각류', desc: '게·새우·거북손 등 단단한 껍데기를 가진 절지동물. 통발과 맨손 채집 대상.' },
  { id: 'other', label: '기타 수산동물류', desc: '극피동물(성게·해삼·불가사리)과 자포동물(해파리). 앞으로 피낭동물·연체동물로 더 나눈다.' },
];
const SHORE_GROUP = {
  bivalve: ['shellfish', '이매패류'], gastropod: ['shellfish', '복족류'],
  crustacean: ['crustacean', '십각류'], shellfish: ['crustacean', '만각류'],
  cephalopod: ['cephalopod', '팔완·십완류'], echinoderm: ['other', '극피동물'],
  annelid: ['other', '갯지렁이류'],   // 224차
  // 314차 — 산나물(wild_green)은 어종 · 수산생물 탭이 아니라 「농작물 › 산나물」(`wildGreens`)로 간다(사용자 지적)
};
// 224차 — 사는 모양 → 잡는 법(채집 손놀림 놀이)
const BEHAVIOR_KO = {
  buried: '묻혀 산다 — 파기', attached: '바위에 붙어 산다 — 떼기', crevice: '바위 틈에 숨는다 — 당기기',
  crawler: '느리게 긴다 — 줍기', runner: '다가가면 달아난다 — 덮치기',
  leaf: '잎을 뜯는다 — 뜯기', root: '뿌리를 캔다 — 캐기', shoot: '새순을 꺾는다 — 꺾기',   // 299차 산나물
};
const CEPH_FISH = new Set(['squid', 'cuttlefish', 'swordtip_squid', 'flying_squid', 'octopus', 'giant_octopus']);
/** 323 — 체중 범위 표기: 1kg부터는 kg(「10000~80000 g」처럼 큰 숫자를 g로 늘어놓지 않는다) */
const weightKo = (g) => (g >= 1000 ? `${+(g / 1000).toFixed(1)} kg` : `${g} g`);
const weightRangeKo = (a, b) => (a >= 1000 && b >= 1000 ? `${+(a / 1000).toFixed(1)}~${+(b / 1000).toFixed(1)} kg`
  : a < 1000 && b < 1000 ? `${a}~${b} g` : `${weightKo(a)}~${weightKo(b)}`);
const RARITY_KO = { common: '흔함', uncommon: '드묾', rare: '귀함', epic: '진귀' };
const LAYER_KO = { surface: '표층', mid: '중층', bottom: '바닥층' };
const SPOT_KO = {
  rocky_shore: '갯바위', breakwater: '방파제', beach: '모래해변', tidal_flat: '갯벌',
  harbor: '항·내항', estuary: '기수역', boat_fishing: '선상', open_sea: '외양', reef: '수중여',
  // 323 — 표에 없던 자리 이름(내부 id가 위키에 그대로 나갔다 — 참다랑어 「overnight_boat」 등)
  overnight_boat: '밤샘 선상', pier: '부두',
};
const MONTHS = (arr) => (arr?.length ? arr.slice().sort((a, b) => a - b).map((m) => `${m}월`).join('·') : '연중');

/** 카드 계약 — `img`는 대표 1장(목록 썸네일), `imgs`는 상세 시트에 나란히 싣는 전부 */
const pickImgs = (list) => ({ img: list[0]?.src ?? null, imgs: list });

/** 227차 — 금어기(날짜 구간 우선 · 없으면 달) + 금지체중. 오라클에 없는 어종은 빈 배열 */
const fishLegalTraits = (id) => {
  const o = core.ORACLE_FISH_DB.find((x) => x.speciesId === id);
  if (!o) return [];
  const closed = o.closedSeasons?.length ? core.formatSeasons(o.closedSeasons)
    : o.closedMonths?.length ? MONTHS(o.closedMonths) : '없음';
  const out = [['금어기', closed]];
  if (o.legalMinWeightG) out.push(['금지 체중', `${o.legalMinWeightG} g 이하 방류`]);
  return out;
};

/** 289차 — 바다 가중 → 「동해 · 남해 많다 / 제주 있다 / 서해 드물다」 */
const seaLineKo = (w) => {
  const groups = { 많다: [], 있다: [], 드물다: [] };
  for (const k of ['east', 'south', 'west', 'jeju']) {
    const v = w[k] ?? 0;
    groups[v >= 0.8 ? '많다' : v >= 0.3 ? '있다' : '드물다'].push(core.SEA_LABEL_KO[k]);
  }
  return Object.entries(groups).filter(([, a]) => a.length).map(([g, a]) => `${a.join(' · ')} ${g}`).join(' / ');
};

// 246차 — 어종 「선호 미끼」(BaitCategory 키)를 사람 말로. 구 판은 sandworm · prawn 같은 키를 그대로 찍었다(R1).
const BAIT_CATEGORY_KO = {
  earthworm: '지렁이', sandworm: '갯지렁이', squid: '오징어 조각', mussel: '홍합', barnacle: '거북손', crab: '게',
  prawn: '새우', fish_strip: '생선 살점', artificial_lure: '루어', artificial_worm: '인조 웜', ground_bait: '집어제',
  dry_ground_bait: '건식 집어제', wet_ground_bait: '습식 집어제', krill_frozen: '냉동 크릴', boiled_barley: '보리 압맥',
  corn: '옥수수', live_fish: '살아 있는 작은 고기', chilled_fish_strip: '선어 조각', organic_liquid_attractant: '내장 액기스', bread: '빵',
};
const speciesList = [];
for (const f of core.FISH_DATABASE) {
  const group = CEPH_FISH.has(f.id) ? 'cephalopod' : 'fish';
  speciesList.push({
    id: f.id, group, subgroup: group === 'cephalopod' ? '팔완·십완류' : '경골어류',
    name: f.nameKo, nameEn: f.nameEn, scientific: f.scientificName,
    ...pickImgs(fishImgs(f.id)),
    desc: f.description ?? '',
    source: '낚시',
    valuePerKg: f.sashimiValuePerKg ?? 0,
    lenCm: f.avgSizeRangeCm[1], weightG: f.avgWeightRangeG[1],   // 325차 — 위키 정렬(크기 · 무게) — 보통 크기의 큰 쪽
    rarity: RARITY_KO[f.rarity] ?? f.rarity,
    traits: [
      ['평균 체장', `${f.avgSizeRangeCm[0]}~${f.avgSizeRangeCm[1]} cm (최대 ${f.maxRecordCm} cm)`],
      ['평균 체중', weightRangeKo(f.avgWeightRangeG[0], f.avgWeightRangeG[1]) + (f.maxRecordKg ? ` (최대 ${f.maxRecordKg} kg)` : '')],
      // 323 — 해역 · 철에 따라 크기대가 갈리는 어종(참다랑어)
      ...(f.sizeGroups ?? []).map((g) => [g.labelKo, `${g.lengthCm[0]}~${g.lengthCm[1]} cm · ${g.weightKg[0]}~${g.weightKg[1]} kg`]),
      ['서식 수심', `${f.preferredDepthM[0]}~${f.preferredDepthM[1]} m`],
      ['적수온', `${f.preferredTempC[0]}~${f.preferredTempC[1]} ℃`],
      ['수층', LAYER_KO[f.swimmingLayer] ?? f.swimmingLayer ?? '—'],
      ['서식 지형', (f.habitatSpotTypes ?? []).map((s) => SPOT_KO[s] ?? s).join('·') || '—'],
      ['제철', MONTHS(f.peakSeasonMonths)],
      // 289차 — 바다 가중(`SPECIES_SEA_WEIGHT`) — 많다 · 있다 · 드물다
      ...(core.SPECIES_SEA_WEIGHT?.[f.id] ? [['사는 바다', seaLineKo(core.SPECIES_SEA_WEIGHT[f.id])]] : []),
      ['주야', f.isNocturnal ? `야행성 (야간 입질 +${f.nightBiteBonus ?? 0}%)` : '주행성'],
      ['난이도', '★'.repeat(Math.max(1, f.difficulty ?? 1))],
      ['금지 체장', f.minLegalSizeCm ? `${f.minLegalSizeCm} cm 이하 방류` : '없음'],
      // 227차 — 금어기 · 금지체중은 스폰 오라클이 정본(날짜 구간이 있으면 그쪽)
      ...fishLegalTraits(f.id),
      ['선호 미끼', (f.preferredBaits ?? []).map((b) => BAIT_CATEGORY_KO[b] ?? b).join(', ') || '—'],
    ],
  });
}
// 288차 — 허가는 사람 말로(옛 판은 `shore_hunting_advanced` 같은 id를 그대로 찍었다 — R1)
const shoreLicenseKo = (t) => (t ? core.getLicenseByType(t)?.nameKo ?? '허가 필요' : '없음');
// 288차 — 시 · 도 고시(지역 키 5). 이름 · 대표 지역(규정 판정용 지역 id)
const LEGAL_REGION_KO = { jeju: ['제주', 'jeju'], ulleung: ['울릉 · 독도', 'ulleungdo'], gyeongnam: ['경남', 'gyeongnam_geoje'], jeonnam: ['전남', 'jeonnam_yeosu'], incheon: ['인천', 'incheon'] };
const SIZE_AXIS_KO = {
  shell_length: '각장', shell_height: '각고', shell_width: '각폭', carapace_width: '갑폭', carapace_length: '두흉갑장',
  test_diameter: '껍데기 지름', body_length: '몸길이', total_length: '전장', mantle_length: '몸통 길이',
};
const regionalRulesKo = (s) => Object.keys(s.regional ?? {}).map((k) => {
  const [label, rid] = LEGAL_REGION_KO[k] ?? [k, k];
  const r = core.resolveLegal(s, rid);
  const parts = [r.closedSeasons.length ? `금어기 ${core.formatSeasons(r.closedSeasons)}` : '금어기 없음'];
  if (r.minLegalSizeCm) parts.push(`${r.minLegalSizeCm} cm 이하 방류`);
  return `${label} — ${parts.join(' · ')}`;
}).join(' / ');
/** 314차 — 산자락 산나물(채집) — 「농작물」 탭 「산나물」 갈래. 텃밭 작물 카드와 서로 잇는다(`cropId` · 작물의 `wildId`) */
const wildGreens = [];
for (const s of core.SHORE_CREATURE_DATABASE) {
  const [group, subgroup] = s.category === 'wild_green' ? ['wild', '산나물'] : (SHORE_GROUP[s.category] ?? ['other', s.category]);
  // 170차 — 같은 생물이 어종 DB와 채집 DB에 둘 다 있으면(돌문어) **카드를 두 장 만들지 않는다**.
  //   학명으로 붙여 잡는 방법만 한 줄 덧붙인다 — 사용자 지적 "두족류 분류에서 '문어'는 없애고,
  //   해루질 가능한 문어는 돌문어야".
  const dup = speciesList.find((x) => x.scientific && x.scientific === s.scientificName);
  if (dup) {
    dup.source = `${dup.source} · 채집 (해루질)`;
    for (const t of [['채집 시간대', s.discoveryTime === 'night' ? '야간' : s.discoveryTime === 'day' ? '주간' : '주·야간'],
                     ['채집 허가', shoreLicenseKo(s.requiredLicense)]]) {
      if (!dup.traits.some((x) => x[0] === t[0])) dup.traits.push(t);
    }
    continue;
  }
  const wildHow = s.category === 'wild_green' ? core.forageBehaviorOf(s) : null;
  (wildHow ? wildGreens : speciesList).push({
    id: s.id, group, subgroup,
    ...(wildHow ? {
      how: wildHow, howLabel: BEHAVIOR_KO[wildHow] ?? '산나물',
      months: core.monthRangeKo([1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].filter((m) => !(s.absentMonths ?? []).includes(m))),
      harvestItemId: s.harvestItemId ?? null, cropId: null,
    } : {}),
    name: s.nameKo, nameEn: s.nameEn, scientific: s.scientificName,
    // 299차 — 산나물은 작물 초상 · 311차 — 쑥(약초)은 작물이 아니라 약초 아이템 그림(`art_herb`)
    ...pickImgs(imgOf(`forage_${s.id}`) ? [{ src: imgOf(`forage_${s.id}`), label: '' }] : s.harvestItemId && imgOf(`px:${s.harvestItemId}`) ? [{ src: imgOf(`px:${s.harvestItemId}`), label: '' }]
      : s.harvestItemId === 'inv_mat_herb' && imgOf('art_herb') ? [{ src: imgOf('art_herb'), label: '' }] : []),
    desc: s.description ?? '',
    source: s.category === 'wild_green' ? '채집 (산자락 — 산나물)' : '채집 (해루질)',
    valuePerKg: s.marketValuePerKg ?? 0,
    ...(s.size ? { lenCm: s.size.maxCm } : {}),   // 325차 — 위키 정렬(크기)
    rarity: '—',
    traits: [
      ['서식', s.habitatDesc ?? '—'],
      ['서식 지형', (s.habitatSpotTypes ?? []).map((t) => SPOT_KO[t] ?? t).join('·') || '—'],
      ['채집 시간대', s.discoveryTime === 'night' ? '야간' : s.discoveryTime === 'day' ? '주간' : '주·야간'],
      ['조명 요건', s.minLampLumens ? `헤드랜턴 ${s.minLampLumens} lm 이상` : '불필요'],
      ['금지 체장', s.minLegalSizeCm ? `${s.minLegalSizeCm} cm 이하 방류` : '없음'],
      // 288차 — 종마다 재는 축 · 크기 분포(그림도 잡은 크기대로 커지고 작아진다)
      ...(s.size ? [['크기', `${SIZE_AXIS_KO[s.size.axis] ?? '크기'} ${s.size.minCm}~${s.size.maxCm} cm (보통 ${s.size.meanCm} cm)`]] : []),
      ['일일 채취 한도', s.dailyLimitG ? `${(s.dailyLimitG / 1000).toFixed(1)} kg` : '없음'],
      // 227차 — 날짜 단위 금어기(국가 기본) · 288차 — 시 · 도 고시 전부(제주 · 울릉 · 경남 · 전남 · 인천)
      ['금어기', core.formatSeasons(core.resolveLegal(s).closedSeasons) || '없음'],
      ...(Object.keys(s.regional ?? {}).length ? [['지역 규정', regionalRulesKo(s)]] : []),
      ['필요 허가', shoreLicenseKo(s.requiredLicense)],
      ['미끼 활용', s.canBeUsedAsBait ? '가능' : '불가'],
      ['사는 모양', BEHAVIOR_KO[core.forageBehaviorOf(s)] ?? '—'],
      ...(s.regions ? [['나는 고장', s.regions.map((r) => core.getRegionById?.(r)?.shortNameKo ?? r).join(' · ')]] : []),   // 299차
      ...(s.harvestItemId ? [['거두면', s.harvestItemId === 'inv_mat_herb' ? '약초(제작 재료) — 약국에서 파는 것과 같은 물건 · 상비약 · 쑥 모기향' : '텃밭 수확물과 같은 묶음 — 그 고장 특산이면 산지 봉인']] : []),   // 311차
      ['들어가는 곳', (s.spotKinds ?? []).includes('shallows') ? ((s.spotKinds ?? []).length === 1 ? '얕은 물(장화)만' : '뭍 · 얕은 물(장화)') : '뭍(갯바위 · 안벽)'],
      ['동해(속초)', (s.eastSeaWeight ?? 1) <= 0 ? '살지 않는다' : (s.eastSeaWeight ?? 1) < 0.5 ? '드물다' : '있다'],
      ['여름잠 · 안 보이는 달', s.absentMonths?.length ? MONTHS(s.absentMonths) : '없음'],
    ],
  });
}
for (const n of core.MARINE_NUISANCES) {
  speciesList.push({
    id: n.id, group: 'other', subgroup: n.kind === 'jellyfish' ? '자포동물' : '극피동물',
    name: n.nameKo, nameEn: n.nameEn, scientific: n.scientificName,
    ...pickImgs(imgOf(`nuisance_${n.id}`) ? [{ src: imgOf(`nuisance_${n.id}`), label: '' }] : []),
    desc: n.descKo ?? '',
    source: '과증식 구제',
    valuePerKg: n.cullPricePerKg ?? 0, rarity: '—',
    lenCm: n.sizeRangeCm[1], weightG: Math.round(n.weightRangeKg[1] * 1000),   // 325차 — 위키 정렬
    traits: [
      ['서식', n.habitatKo ?? '—'],
      ['크기', `${n.sizeRangeCm[0]}~${n.sizeRangeCm[1]} cm · ${n.weightRangeKg[0]}~${n.weightRangeKg[1]} kg`],
      ['과증식 시기', `${MONTHS(n.bloomMonths)} (최성기 ${MONTHS(n.peakMonths)})`],
      ['구별점', (n.markKo ?? '—').replace(/\*\*/g, '')],
      ['피해', n.damageKo ?? '—'],
      ['수거 방식', n.harvest === 'snag' ? '훌치기' : '맨손 채집'],
      ['독성', n.venom >= 3 ? '강함 — 접촉 금지' : n.venom >= 2 ? '있음' : '약함'],
      ['식용', n.edible ? '가능' : '불가 (구제 수매만)'],
    ],
  });
}

// ─────────────────────────────────────────────
// 아이템 — 대분류 × 소분류
// ─────────────────────────────────────────────
const ITEM_CATEGORY_KO = {
  gear: '장비', tackle: '낚시용품', lure: '루어', consumable: '소모품',
  food: '음식', etc: '기타', quest: '할 일 물품',
};
/**
 * 255차 — 아이템을 쓰임새 「선반」 탭으로 나눈다. 사용자 「다 섞여 있어서 헷갈려 … 아이템 '전체'에 포함시킨 후 '기타'로
 *  구분하지 말고, 별도의 탭으로 관리」. 대분류(category)는 게임 가방 분류라 그대로 두고 위키에서만 다시 묶는다.
 *  농산물 · 씨앗 · 모종 · 농사 도구는 「농사」 탭(`farm`)으로 간다. 규칙에 안 걸리는 물건은 「생활 · 도구 › 그 밖의 물건」 + 경고.
 */
const ITEM_SHELVES = [
  { id: 'gear', label: '낚시 장비', note: '낚싯대 · 릴 · 옷 · 가방부터 줄 · 채비 · 미끼 · 루어 · 통발까지, 바다에 들고 나가는 물건입니다.', groups: [
    { id: 'rod', label: '낚싯대 · 릴 · 손도구', test: (c, s) => c === 'gear' && ['손도구', '릴'].includes(s) },
    { id: 'wear', label: '옷 · 가방', test: (c) => c === 'gear' },
    { id: 'line', label: '줄', test: (c, s) => c === 'tackle' && /스풀/.test(s) },
    { id: 'rig', label: '채비 · 바늘', test: (c, s) => c === 'tackle' && ['채비 부속', '바늘/훅'].includes(s) },
    { id: 'bait', label: '미끼 · 밑밥', test: (c, s) => (c === 'tackle' && /미끼/.test(s)) || (c === 'consumable' && s === '집어제/밑밥') },
    { id: 'lure', label: '루어', test: (c, s) => c === 'lure' || (c === 'tackle' && s === '루어') },
    { id: 'trap', label: '통발 · 해루질 · 받침', test: (c, s) => c === 'etc' && ['통발', '해루질 도구', '낚시도구'].includes(s) },
    { id: 'care', label: '장비 관리 · 보냉', test: (c, s) => c === 'consumable' && ['스프레이/오일', '장비 수리', '보냉'].includes(s) },
  ] },
  { id: 'food', label: '먹을거리', note: '상점에서 사는 식자재 · 양념 · 파는 음식과 잡은 고기입니다. 텃밭에서 거둔 농산물은 「농작물」 탭에 있습니다.', groups: [
    { id: 'ing', label: '식자재', test: (c, s) => c === 'food' && s === '식자재' },
    { id: 'season', label: '양념', test: (c, s) => c === 'consumable' && ['양념', '조미/손질'].includes(s) },
    { id: 'meal', label: '파는 음식', test: (c, s) => c === 'food' && ['가공품', '보양식'].includes(s) },
    { id: 'catch', label: '어획물 · 회', test: (c, s) => c === 'food' && ['어획물', '요리(회)'].includes(s) },
  ] },
  { id: 'life', label: '생활 · 도구', note: '부엌 살림 · 약 · 제작 재료 · 도면처럼 바다 밖 생활에 쓰는 물건입니다.', groups: [
    { id: 'cook', label: '조리도구 · 식기', test: (c, s) => (c === 'etc' && ['조리도구', '식기', '화구'].includes(s)) || (c === 'consumable' && s === '연료') },
    { id: 'aid', label: '약 · 구급품', test: (c, s) => c === 'consumable' && ['의약품', '구급품', '야간 대비'].includes(s) },
    { id: 'craft', label: '재료 · 도면', test: (c, s) => c === 'etc' && ['재료', '도면'].includes(s) },
    { id: 'quest', label: '할 일 물품', test: (c) => c === 'quest' },
    { id: 'misc', label: '그 밖의 물건', test: () => true },
  ] },
  { id: 'home', label: '설치 · 가구', note: '마당 · 집 안에 내려놓아 쓰는 물건입니다. 가구는 집으로 배달되어 「넣어 둔 가구」 칸에 들어갑니다.', groups: [
    { id: 'place', label: '설치하는 것', test: (c, s) => c === 'etc' && s === '설치형' },
    { id: 'furn', label: '가구', test: (c, s) => c === 'etc' && s === '가구' },
  ] },
];
const FARM_SUBS = { '농산물': 'produce', '농산물 조각': 'produce', '밭 부산물': 'produce', '갈무리': 'produce', '씨앗 · 모종': 'start', '농사 도구': 'tool' };   // 285차 갈무리(말린 시래기 · 장아찌 …)도 농산물 갈래 · 284차 — 밭 부산물(깻대 · 깻묵 …)도 농산물 갈래(하위 「밭 부산물」)
/** 아이템 → [선반, 선반 안 갈래] */
function itemShelf(it) {
  const c = it.category, s = it.subCategory || '기타';
  if (FARM_SUBS[s]) return ['farm', FARM_SUBS[s]];
  if (it.id.startsWith('farm_')) return ['farm', 'tool'];
  for (const sh of ITEM_SHELVES) {
    if (sh.id === 'life') continue;          // 「그 밖의 물건」이 모두 받으므로 맨 끝에 본다
    const g = sh.groups.find((x) => x.test(c, s));
    if (g) return [sh.id, g.id];
  }
  const life = ITEM_SHELVES.find((x) => x.id === 'life');
  const g = life.groups.find((x) => x.test(c, s));
  if (g.id === 'misc' && !['증서', '잡동사니', '탈것'].includes(s)) console.warn(`[위키] 선반 규칙에 없는 아이템 — 그 밖의 물건으로: ${it.id} (${c} · ${s})`);
  return ['life', g.id];
}
const items = itemCatalog.map((it) => ({
  id: it.id, name: it.name,
  weightG: Math.round(itemWeightG(it.tpl ?? {}, it)),   // 325차 — 위키 정렬(무게순)에 쓰는 숫자
  group: it.category, groupLabel: ITEM_CATEGORY_KO[it.category] ?? it.category,
  shelf: itemShelf(it)[0], shelfGroup: itemShelf(it)[1],
  sub: it.subCategory || '기타',
  price: it.basePrice ?? 0,
  desc: it.desc ?? '',
  soldAt: it.soldAt ?? [],
  pack: it.pack ?? null,   // 272차 — 묶음 판매: { qty, price }(basePrice는 한 개 값)
  seed: !!it.isSeed,
  img: imgOf(it.imgKey) ?? imgOf(it.iconTexture),   // 255차 — 게임과 같은 그림 고르기(`dump_wiki_items.mjs` imgKey)
  spec: itemSpec(it.tpl ?? {}, it),
}));
// 282차 — 그림 없는 아이템 경고. 그림 목록(manifest)이 새로 쓰이며 작물 키가 빠져 채소 323개가 그림 없이 나간 적이 있다(272 ~ 282).
{
  const bare = items.filter((x) => !x.img);
  if (bare.length) {
    const by = {};
    for (const x of bare) by[x.groupLabel] = (by[x.groupLabel] ?? 0) + 1;
    console.warn(`[위키] 그림 없는 아이템 ${bare.length}개 — ${Object.entries(by).map(([k, n]) => `${k} ${n}`).join(' · ')} (예: ${bare.slice(0, 5).map((x) => x.id).join(', ')})`);
    if (bare.some((x) => x.id.startsWith('crop_'))) console.warn('[위키] ⚠ 작물 그림이 빠졌다 — `node tools/wiki_crop_img.cjs`를 먼저 돌린다');
  }
}

/** 템플릿에 실린 제원을 사람이 읽는 줄로 (없는 필드는 싣지 않는다) */
/** 324 · 325차 — 한 개 무게(g). 게임과 같은 함수(core `itemUnitWeightG`)로 센다 — 제원 줄과 위키 정렬이 같은 값을 쓴다 */
function itemWeightG(t, it) {
  return core.itemUnitWeightG({ ...t, id: it.id ?? '', name: it.name ?? '', category: it.category ?? '', subCategory: it.subCategory ?? '', qty: 1, basePrice: it.basePrice });
}

function itemSpec(t, it = {}) {
  const out = [];
  const push = (k, v) => { if (v !== undefined && v !== null && v !== '') out.push([k, String(v)]); };
  // 209차 — 낚싯대 · 릴 제원(core 제원표 · id 조회 → 이름 추정)
  if (t.tool === 'rod') {
    const sp = core.rodSpecFor(it.id ?? '', it.name ?? '', it.basePrice ?? 12000);
    push('용도', core.ROD_USE_LABEL[sp.use].ko);
    push('길이', `${sp.lengthM.toFixed(2)} m · ${sp.pieces}절${sp.telescopic ? ' 뽑기식' : ' 꽂기식'}`);
    push('호수 · 파워', sp.grade);
    push('적합 원줄', `${sp.lineBasis === 'pe' ? 'PE ' : ''}${sp.lineNo[0]}~${sp.lineNo[1]} 호`);
    push('적합 채비 무게', `${sp.loadG[0]}~${sp.loadG[1]} g`);
    push('견디는 하중', `${sp.powerKg} kg`);
    push('릴', sp.reel === 'bait' ? '양축릴 · 베이트릴' : '스피닝릴');
    // 324 — 만든 곳 · 내구도(던질 수 있는 횟수 — 값과 만든 곳의 내구도 배수로 정해진다)
    push('만든 곳', sp.brand);
    push('내구도', `${core.rodMaxCasts(it.basePrice ?? 12000, sp.durabilityMult)} 회`);
  }
  if (it.subCategory === '릴') {
    const rs = core.reelSpecFor(it.id ?? '', it.name ?? '');
    push('종류', rs.leverDrag ? '레버 드랙 릴(양축)' : rs.kind === 'bait' ? (rs.size >= 350 ? '양축릴' : `베이트릴 ${rs.size}`) : `스피닝릴 ${rs.size}번`);
    push('최대 드랙', `${rs.maxDragKg} kg`);
    push('기어비', `${rs.gearRatio} : 1`);
    push('한 바퀴 감기', `${Math.round(core.reelCmPerTurn(rs))} cm`);
    // 324 — 권사량(큰 릴은 굵은 줄 기준) · 만든 곳 · 내구도
    {
      const no = rs.lineCapM >= 3000 ? 50 : rs.lineCapM >= 1500 ? 12 : rs.lineCapM >= 1000 ? 20 : rs.lineCapM >= 700 ? 8 : rs.lineCapM >= 500 ? 5 : rs.lineCapM >= 400 ? 4 : 3;
      push('권사량', `${no}호 ${core.reelLineCapacityM(rs, no)} m`);
    }
    push('만든 곳', rs.brand);
    push('내구도', `${core.rodMaxCasts(it.basePrice ?? 8000, rs.durabilityMult)} 회`);
  }
  push('착용 부위', t.equipSlot);
  push('손 도구', t.tool === 'rod' ? '낚싯대' : t.tool === 'net' ? '뜰채' : t.tool === 'knife' ? '회칼' : undefined);
  push('원줄 재질', { nylon: '나일론', fluorocarbon: '카본', pe_braid: 'PE 합사', monofilament: '모노필라멘트' }[t.lineMaterial]);
  push('호수', t.lineNo ? `${t.lineNo} 호` : undefined);
  push('줄 길이', t.lineLengthM ? `${t.lineLengthM} m` : undefined);
  push('직경', t.lineDiameterMm ? `${t.lineDiameterMm} mm` : undefined);
  push('강도', t.lineStrengthLb ? `${t.lineStrengthLb} lb` : undefined);
  push('찌 부력', t.floatBuoyG !== undefined ? `${t.floatBuoyG > 0 ? '+' : ''}${t.floatBuoyG} g 상당` : undefined);
  push('봉돌 무게', t.sinkerWeightG ? `${t.sinkerWeightG} g` : undefined);
  push('밑밥 종류', { powder: '파우더', krill: '크릴', grain: '곡물' }[t.chumKind]);
  push('가방 확장', t.bagSlots ? `+${t.bagSlots} 칸` : undefined);
  push('설치물', t.placeKey ? '설치 가능' : undefined);
  push('신선도', { live: '활어', fresh: '신선', frozen: '냉동', chilled: '냉장' }[t.condition]);
  push('귀속', t.bound ? '판매·양도 불가' : undefined);
  // 324 — 무게(가방 무게 · 과적). 게임과 같은 함수(core `itemUnitWeightG`)로 센다
  {
    const g = itemWeightG(t, it);
    push('무게', g > 0 ? core.carryWeightText(g) : '짐으로 치지 않는다');   // 0 = 자전거(타고 다닌다)
  }
  return out;
}

// ─────────────────────────────────────────────
// 규칙 — 채비·미끼·무리 걸림 (192~195차). 숫자는 전부 core 상수에서 읽는다.
//   hidden = 게임 화면에는 드러나지 않는 규칙(「모르게」) — 위키에서만 확인한다.
// ─────────────────────────────────────────────
const pct = (x) => `${+(x * 100).toFixed(2)}%`;
const fishKo = (id) => core.getFishById?.(id)?.nameKo
  ?? core.ORACLE_FISH_DB.find((s) => s.speciesId === id)?.nameKo ?? id;
// 미끼 종류 이름(표시용 라벨 — 수치 아님)
const BAIT_KO = {
  worm_king: '혼무시·참갯지렁이', worm_blue: '청갯지렁이', krill: '크릴', fishcut: '생선·오징어살',
  bread: '빵·떡밥', corn: '옥수수', crab: '게·소라', urchin: '성게', shellfish: '조개·개불',
  livefish: '살아 있는 작은 고기', lure: '루어', slater: '갯강구', earthworm: '땅지렁이',
};
const monthsKo = (ms) => (ms?.length ? ms.join('·') + '월' : '—');
const bestBaitOf = (id) => {
  const pref = core.ORACLE_FISH_DB.find((s) => s.speciesId === id)?.baitPreference ?? {};
  const top = Object.entries(pref).sort((a, b) => b[1] - a[1])[0];
  return top ? (BAIT_KO[top[0]] ?? top[0]) : '—';
};
const dbl = core.SKILL_DATABASE.find((k) => k.id === 'fish_double_bait');
const rules = [
  {
    id: 'rig_tree', round: 192, hidden: false, title: '채비 모딩 트리',
    lede: '원줄 한 칸에서 시작해, 고른 부품에 따라 오른쪽으로 다음 칸이 열린다. 앞 칸을 바꾸면 그 뒤에 달렸던 칸은 전부 풀린다.',
    rows: [
      ['매듭', '직결 / 도래 중 하나'],
      ['부력찌', '찌 세트를 고른 경우에만 필수 — 원투·구멍치기는 찌 없이 완성'],
      ...core.KIT_ORDER.map((k) => {
        const d = core.KIT_DEFS[k];
        const rec = d.recommendedBaits?.length ? ` · 권장 미끼: ${d.recommendedBaits.map((b) => BAIT_KO[b] ?? b).join(', ')}` : '';
        return [d.label, d.desc + rec];
      }),
      ['카드 채비', `열기 카드 채비(빨간 깃 · 미끼를 끼운다 · 가지 간격 0.3m) / 전갱이 카드 채비(녹색 반짝이 깃 · 미끼 없이도 · 간격 0.5m) — 각 ${core.CARD_HOOKS_MIN}~${core.CARD_HOOKS_MAX}단 · 대상 어종 가중 +${pct(core.CARD_TARGET_BIAS)}`],
      ['비권장 미끼', `세트가 정한 권장 미끼가 아니면 대상어종 확률 ${Math.round(core.OFF_RECOMMENDED_BIAS * 100)}% (「권장되는 채비 유형이 아닙니다」)`],
    ],
  },
  {
    id: 'multi_bait', round: 193, hidden: false, title: '미끼 여러 개',
    lede: '바늘마다 다른 미끼를 끼울 수 있다. 미끼가 하나라도 있으면 채비가 완성되고, 고정한 뒤에도 미끼 칸만은 바꿀 수 있다.',
    rows: [
      ['추가 바늘', `미끼 단 바늘이 하나 늘 때마다 입질 +${pct(core.MULTI_BAIT_BONUS)}`],
      ['같은 미끼 연속', `이웃한 바늘에 같은 미끼가 이어지면 +${pct(core.SAME_BAIT_SYNERGY)} (한 번만)`],
      ['카드 채비 상한', `미끼로 오르는 몫 합계 최대 +${pct(core.CARD_RIG_BITE_BONUS_MAX)}`],
      ['소모', '입질이 오면 문 바늘의 미끼만 줄어든다 — 남은 미끼가 있으면 그 바늘에 다시 꿰어져 있다'],
    ],
  },
  {
    id: 'double_bait', round: 194, hidden: false, title: dbl ? `스킬 「${dbl.nameKo}」` : '한 바늘에 두 미끼',
    lede: dbl?.descKo ?? '',
    rows: [
      ['효과', `켠 바늘마다 입질 +${pct(core.DOUBLE_BAIT_BONUS)} · 합계 최대 +${pct(core.DOUBLE_BAIT_MAX)}`],
      ['비용', `스킬 포인트 ${dbl?.costPerRank ?? 1} · 던질 때마다 그 바늘 미끼 2개 소모`],
      ['예', '같은 미끼 세 바늘 + 전부 두 미끼 = 미끼 수 +4% · 연속 +1% · 두 미끼 +2% = +7%'],
    ],
  },
  {
    id: 'flasher', round: 193, hidden: false, title: '전갱이 카드 채비 — 미끼 없이',
    lede: '녹색 반짝이 깃이 달린 전갱이 카드 채비는 미끼가 없어도 고정·캐스팅된다.',
    rows: [
      ['대상', `${fishKo(core.FLASHER_TARGET_SPECIES)}만`],
      ['입질', `미끼를 끼웠을 때의 ${pct(core.FLASHER_ONLY_BITE_MULT)}`],
    ],
  },
  {
    id: 'school', round: 195, hidden: true, title: '무리 걸림 — 한 번에 두세 마리',
    lede: '떼로 다니는 어종이 제철이고 입질 확률이 높을 때, 한 번의 입질에 여러 바늘이 함께 물린다. 몇 마리인지는 물 밖으로 올리기 전까지 보이지 않는다.',
    rows: [
      ...core.SCHOOL_HOOKUP_SPECIES.map((id) => [fishKo(id),
        `제철 ${monthsKo(core.getFishById?.(id)?.peakSeasonMonths)} · 가장 잘 무는 미끼: ${bestBaitOf(id)}`]),
      ['입질 확률 조건', `그 어종의 입질 확률 ${pct(core.SCHOOL_MIN_BITE_CHANCE)} 이상 — 지금 수심층·지형·미끼·물때·낮밤이 그 어종이 가장 잘 무는 조건에 얼마나 가까운가`],
      ['두 마리', `${pct(core.SCHOOL_DOUBLE_CHANCE)} — 미끼 단 바늘 2개 이상`],
      ['세 마리', `${pct(core.SCHOOL_TRIPLE_CHANCE)} — 미끼 단 바늘 3개 이상 (전갱이는 반짝이 빈 바늘도 센다)`],
      ['파이트', `두 마리 ×${core.SCHOOL_FIGHT_MULT[2]} · 세 마리 ×${core.SCHOOL_FIGHT_MULT[3]} (힘·무게·체력) — 화면 표시 없음, 손맛으로만`],
      ['채비', `루어(하드·소프트) ×${core.SCHOOL_KIT_MULT.lure_hard} — 걸리지 않음 · 타이라바(바늘 2개) ×${core.SCHOOL_KIT_MULT.tairaba} — 두 마리 ${pct((core.SCHOOL_DOUBLE_CHANCE + core.SCHOOL_TRIPLE_CHANCE) * core.SCHOOL_KIT_MULT.tairaba)}·세 마리 없음 · 그 밖 ×1`],
      ['낚은 뒤', '결정 창 물고기 옆에 노란 x2 / x3 · 보관·방생은 함께 올라온 전부에 한 번에 · 쿨러 자리가 모자라면 「쿨러 정리」 창'],
    ],
  },
  {
    id: 'landing_drop', round: 196, hidden: true, title: '들어뽕 — 물 밖으로 올리다 바늘이 빠진다',
    lede: '파이트를 이겨 고기를 띄워도, 물 밖으로 들어 올리는 순간 바늘이 빠질 수 있다. 낚시 성공 창 위에 「바늘이 빠져버렸습니다!」 알림이 한 장 더 뜬다. 빠진 고기는 기록에 남지 않는다.',
    rows: [
      ['기준(발판 2m 이하 · 40cm 미만)', `한 마리 ${pct(core.LANDING_DROP_BASE[1])} · 두 마리 중 하나 ${pct(core.LANDING_DROP_BASE[2])} · 세 마리 중 하나 ${pct(core.LANDING_DROP_BASE[3])}`],
      ['입이 약한 어종', Object.entries(core.WEAK_MOUTH_ADD).map(([id, v]) => `${fishKo(id)} +${pct(v)}p`).join(' · ') + ' — 모든 경우'],
      ['최대 빠지는 수', '한 마리 — 둘 다·셋 중 둘은 없다'],
      ['발판 높이', Object.entries(core.FOOTING_LIFT_M).map(([k, m]) => `${core.FOOTING_LABEL[k]} ${m}m`).join(' · ') + ' (간조면 높아지고 만조면 낮아진다)'],
      ['높은 발판', `${core.LIFT_FREE_M}m를 넘는 1m마다 +${pct(core.LIFT_ADD_PER_M)}p × (1 + 무게kg, 최대 ${core.LIFT_WEIGHT_MULT_MAX}배)`],
      ['테트라포드', `블록에 부딪힌다 +${pct(core.TETRAPOD_ADD)}p (구멍치기 포함)`],
      ['해변', `들지 않고 끌어 올린다 — 기준값 ×${core.BEACH_MULT}`],
      ['큰 고기', `${core.BIG_FISH_CM}cm 이상 +${pct(core.BIG_FISH_ADD)}p, 넘는 1cm마다 +${pct(core.BIG_FISH_ADD_PER_CM)}p · 최대 +${pct(core.BIG_FISH_ADD_MAX)}p`],
      ['뜰채', `낚싯대 반대 손에 들면 0 — 자루가 발판 높이 + ${core.NET_DIP_MARGIN_M}m에 닿아야 한다(3m · 5m · 7m) · 테트라포드 구멍에서는 쓸 수 없다`],
      ['상한', pct(core.LANDING_DROP_MAX)],
      ['예', `방파제 상판에서 55cm 참돔(2.6kg)을 뜰채 없이 = ${pct(core.landingDropOdds({ footing: 'breakwater_top', netReachM: null, fish: [{ speciesId: 'red_seabream', lengthCm: 55, weightG: 2600 }] }).chance)} · 5m 뜰채 = 0%`],
    ],
  },
  {
    id: 'cooler_swap', round: 196, hidden: false, title: '쿨러 정리',
    lede: '쿨러가 차서 방금 낚은 고기가 다 들어가지 않으면 결정 창 대신 정리 창이 열린다.',
    rows: [
      ['방금 낚은 고기', '누르면 「놓아줌」으로 바뀐다'],
      ['쿨러 3x3', '쿨러에 있던 고기를 눌러 놓아주면 그만큼 자리가 생긴다'],
      ['정리하고 넣기', '고른 대로 바꿔 넣는다 — 넣을 고기 ≤ 빈 자리일 때만'],
      ['들어가는 만큼만 넣기', '빈 자리만큼 무거운 고기부터 넣고 나머지는 놓아준다'],
    ],
  },
  {
    id: 'market', round: 196, hidden: true, title: '시세 하락과 가게 수요',
    lede: '같은 가게에 같은 고기를 많이 팔면 값이 내려간다. 상점을 열면 인벤토리 어획물 칸 오른쪽 위에 그 가게의 화살표가 뜬다.',
    rows: [
      ['세는 것', '판 마릿수(잡은 수 아님) · 판매처(지점)마다 따로'],
      ['회복', `반감기 ${core.SAT_HALF_LIFE_MS / 3600000}시간 — 하루 뒤 1/16만 남는다(자정에 한꺼번에 풀리지 않는다)`],
      ['기준 마릿수', 'kg당 평년 단가 1.2만 원 이하 15마리 · 2.5만 원 미만 10마리 · 4만 원 미만 7마리 · 그 이상 5마리 — 기준 마릿수째부터 하락'],
      ['하락', `한 마리당 −${pct(core.SAT_STEP)} · 최대 −${pct(core.SAT_MAX_CUT)}`],
      ['완화', `활어 ×${core.SAT_LIVE_SOFTEN} · 대물(평균의 1.6배 이상) ×${core.SAT_BIG_SOFTEN} — 둘 다면 ×${core.SAT_LIVE_SOFTEN * core.SAT_BIG_SOFTEN}`],
      ['가게 수요', `지점·어종·날짜마다 찾음(20%) +${pct(core.BRANCH_PREF_PCT)} · 보통(60%) · 덜 찾음(20%) −${pct(core.BRANCH_PREF_PCT)}`],
      ['시세', `그날 경락가 ÷ 평년 단가 ≥ ${core.PRICE_HIGH} 높음 · ≤ ${core.PRICE_LOW} 낮음`],
      ['화살표', '수요(포화가 시작되면 한 단계 내림) + 시세 = +2 파랑 위 · +1 초록 오른쪽 위 · 0 노랑 가로줄 · −1 주황 오른쪽 아래 · −2 빨강 아래'],
      ['위판(경매)', '영향 없음 — 위판은 로트마다 중매인 호가로 값이 서고, 낚싯대 어획은 위판할 수 없다'],
    ],
  },
  {
    id: 'snag', round: 206, hidden: false, title: '밑걸림과 채비 손실',
    lede: '여 위로 채비를 끌면 바닥에 걸린다. 걸리면 대를 크게 흔들거나 줄을 늦춰 빼 보고, 안 되면 당겨 끊는다 — 무엇을 잃는지는 줄의 가장 약한 곳이 정한다.',
    rows: [
      ['언제 걸리나', '채비가 여 위를 끌려 움직일 때만 — 감아 올 때 · 물살에 흘릴 때 · 봉돌이 구를 때. 바닥에 멈춘 봉돌은 걸리지 않는다(207차)'],
      ['얼마나', `여 위를 1m 끌 때 ${(core.TUNING.snag.dragHazardPerM * 100).toFixed(0)}% 남짓 × 자리 · 강수 · 구멍치기 배율 — 여 7m를 끌고 오면 약 ${Math.round((1 - Math.exp(-core.TUNING.snag.dragHazardPerM * 7)) * 100)}%`],
      ['닿는 높이', `봉돌 ${core.TUNING.snag.sinkerReachM}m · 루어 ${core.TUNING.snag.lureReachM}m · 찌 목줄 ${core.TUNING.snag.floatReachBaseM}m + 물살 × ${core.TUNING.snag.floatReachFlowM}m(속조류에 날린다) — 이보다 높이 떠 있으면 걸리지 않는다`],
      ['봉돌이 구를 때', `물살 > ${core.TUNING.tidePhase.surfRollFlow} 이고 봉돌 < ${core.TUNING.tidePhase.surfSinkerMinG}g · 또는 파고 ≥ ${core.TUNING.snag.waveRollMinM}m 이고 봉돌 < 파고 × ${core.TUNING.snag.waveSinkerGPerM}g`],
      ['걸린 모습', '찌는 쑥 잠기지 않고 살짝 잠긴 채 거의 멈춘다(속조류에 들락날락) · 원투 · 루어는 초릿대가 휜 채 떨림이 없다 · 감아도 줄이 들어오지 않는다'],
      ['흔들어 빼기', `대를 위아래로 크게 흔든다 — 빠지면 바위 위를 끌고 나온 셈이라 줄이 긁히고, 미끼는 ${Math.round(core.TUNING.snag.shakeBaitLoss * 100)}% 뜯긴다(루어는 흠)`],
      ['걸린 줄의 장력', '가만히 들고 있으면 그대로다 — 감거나 대를 세우면 오르고(드랙까지), 대를 숙이거나 베일을 열면 풀린다(382)'],
      ['늦추고 기다리기', '베일을 열거나 대를 숙여 줄을 늦추고 기다리면 물결에 스스로 빠지기도 한다 — 잃는 것 없음'],
      ['당겨 끊기', '드랙이 미끄러질 만큼 몇 초 계속 감으면 줄이 끊어진다 — 원줄 · 매듭 · 목줄 · 바늘 매듭 가운데 가장 약한 곳(세기 × 마모 × 매듭)이 끊어지고 그 아래를 잃는다. 걸린 채 자리를 뜨면 끊고 가는 것과 같다'],
      ['바늘과 미끼', '단품 바늘은 바늘 + 미끼(목줄 중간 봉돌 · 목줄 끝 도래는 남는다) · 타이라바는 바늘 둘 다 · 묶음추 · 카드 채비는 한 벌을 버린다(바늘이 고정) · 루어는 루어'],
      ['도래 아래', `도래(직결이면 매듭) 아래 전부 — 원줄에 꿴 유동 봉돌 · 찌는 남는다 · 목줄은 ${core.TUNING.snag.leaderCutM}m만 잘린다`],
      ['통째로', `찌 · 수중찌 · 유동 봉돌 · 도래부터 아래 전부 + 원줄 ${core.TUNING.snag.mainLineCutM}m`],
      ['줄 길이', '줄은 스풀째가 아니라 쓴 길이만큼 준다 — 다 쓰면 그 스풀이 사라진다(상세 보기에 남은 m)'],
      ['다시 채비', '가방에 같은 부품이 남아 있으면 그 칸은 그대로 끼워져 있다 — 다 떨어진 칸만 빈다'],
    ],
  },
  {
    id: 'hole3d', round: 381, hidden: false, title: '구멍치기 — 블록 위 발판에서 발밑 틈으로',
    lede: '테트라포드 칸을 짧게 누르면 블록 위 발판(물 위 2m 언저리)에 서서 발 앞 틈을 내려다본다. 봉돌을 틈으로 내려 바닥을 톡톡 치다가, 물면 틈에서 바로 띄워야 한다.',
    rows: [
      ['내리기', '[R]로 베일을 열면 봉돌이 틈으로 스르르 내려가고, 바닥에 닿으면 대 끝이 「톡」 한다 — 바닥 깊이는 그 자리 해저'],
      ['고패질', '베일을 닫고 마우스를 위아래로 — 대를 세운 만큼 채비가 떴다가 다시 바닥을 친다. 톡칠 때마다 고기가 반응한다'],
      ['구멍 깊이', '물이 들수록 깊다 — 그날 조석 예보의 물높이'],
      ['처박힘', '물면 2초 안에 대를 세워 감아 1m는 띄워야 한다. 늦으면 틈으로 파고든다 — 줄을 늦추면 빠져나오기도 하고, 계속 당기면 콘크리트에 쓸려 끊어진다'],
      ['올리기', '틈에는 뜰채가 들어가지 않는다 — 다 올라오면 감아서 들어뽑기, 6kg 넘는 고기는 갸프'],
      ['출렁임', `실측 파고 1m마다 틈 물이 ${core.TUNING.hole.surgePerWaveM}m 오르내린다(많아야 ${core.TUNING.hole.surgeMaxM}m) — 줄이 당겼다 풀리고, 크게 출렁이면 물보라에 발판이 젖는다`],
      ['밤', '가진 헤드랜턴이 틈을 비춘다(밝을수록 넓게) — 없으면 어둠 속'],
      ['밑걸림', '틈 속 바닥은 블록이라 걸리기 쉽다 — 고패질로 위아래 끌린 만큼 굴린다(대를 흔들거나 늦춰 빼기 · 당기면 가장 약한 곳이 끊어짐)'],
    ],
  },
  {
    id: 'bag_sort', round: 277, hidden: false, title: '가방 정리',
    lede: '가방 아래 재화 띠 오른쪽 「정리」를 누르면 순서를 고른다. 「종류 · 이름순」은 지금 보는 탭의 물건을 비슷한 것끼리 모아 이름 순으로 놓고, 「무거운 것부터」는 짐이 무거운 물건을 앞에 놓는다.',
    rows: [
      ['무거운 것부터', '칸 하나에 든 묶음의 무게(가방 「짐」과 같은 셈)가 무거운 것부터 놓는다. 무게가 같으면 종류 · 이름순 — 과적일 때 내려놓거나 집에 둘 것을 고르기 좋다'],
      ['범위', '지금 탭만 · 칸에 있는 것만 — 착용한 장비 · 퀵슬롯 · 채비에 끼운 것은 그대로'],
      ['낚시용품', '채비를 위에서 아래로 매는 차례 — 원줄 → 목줄 → 찌 → 구슬 · 쿠션 → 봉돌(고리 · 구멍) → 좁쌀 → 묶음추 → 도래 → 바늘 · 카드 채비 → 지그헤드 · 웜 → 루어 → 타이라바 → 미끼(생 → 냉동 → 반죽 → 선어)'],
      ['장비', '손에 드는 것(낚싯대 → 릴 → 손도구) → 가방 → 머리부터 발끝까지 입는 차례'],
      ['그 밖의 탭', '자주 꺼내는 것 먼저 — 표에 없는 소분류는 뒤에 소분류 이름 순'],
      ['이름 순', '보이는 이름(영어 설정이면 영어) · 가나다 · 알파벳 · 숫자는 크기 순(2호 < 10호) · 이름이 같으면 신선한 것 → 많은 것'],
    ],
  },
  {
    id: 'road_spots', round: 277, hidden: false, title: '길가 가게 자리와 차',
    lede: '차는 사람을 모르고 지나간다. 그래서 가게 [F] 자리 · 바깥에 선 가게 사람 · 이야기 인물은 아스팔트 밖에 서고, 차는 서로의 앞길을 막지 않게 기다린다.',
    rows: [
      ['가게 [F] 자리', '문 앞이 차도면 4칸 안에서 차도 밖 칸을 찾는다(길 건너는 안 된다) — 보도 없이 차도에 붙은 건물은 차도 끝에 남을 수 있다'],
      ['가게 사람', '문 옆 · 반대쪽 · 조금 위 · 조금 멀리 중 차도 밖 — 다 차도면 세우지 않는다'],
      ['차와 주인공', '차가 지나갈 통로(앞 2칸 · 옆 1칸 안)에 들어서면 차가 선다 — 길가에 서 있으면 그냥 지나간다 · 부딪히면 체력 −20 · 그 차는 20초 선다'],
      ['차와 차', '다른 길의 차가 앞을 막으면 기다린다 · 사거리에서 서로 마주 보면 교차점에 가까운 차가 먼저 · 오래 막히면 그 차는 사라졌다 다른 곳에서 나온다'],
    ],
  },
  {
    id: 'pause_guide', round: 277, hidden: false, title: '일시정지 메뉴 · 안내 말풍선',
    lede: 'ESC는 열린 창부터 닫고, 그다음 일시정지 메뉴를 연다. 가게 · 직판장 · 마트 · 집 안에서도 밖으로 나가지 않는다 — 나가는 길은 문 매트다.',
    rows: [
      ['필드 · 가게 안', '계속하기 · 저장하기(집 침대에서만) · 환경설정 · 집으로 가기(홈타운 밖) · 타이틀 화면'],
      ['집 안', '계속하기 · 환경설정 · 타이틀 화면 — 저장은 침대'],
      ['안내 말풍선', '환경설정 「화면」 탭에서 켬 / 끔 — 창을 처음 열 때 · 물가에서 처음 캐스팅 · 구멍치기를 할 때 뜨는 말풍선과 프롤로그 코치'],
      ['끈 동안', '본 것으로 치지 않는다 — 다시 켜면 그 창을 다음에 열 때 안내가 처음부터 뜬다'],
    ],
  },
  {
    id: 'bait_box', round: 280, hidden: false, title: '미끼 갑 · 같은 물건 겹치기',
    lede: '생미끼는 갑으로, 곽크릴은 곽째 판다. 산 그대로 가방에 들어가고, 열어야 바늘에 꿴다. 같은 물건이 한 칸에 쌓일 때 신선도는 수량만큼 섞인다.',
    rows: [
      ['산 갑', '청갯지렁이 · 혼무시 1갑 · 곽크릴은 연 적 없는 그대로 가방에 들어간다 — 미끼 칸에 바로 꿰이지 않는다(불러온 세이브도 같다)'],
      ['여는 길', '가방에서 「열기」 · 「포장 뜯기」 · 또는 채비 창 미끼 칸에서 「… — 열어서 꿰기」 — 한 갑을 열어 한 마리를 바로 꿰고 나머지는 가방에 남는다'],
      ['갑 신선도', '산 때부터 시계가 간다 — 연 지렁이는 갑의 상태를 그대로 잇는다 · 상한 갑은 열어도 쓸 수 없다 · 언 곽크릴은 언 크릴이 나온다'],
      ['같은 물건 쌓기', '남은 시간을 수량으로 평균 낸 상태가 된다 — 새것을 한 마리 넣어도 상한 무더기가 새것이 되지 않고, 상한 것은 남은 시간 0으로 친다'],
      ['채비 칸 몫', '봉돌 · 바늘 · 미끼처럼 낱개로 꿰는 칸은 가진 수만큼만 — 쓰거나 팔아 모자라면 넘친 칸부터 빈다(원줄 · 목줄은 길이로 따로 센다)'],
      ['고장 난 대', '부러진 낚싯대는 손에서 내려와 빈 칸으로 — 가방이 차 있으면 잠긴 칸에 들어가 꺼낼 수 있다'],
      ['쿨러 · 살림통', '안에 담긴 것이 있으면 팔기 · 버리기 · 거래 · 집 보관이 막힌다 — 먼저 비운다'],
      ['사용하기', '먹거나 바르는 효과가 있는 것에만 뜬다 — 효과 없는 물건을 헛되이 쓰지 않는다'],
    ],
  },
  {
    id: 'talk_script', round: 286, hidden: false, title: '주고받는 대화 · 몸짓',
    lede: '대본으로 쓴 대화는 줄마다 말하는 사람이 바뀐다. 주인공도 자기 얼굴과 이름으로 말하고, 고른 말은 주인공이 실제로 하는 말로 찍힌다. 담배를 꺼내 무는 것처럼 입이나 손이 바쁜 몸짓 동안에는 대화창이 새 말을 열지 않는다. 시범은 「해녀의 딸」.',
    rows: [
      ['말하는 사람', '줄마다 초상 · 이름 · 목소리가 그 사람으로 — 주인공 줄은 내 얼굴 · 이름(우호도 막대 없음) · 사람이 바뀌면 새 쪽'],
      ['고른 말', '고르면 주인공이 그 말을 실제로 한다(고른 글보다 길 수 있다) — 그 뒤 상대의 반응이 고른 말마다 다르다'],
      ['말을 멈추는 몸짓', '담배 꺼내 불붙이기 · 빨았다 내뿜기(「후~」) · 비벼 끄기 · 물건 건네기 · 한숨 · 웃음 · 말없이 있기 — 그동안 새 말 · ▼ · 고를 말이 뜨지 않고, 지난 말은 흐려지며, 누름도 받지 않는다'],
      ['말과 함께 하는 몸짓', '끄덕이기 · 고개 젓기 · 시선 돌리기 · 바다 보기 · 올려다보기 · 들여다보기 · 받아 들기 — 그 줄이 찍히는 동안 같이 한다'],
      ['필드 연출', '대화가 열리면 두 사람이 마주 보고, 카메라가 대화창 위로 두 사람을 올린다(HUD는 접힌다) — 담배는 입가에 물린 채 끝에서 가는 연기가 오르고, 대화가 끝나거나 비벼 끄면 사라진다'],
      ['장면 속 건네받기', '대본 중에 건넨 물건 · 마음은 대화마다 한 번 — 다시 열어 같은 장면을 지나도 또 받지 않는다'],
      ['거절 = 실패', '곁가지 의뢰는 받는 자리에서 끝내 거절할 수 있다 — 실패로 닫혀 다시 오지 않고, 다음 이야기는 그대로 열린다'],
      ['일지 요약', '지나온 장면 · 고른 말마다 한두 문장이 일지(J) 편 상세에 1인칭으로 남는다'],
      ['해녀의 딸', '서귀포항에서 바람에게서 받는다(그 땅에서만) — 해솔에게 말 걸기 → 물 빠질 때 제주 물가에서 갯것 셋 → 캔 것을 어머니 부순덕께 보여 드리기 · 선수급으로 수영한다고 하면 담배 한 갑 · 바람 우호도 +0.25(여자 주인공이면 「내가 신뢰하는 여자에겐」 — 287)'],
    ],
  },
  {
    id: 'wild_greens_299', round: 299, hidden: false, title: '산나물 캐기 — 산자락에서 뜯고 캐고 꺾는다',
    lede: '봄이 오면 마을 뒤 숲과 풀밭 안쪽(길과 집에서 떨어진 산자락)에 산나물이 난다 — 곰취 · 산마늘(명이) · 눈개승마 · 부지깽이 · 어수리 · 두릅 · 곤드레 · 엄나무순. 낮에만 보이고 종마다 나는 달과 고장이 다르다. 다가가 [F]를 누르면 해루질과 같은 손놀림 놀이가 열리고, 거둔 것은 텃밭 수확물과 같은 묶음으로 들어온다 — 그 고장 특산이면 산지 봉인이 찍힌다.',
    rows: [
      ['어디서', '숲 · 풀밭 칸 가운데 둘레가 전부 풀 · 숲 · 맨땅이고 반지름 3칸 안에 길 · 집 · 포장 · 물이 없는 자리(마을 공동산). 바다 자리와 따로 성기게 난다(한 지역 24곳까지)'],
      ['여덟 가지', '곰취(4~6월 · 강원 · 울릉 · 포항 · 울산) · 산마늘(3~5월 · 울릉 · 속초) · 눈개승마(4~5월 · 울릉만) · 부지깽이(3~5월 · 울릉만) · 어수리(4~6월) · 두릅(4~5월 · 가시) · 곤드레(5~7월) · 엄나무순(4~5월 · 가시)'],
      ['필드에서', '자리에는 땅에 뿌리내린 포기가 서 있다 — 종마다 생김새가 다르다(곰취 둥근 잎 · 산마늘 넓은 두 잎 · 눈개승마 붉은 줄기 깃꼴 잎 · 부지깽이 가는 잎 떨기 · 어수리 손바닥 잎 · 두릅 가시 줄기 끝 순 · 곤드레 가시 잎 · 엄나무 가시 줄기 끝 순). 수확 묶음 그림을 올려놓지 않는다(299(2))'],
      ['놀이', '잎은 「뜯기」(줍기 판 · 풀밭 바탕) · 새순은 「꺾기」(떼기 판) · 뿌리는 「캐기」(파기 판). 두릅 · 엄나무는 맨손이면 찔린다 — 장갑'],
      ['거두면', '텃밭에서 기른 것과 같은 물건 한두 묶음(작물 초상 · 농산물 칸). 울릉 명이 · 삼나물 · 부지깽이 · 설악 곰취는 그 고장에서 뜯으면 특산 — 산지 봉인 · 값 배율 · 택배 차익 · 축제 매대'],
      ['규칙', '낮에만 · 제철 달에만 · 지역마다 나는 종이 다르다 · 거둔 자리는 하루 이틀 빈다 · 풍랑 · 너울 판정은 받지 않는다(바다가 아니다) · 허가가 필요한 산은 넣지 않았다'],
    ],
  },
  {
    id: 'regional_plot_300', round: 300, hidden: false, title: '지역 빌린 밭 — 그 고장 종묘사에서 한 구획',
    lede: '포항 · 부산 · 여수 · 태안 · 제주 · 울릉도의 종묘사 안쪽 탁자에서 밭 한 구획(네 칸)을 주 단위 사용료로 빌린다. 흙은 종묘사가 갈아 두었고 물도 종묘사가 준다. 거기서 거둔 그 고장 특산 작물(포항초 · 대저 토마토 · 구좌 당근 …)은 산지 봉인을 받는다. 1단계는 창 관리형 — 밭은 필드에 보이지 않는다.',
    rows: [
      ['빌리기', '종묘사 탁자 [F] → 확인 창 → 첫 주 사용료(3,000원)를 내고 계약. 고장마다 한 구획 · 2×2 네 칸 · 갈아 둔 흙 · 빗물통(흙이 절반 아래로 마르지 않는다)'],
      ['기르기', '같은 탁자에서 텃밭 창 — 심기 · 돌보기 · 거두기는 마당 텃밭과 같다. 멀리 가 있어도 실제 시간대로 자란다. 그 고장 특산이 되는 씨앗에는 심기 목록에 「특산」이 붙고, 칸 자세히에 「여기서 거두면 「포항초」 — 산지 봉인」'],
      ['사용료', '주 3,000원 선납. 창을 열 때마다 밀린 주를 저절로 낸다(돈이 있는 만큼). 못 내면 새로 심지 못한다(거두기 · 물 주기는 된다) — 돈을 마련해 다시 열면 바로 풀린다'],
      ['돌려주기', '심어 둔 것을 다 거둔 뒤 「밭 돌려주기」 — 남은 사용료는 돌려받지 않는다. 설비는 종묘사 것'],
      ['없는 곳', '속초(마당이 있다) · 인천(무대 없음). 울릉 나물은 산나물 캐기로 얻으므로 잠그지 않는다. 다른 종묘사 · 화원에도 탁자는 있지만 빌릴 밭은 그 고장 종묘사 하나'],
    ],
  },
  {
    id: 'codex_300', round: 300, hidden: false, title: '도감은 발견한 것만 — 실루엣 한 벌',
    lede: '도감(N)은 어종 · 해양생물 · 아이템 · 요리 · 특산 · 조과 기록 여섯 탭이다. 한 번이라도 낚거나 얻거나 만든 것만 이름과 그림이 드러나고, 아직 못 만난 것은 어느 탭이든 같은 실루엣과 짧은 힌트만 보인다.',
    rows: [
      ['드러나는 때', '어종은 낚거나 통발로 잡으면 · 갯것 · 산나물은 캐면 · 아이템은 가방에 처음 들어오면 · 요리는 직접 만들면 · 특산은 그 고장에서 얻으면'],
      ['못 만난 것', '실루엣(그림의 알파만 한 색으로) + ??? + 한 줄 힌트 — 어종은 수심 · 수층 · 야행성, 갯것은 때 · 자리(주간 · 물가 · 산자락 · 통발), 아이템은 「???에서 구매」 · 「???로 입수」, 특산은 고장 · 갈래, 요리는 「주재료 ???」'],
      ['발견한 것', '이름 · 그림 · 기록과 「11/4 · 처음 얻음」처럼 처음 만난 날. 아이템 카드를 누르면 가방 상세보기와 같은 창'],
      ['수', '오른쪽 위 「N / M」 하나 — 설명 말을 붙이지 않는다'],
    ],
  },
  {
    id: 'roads_sink_knives_prices_301', round: 301, hidden: false, title: '도로 정리 · 채비 침강 · 전갱이 · 삼치 손질 · 칼 판매처 · 생선 값 바닥',
    lede: '독도 접안시설처럼 간선 없는 짧은 길 토막과 바다 위 도로는 그리지도 차를 올리지도 않는다. 차량 수는 간선 길이로 센다. 채비는 어떤 조류에서도 떠오르지 않고, 전갱이 · 삼치는 방어류 흐름으로 손질하며, 회칼은 편의점에서도 산다. 식용 어획물은 한 마리 1,000원 밑으로 내려가지 않는다.',
    rows: [
      ['도로', '지도 안쪽의 간선 없는 짧은 길 토막(40타일 미만)과 바다 위 도로는 띠도 차도 없다. 차량 수는 지역마다 36 고정이 아니라 간선 길이로(1.5km 미만 0대 · 750m마다 1대 · 최대 36). 독도는 차 0대 · 방파제 위 아스팔트 띠 없음 — 농로 · 공사 중인 길에는 차가 다니지 않는다'],
      ['채비 침강', '루어 · 봉돌 채비가 조류를 못 뚫으면(라인각 72° 넘김) 침강이 거의 멎고 하류로 쓸릴 뿐, 떠오르지 않는다. 66° 아래로 내려와야 다시 가라앉는다. 3g 봉돌은 잔잔한 물에서 약 0.7m/s · 3호(11g) 약 1.1m/s · 20호(75g) 약 2.4m/s — 봉돌 무게는 속도를 가를 뿐이다. HUD 「라인각 N° 쓸림」'],
      ['손질', '전갱이(15cm부터) · 삼치(40cm부터)를 고등어와 같은 방어류 삼면뜨기로 손질한다. 도마 그림은 잿방어 형태'],
      ['칼', '편의점(24시간) = 막칼 · 회칼(사시미) · 생활용품점 사이소 = 보급형 야나기바(65,000원) · 장인 야나기바 + 초보 기본 채비 한 벌(목줄 2호 · 감성돔 바늘 · 고리 · 구멍봉돌 3호 · 좁쌀봉돌 · 핀 도래 · 구멍찌 0.8호) · 식자재마트(10~22시) = 막칼 · 회칼 · 장인 · 장인 단조'],
      ['생선 값', '식용 어획물은 한 마리 1,000원 밑으로 내려가지 않는다(상점에 팔 때도 — 보통 500 · 나쁨 100 · 부패 0). 꽁치 kg 단가는 원양 냉동 경락 밴드(5,000)에서 국내 생물 · 냉동 도매(8,000)로 — 25cm 꽁치 1,000원 · 45cm 약 3,000원'],
      ['참다랑어 어종군', '참다랑어는 잡어 폴백(2.2)이 아니라 전용 군 「참치류」(5.0)로 싸운다 — 방어류(5.5)와 체형은 같지만 체급이 커서 체중당 힘은 조금 낮고, 대신 오래 달린다(부분 온혈). 평균 25kg 개체가 줄에 거는 힘은 약 134kg(합사 15호급) — 가게 줄(합사 1호)로는 못 올린다. 희귀도는 우량부터'],
    ],
  },
  {
    id: 'leave_guard_332', round: 332, hidden: false, title: '진행 중에는 새로고침 · 뒤로 가기가 막힌다',
    lede: '저장은 집 침대에서만 된다. 그래서 놀다가 페이지가 다시 실리면 그날 한 일이 사라진다. 실수로 그렇게 되지 않도록, 판이 진행 중일 때는 브라우저의 새로고침 · 뒤로 가기 같은 길을 막는다.',
    rows: [
      ['새로고침', 'F5 · Ctrl+R(맥은 ⌘+R)을 눌러도 페이지가 다시 실리지 않는다. 화면 위쪽에 까닭이 잠깐 뜬다'],
      ['뒤로 · 앞으로', 'Alt+← · Alt+→ · 마우스 옆 단추 · 터치패드 쓸기 · 글 칸 밖에서 누른 Backspace로는 페이지를 떠나지 않는다'],
      ['끌어다 놓기', '파일이나 링크를 게임 화면에 떨어뜨려도 그것이 열리지 않는다'],
      ['오른쪽 클릭', '브라우저 메뉴(뒤로 · 새로 고침 · 이미지 저장)가 뜨지 않는다. 게임의 오른쪽 클릭은 그대로다'],
      ['확대', 'Ctrl+휠 · 터치패드 오므리기로 화면이 커지거나 작아지지 않는다. 터치 화면에서 당겨서 새로고침도 꺼져 있다'],
      ['브라우저 창을 띄우는 키', '찾기(Ctrl+F) · 인쇄(Ctrl+P) · 페이지 저장(Ctrl+S) · 파일 열기(Ctrl+O) 같은 키는 진행 중에 브라우저 창을 띄우지 않는다. 게임이 쓰는 키(F1 도움말 등)는 그대로 듣는다'],
      ['막을 수 없는 길', '브라우저의 새로고침 단추 · 탭 닫기 · 주소 입력은 게임이 막을 수 없다. 저장하지 않은 진행이 있으면 브라우저가 정말 나갈지 한 번 묻는다'],
      ['막지 않는 때', '타이틀 화면에서는 아무것도 막지 않는다. 글을 치는 칸에서는 Backspace · Tab · 복사 · 붙여넣기 · 한/영 전환이 그대로다. 전체 화면(F11)도 그대로다'],
      ['나가는 길', 'ESC 메뉴의 「타이틀 화면」이다. 저장하지 않은 진행이 있으면 한 번 더 묻는다. 저장은 집 침대에서 한다'],
    ],
  },
  {
    id: 'weather_wear_359', round: 359, hidden: false, title: '마을 사람은 그날 날씨대로 입는다',
    lede: '그 지역의 실제 기온과 날씨에 맞춰 가게 주인 · 지나가는 사람 · 이야기 인물의 옷이 바뀐다. 주인공은 입은 그대로다.',
    rows: [
      ['추운 날', '0℃ 아래는 패딩과 털모자, 10℃ 아래는 점퍼와 니트'],
      ['더운 날', '26℃ 위는 반팔과 반바지, 모자가 없으면 밀짚모자'],
      ['비 · 눈', '시장 · 낚시 · 배 · 작업하는 사람은 노란 우비, 나머지는 우산을 쓴다. 우산은 절반이 투명 비닐이다'],
      ['이야기 인물', '늘 쓰던 모자와 앞치마는 그대로 두고 겉옷 · 우산만 바뀐다'],
      ['실내', '가게 · 집 안에서는 평소 차림이다. 추운 날은 니트만 입는다'],
      ['갈아입는 때', '옷은 보이지 않을 때 갈아입는다. 비가 오면 우산은 바로 편다'],
      ['바람 센 날', '바람이 초속 8m를 넘으면 우산을 펴지 않고 우비를 입는다'],
    ],
  },
  {
    id: 'pets_365', round: 365, hidden: false, title: '첫 고양이 — 우편함 옆 치즈',
    lede: '첫 출조를 다녀오면 집 앞 우편함 옆에 노란 고양이가 앉아 있다. 아버지가 밥을 주던 녀석이다.',
    rows: [
      ['길고양이', '처음엔 다가가면 물러난다. 우편함 옆에 밥을 내려놓고 물러서면 와서 먹는다. 하루 한 번'],
      ['사흘', '서로 다른 날 사흘 밥을 주면 사흘째 발치에 와서 비빈다. 이름을 지어 주면 집 식구가 된다'],
      ['기본 한 벌', '들어오는 날 밥그릇 · 물그릇 · 화장실(넣어 둔 가구)과 사료 한 봉지를 받는다'],
      ['먹이', '사료는 g으로 덜어 준다. 싱싱한 중골 살 · 혈합육은 고양이에게 날로 줄 수 있다. 머리 · 껍질은 「반려동물 생선밥」으로 익혀서. 뼈 · 내장 · 오징어는 안 된다'],
      ['밥그릇', '밥그릇을 채워 두면 배고플 때 스스로 가서 먹는다. 물은 하루 한 번 갈아 준다'],
      ['화장실', '먹은 만큼 더러워진다. 오래 두면 바닥에 실수한다. 모래 · 패드는 다 쓰면 새 봉지를 뜯는다'],
      ['놀이 · 손질', '낚싯대 장난감 · 공으로 놀기, 빗질 · 목욕 · 발톱 깎기는 손으로 한다. 발톱을 너무 깊게 깎으면 아파한다'],
      ['훈련', '간식을 들고 명령한다. 하루 다섯 번까지 는다. 고양이는 「이리 와」만 배운다'],
      ['파는 곳', '편의점(작은 봉지 · 간식) · 마트(큰 포대) · 생활용품점(용품 전부 · 가구)'],
      ['도와주는 것', '정이 깊으면 그날 첫 출조를 문까지 배웅한다(입질이 조금 는다). 소파에서 쉴 때 곁에 있으면 더 빨리 쉰다. 고양이가 있으면 선반 음식이 덜 상하고, 가끔 쥐를 잡아 문 앞에 둔다'],
    ],
  },
  {
    id: 'hand_371b', round: 371, hidden: false, title: '대를 쥔 손 — 왼손이면 거울',
    lede: '장비창에서 대를 끼운 손 칸이 쥔 손이다. 왼손이면 모든 자세가 거울로 바뀐다.',
    rows: [
      ['릴 핸들', '대를 쥔 손의 반대쪽. 감을 때 대를 쥔 손은 가만히 있고 다른 손이 핸들을 돌린다'],
      ['산책 목줄', '빈손이 잡는다'],
      ['휘두름', '젖힌 끝에서 멈칫, 끌어오며 빨라지고, 앞에서 탁 멈춘다. 대 끝이 휘었다 튕긴다'],
      ['방아쇠', '놓기 좋은 순간에서 오버헤드는 0.07초, 쓰리쿼터는 0.055초 안이 정투다'],
      ['몸 뒤', '위를 보고 감아 들일 때 줄과 찌가 몸 뒤로 들어간다. 손이 몸에 가려지면 대도 몸 뒤에서 나온다'],
      ['감아 들일 때', '초릿대가 채비 쪽으로 살짝 휘며 까딱인다. 무거운 봉돌은 덜컥, 루어는 잘게 떨리고, 들어 올리는 순간 가장 크게 휜다. 무른 대일수록 더 휜다'],
      ['감는 손', '대 쥔 손 바로 앞 릴의 핸들을 쥐고 돌린다'],
    ],
  },
  {
    id: 'drift_383', round: 383, hidden: false, title: '채비 흘림 — 물 흐름 · 조목 · 바람',
    lede: '물고기가 없는 찌 · 원투 채비는 줄 마디 · 찌 · 봉돌 · 미끼로 된 몸이다. 물 흐름과 바람에 흘러가고, 대 끝이 끌어 물을 가르게 한 만큼만 대를 당긴다.',
    rows: [
      ['장력', '그냥 떠 흐르면 거의 0이다. 대를 옆으로 끝까지 벌려도 몇 g이고, 줄이 팽팽할 때만 채비가 대 끝 쪽으로 조금 끌려온다'],
      ['빈 채비 감기', '핸들이 돌고 수십 g만 걸린다. 감은 줄은 고르게 줄어 채비가 튀지 않는다. 멈추면 봉돌이 다시 가라앉으며 풀린다'],
      ['물 흐름', '세기는 조석 예보 물높이가 오르내리는 빠르기, 방향은 밀물 · 썰물로 정한다. 해안 가까이는 해안선을 따라 꺾이고, 바닥으로 갈수록 약하다'],
      ['조목', '해안 흐름과 바깥 물이 만나는 띠에 흰 거품 줄이 진다. 여기서 잘 문다'],
      ['자연스러운 흘림', '찌가 물과 함께 흘러가면 잘 물고, 감거나 줄 배에 끌려 물보다 빨리 움직이면 덜 문다'],
      ['바람', '대 끝과 물 사이의 줄이 바람에 흩날리고, 돌풍마다 줄 배가 부풀며 찌가 바람 쪽으로 끌린다. 대 끝도 작게 떤다'],
      ['유동찌', '구멍찌는 원줄이 찌 고리를 지나 미끄러진다. 봉돌이 가라앉으며 줄을 끌어 내리고 찌멈춤 깊이에서 멈춘다'],
      ['줄 배 펴기', '베일을 닫거나 H로 뒷줄을 잡으면 봉돌이 수면에 처진 줄 배부터 끌어 편다. 베일이 열려 있으면 스풀에서 줄을 받아 배가 남는다'],
      ['고정찌', '막대찌는 찌 아래 길이가 처음부터 정해져 줄을 끌지 않는다'],
      ['뒷줄', '베일을 연 채 H를 누르면 줄이 더 나가지 않는다. 찌가 멈추고 미끼가 흐름에 앞선다'],
      ['옆으로 옮기기', '←/→ 키로 옮기던 것과 화면 좌우로 당기던 것은 없앴다. 대 방향대로 움직인다'],
      ['밑밥', '채비와 같은 물 흐름으로 흘러간다'],
    ],
  },
  {
    id: 'drag_371f', round: 371, hidden: false, title: '드랙 — 휠로 조이고 푼다 · 착수하면 베일은 열린 채',
    lede: '릴 앞 드랙 노브를 마우스 휠로 돌린다. 싸움과 줄 풀림이 이 드랙 하나를 쓴다. 던져 떨어진 채비는 베일이 열린 채라 줄이 흘러 나간다.',
    rows: [
      ['휠', '위로 굴리면 조이고 아래로 굴리면 푼다. 12칸이고 릴마다 칸을 기억한다. 대를 세워 든 필드에서도, 싸움 중에도 돌린다'],
      ['처음 칸', '새 릴과 옛 저장은 줄 세기의 30%에 가장 가까운 칸이다'],
      ['칸 게이지', '휠을 돌리면 잠깐 뜬다. 황동 테는 권하는 칸, 빨강은 줄보다 센 칸이다'],
      ['흰 삼각', '싸움 게이지 위의 드랙 자리. 고기 힘이 여기를 넘으면 스풀이 미끄러져 줄이 나간다. 그동안 감으면 핸들만 돌고 거리는 그대로이며 줄만 꼬인다'],
      ['감기는 양', '핸들은 누르는 동안 감는 빠르기대로 돈다. 실제로 감기는 양은 드랙이 정한다 — 고기가 쉴 때도 끌어오는 힘이 드랙을 넘는 몫은 스풀이 헛돌아, 드랙이 약하면 빨리 감아도 조금만 들어온다(382)'],
      ['핸들 무게', '드랙이 셀수록 핸들이 무겁고, 고기가 차고 나가는 순간 버벅인다. 드랙이 약하면 가볍게 헛돈다'],
      ['처박힘', '바위 틈에 처박히면 그때 걸린 장력이 그대로 남는다 — 대를 숙이거나 베일을 열어 늦추면 스스로 나오기도 하고, 자리를 옮겨 각도를 바꾸거나 드랙 절반 넘게 꾸준히 버티면 끌려 나오기도 한다(그동안 목줄이 바위에 쓸린다). 처박힌 고기는 바닥 틈에 있어 보이지 않는다'],
      ['황동 띠', '권하는 드랙. 줄 세기의 1/4 ~ 1/3이다'],
      ['줄이 터질 때', '드랙을 줄보다 세게 잠갔을 때와 드랙이 못 따라가는 순간 충격일 때뿐이다'],
      ['너무 풀면', '챔질이 덜 박히고, 고기가 줄을 마음껏 끌고 나가 스풀이 바닥나기 쉽다'],
      ['베일', 'R 한 번에 열고 다시 누르면 닫는다. 핸들을 처음 돌리면 저절로 닫힌다. 열린 채 챔질하면 닫는 사이 줄이 늘어진다. 베이트 릴은 클러치다'],
      ['던진 줄', '필드에서 던져 풀린 줄과 엉킴을 1인칭이 그대로 이어 쓴다. 엉킨 채비는 입질이 확 준다'],
    ],
  },
  {
    id: 'seat_393', round: 393, hidden: false, title: '앉은 자세 · 부잔교 둘레',
    lede: '앉으면 엉덩이가 좌석에 닿고 다리까지 보인다. 부잔교 둘레는 물이 빠져도 물이다.',
    rows: [
      ['앉기', '옆으로 앉으면 허벅지가 앞으로 뻗고, 정면이면 정강이가 좌석 앞으로 늘어진다. 등을 보이면 등받이가 아래를 가린다'],
      ['부잔교 둘레', '데크와 연결 다리 둘레 두 칸은 간조에도 드러나지 않는다'],
      ['연결 다리', '다리 폭만큼만 걷는다. 북쪽 안벽의 다리는 입구가 안벽 쪽이다'],
      ['매어 둔 배', '데크에서 조금 떨어져 있다. 북쪽 배는 데크 뒤에 있다'],
    ],
  },
  {
    id: 'ask_413b', round: 413, hidden: false, title: '내기와 부탁',
    lede: '소문을 들은 사람이 다음에 낚을 것을 정해 준다. 져도 잃는 것은 없다.',
    rows: [
      ['도현수의 내기', '큰 고기, 새 기록, 놓아준 큰 고기 소식을 들으면 같은 어종의 크기를 부른다. 세 잠 안에 그 지역에서 낚는다'],
      ['부르는 크기', '그 어종의 상위 20% 크기에서 시작한다. 이기면 10%, 5%로 커지고 지면 한 단계 작아진다. 속초 광어는 62cm부터'],
      ['이기면', '그 고기에 대해 아는 것을 하나 알려 준다. 물때, 바닥과 물층, 미끼 차례다. 물때는 도감에도 적힌다'],
      ['오세찬의 부탁', '처음 잡은 어종 소식을 들으면 세 마리를 재고 놓아 달라고 한다. 다섯 잠 안. 갸프로 찍었거나 바늘을 삼킨 고기는 세지 않는다'],
      ['끝나면', '바다 평판이 1 오르고, 그 어종이 잘 올라오는 물때를 듣는다'],
      ['한 번에 하나', '한 지역에서 부탁은 하나만 열린다. 끝난 뒤 세 잠은 쉰다'],
      ['보는 곳', '일지 「나날」의 「앞으로」, 낚은 뒤 기록지의 「내기」와 「부탁」 줄'],
      ['부탁하지 않는 고기', '너무 드문 고기와 지금 금어기인 고기'],
    ],
  },
  {
    id: 'town_413', round: 413, hidden: false, title: '항구의 소문',
    lede: '가져간 고기가 소문이 되고, 항구 사람들이 저마다 한 번씩 알아본다.',
    rows: [
      ['처음 만남', '그 어종을 처음 낚았을 때. 기록지에 도장이 찍히고 도감 칸이 채워진다. [N]을 누르면 그 고기가 있는 쪽이 펴진다'],
      ['큰 고기', '그 어종의 스무 마리 중 하나꼴로 큰 것. 광어 72cm, 감성돔 53cm, 우럭 49cm, 고등어 40cm, 속초 참다랑어 213cm부터'],
      ['내 기록', '같은 어종 세 마리째부터, 보통 크기보다 큰 기록만'],
      ['도장', '하나만 찍는다. 처음, 큰 고기, 기록 차례로 고르고 나머지는 한 줄로 적는다'],
      ['아는 사람', '낚은 날은 그때 나와 있던 사람만, 한 잠 뒤에는 그 지역 사람 모두'],
      ['식는 때', '다섯 잠. 오래 비운 지역은 가장 큰 소식 하나를 기억해 준다'],
      ['남는 수', '한 지역에 셋까지. 같은 어종은 더 큰 것으로 바뀐다'],
      ['다른 소식', '스스로 놓아준 큰 고기, 가장 좋은 등급의 공동작업, 다섯 번 던지고 한 마리도 못 낚은 날, 열 잠 만에 돌아온 날. 뒤의 둘은 두 잠이면 식는다'],
      ['인사말', '속초의 일곱 사람이 한 소식에 한 번씩 꺼낸다. 사이가 냉담하면 모른 척한다'],
      ['지나가는 말', '들어선 지 1분 뒤부터 3분 간격으로 두 번까지. 설정 「놀이」에서 끈다'],
      ['소문이 안 나는 고기', '놓아준 보통 크기의 고기, 금지체장과 금어기 고기, 집 앞 바다에서 낚은 고기'],
    ],
  },
  {
    id: 'tank_412', round: 412, hidden: false, title: '활어 수조',
    lede: '집 마당에 놓고 산 고기를 오래 둔다. 시간은 잠을 잔 날만 흐른다.',
    rows: [
      ['값', '수산물 직판장 240,000원. 한 집에 두 대까지'],
      ['자리', '칸막이 양쪽에 여섯 마리씩, 모두 20kg까지. 몸길이 60cm까지. 물은 14℃'],
      ['칸막이', '빼면 한 통 열두 마리이고 90cm까지 들어간다. 대신 서로 다치는 사이는 함께 못 둔다. 끼우면 고기는 헤엄치던 쪽에 남는다. 60cm가 넘는 고기가 있으면 못 끼운다'],
      ['자유 시점', '창 오른쪽 위 카메라 단추. 끌어서 둘러보고 방향키로 물속까지 다닌다. 살림통과 살림망 창에도 있다'],
      ['함께 두면', '잡아먹거나 쪼는 사이는 저절로 건너편에 넣는다. 양쪽 다 안 되면 넣지 못한다'],
      ['첫 밤', '기운이 40보다 모자란 만큼 1에 2%씩 죽을 수 있다. 25보다 모자라면 넣지 못한다'],
      ['그 뒤', '하루에 기운이 30씩 돌아온다'],
      ['살 빠짐', '사흘은 그대로, 나흘째부터 하루 0.3%씩, 많아야 12%'],
      ['전기료', '잠 30번마다 한 대에 24,000원. 수경 재배기가 있으면 한 고지서로 나온다'],
      ['밀리면', '불이 꺼져 새로 넣지 못하고 하루에 기운이 25씩 빠진다. 내면 바로 켜진다'],
      ['팔 수 있는 고기', '가게에서 사 온 것과, 신고어업 면허를 갖고 통발로 잡은 것은 가격표 그림이 붙는다. 낚싯대로 낚은 것은 내 몫이다'],
      ['꺼내기', '눌러서 집어 들고 가방에 넣는다. 죽은 것도 「신선」으로 쓸 수 있다'],
      ['걷기', '속을 비우고 [Shift+F]'],
      ['놓는 자리', '집 지붕에 가려 보이지 않는 뒤뜰 칸에는 놓지 못한다'],
    ],
  },
  {
    id: 'live_410', round: 410, hidden: false, title: '살림통과 살림망',
    lede: '잡은 것을 산 채로 둔다. 쿨러는 얼음에 재우는 통이고, 살려 두는 일은 살림통이 맡는다.',
    rows: [
      ['살림 바칸', '두레박으로 바닷물 20리터를 채운다. 9마리 · 4kg까지. 물이 든 동안 짐이 10kg 는다'],
      ['산소', '고기가 나눠 쓴다. 헐떡이면 물을 갈거나 기포기를 켠다. 여름에는 고기 1kg에 30분쯤 간다'],
      ['물고기의 숨', '입을 여닫고 아가미 뚜껑으로 물을 내보낸다. 물이 더울수록, 산소가 모자랄수록 빨라진다'],
      ['넙치와 도다리', '바닥에 누워 쉬다가 몸을 위아래로 물결치며 떠올라 헤엄치고, 다시 내려앉는다. 두 눈은 위쪽 면에만 있다. 넙치는 왼쪽, 도다리와 문치가자미는 오른쪽이다. 강도다리는 왼쪽이다'],
      ['배의 얼룩', '가게에서 파는 활어 광어는 배에 갈색 얼룩이 번져 있다. 낚은 넙치 · 문치가자미 · 강도다리는 새하얗고, 여덟에 하나쯤 놓아준 치어가 자란 것만 조금 얼룩졌다'],
      ['게', '갈 데를 정해 옆걸음으로 걸어간다. 되돌아올 때는 몸을 돌리지 않고 반대쪽으로 걷는다'],
      ['뚜껑', '볕을 막고, 문어가 넘어 나오는 것을 막는다'],
      ['망태기 살림망', '물가에서 줄로 묶어 담가 둔다. 12마리 · 15kg까지. 파도가 높으면 비늘이 벗겨진다. 떠나기 전에 거둔다'],
      ['뜸 달린 살림망', '물낯에 떠서 물때와 상관없이 같은 깊이로 잠긴다. 파도를 그대로 타 망태기보다 더 쓸린다. 10마리 · 10kg까지'],
      ['통발에 맡기기', '어류 그물 통발에 산 고기를 넣으면 두 입구를 졸라매 발치에 매단다. 9마리 · 8kg까지. 곁에서 언제든 속을 보고, 떠나도 그대로 남는다'],
      ['묶는 데', '안벽 계선주는 1.3배, 갯바위 큰 돌은 1.5배, 부잔교는 0.6배로 쓸린다. 안벽 · 바위에 묶은 망태기는 물이 빠진 만큼 드러난다'],
      ['제 발로 드는 것', '미끼 없는 통발에도 게나 장어가 든다. 한 시간에 백에 셋, 하루면 한 마리쯤'],
      ['함께 두면', '문어는 게를, 장어는 작은 고기를 먹는다. 쥐치와 복어는 쫀다. 오징어는 먹물을 뿜는다'],
      ['벗겨진 비늘', '많이 쓸린 고기는 값이 10 ~ 20% 내린다'],
      ['파는 곳', '망태기 18,000원 · 뜸 달린 살림망 26,000원 · 기포기 12,000원. 직판장과 낚시용품점'],
    ],
  },
  {
    id: 'vox_40914', round: 409, hidden: false, title: '바구니에서 달아나기',
    lede: '쏟아 둔 것은 오래 두면 테두리를 넘는다. 몸짓은 생물마다 다르다.',
    rows: [
      ['문어', '벽을 더듬다 팔을 걸고 올라타 넘는다. 9 ~ 21초'],
      ['장어', '머리를 테두리에 얹고 몸이 따라 미끄러진다. 45초쯤'],
      ['게', '옆걸음으로 다리를 걸어 넘는다. 작은 게는 벽을 곧게 탄다. 40 ~ 100초'],
      ['소라 · 군소', '발로 붙어 아주 천천히. 150초쯤'],
      ['물고기 · 새우', '정해진 시간이 없다. 튀다가 우연히 넘어간다'],
      ['달아나지 않는 것', '전복 · 삿갓조개 · 갑오징어'],
      ['막 넘어간 것', '멀어지기 전에 누르면 집을 수 있다'],
    ],
  },
  {
    id: 'vox_40913', round: 409, hidden: false, title: '통발 추 — 돌 · 벽돌 · 납추',
    lede: '가벼운 그물 통발은 물살과 파도에 쓸려 간다. 추를 묶어 바닥에 붙잡아 둔다.',
    rows: [
      ['묶음 돌', '1.2kg. 물가에서 [F]로 줍는다'],
      ['벽돌', '2kg. 철물점 800원. 무거워서 멀리 못 던진다'],
      ['통발 납추', '1.5kg. 철물점 6,500원. 물속에서 가장 잘 버틴다'],
      ['추가 필요 없는 통발', '대형 게 통발, 갑오징어 통발, 문어 단지 둘'],
      ['쓸려 가는 날', '사리처럼 물살이 센 날, 파도가 높은 날. 항 안쪽은 파도가 덜 친다'],
      ['대가', '무거울수록 덜 날아가고 한 손에 올라오는 줄이 짧다'],
      ['걷으면', '묶었던 추가 돌아온다. 통발을 잃으면 추도 잃는다'],
    ],
  },
  {
    id: 'vox_40912', round: 409, hidden: false, title: '통발 — 입구와 미끼통',
    lede: '입구는 바깥이 넓고 안이 좁다. 들어오기는 쉽고 나가기는 어렵다.',
    rows: [
      ['기본 게 통발', '옆면 둘레를 셋으로 나눠 사각뿔대 입구가 있다'],
      ['대형 게 통발', '양 끝에서 가운데로 사각뿔대 입구가 들어온다'],
      ['원통 접이식', '위와 아래에 원뿔대 입구가 있다'],
      ['장어 · 새우 · 어류', '양 끝에 안쪽이 뚫린 원뿔대 입구가 있다'],
      ['미끼통', '지붕에 매달려 있고 생물이 비켜 눕는다'],
      ['쏟기', '입구가 아래로 가게 기울이면 입구 그물이 뒤집히고, 들어온 구멍으로 떨어진다'],
    ],
  },
  {
    id: 'vox_40911', round: 409, hidden: false, title: '바구니의 게 · 장어 · 단지 문어',
    lede: '게는 집게와 다리를 꼬지 않고, 장어는 머리부터 가고, 숨은 문어는 팔을 감고 눕는다.',
    rows: [
      ['게', '바구니 벽 앞에서 되돌아 걷는다. 다른 몸을 피해 접힌 집게는 바로 제자세로 돌아온다'],
      ['장어', '머리 앞에 손이 오면 잠깐 움찔했다가 고개를 돌려 달아난다'],
      ['장어 얼굴', '눈과 입, 아가미, 가슴지느러미가 있는 쪽이 머리다'],
      ['숨은 문어', '몸을 바닥에 내려놓고 팔을 달팽이처럼 감는다'],
      ['매달린 짝', '하나만 문 밖에 매달리면 1초 뒤 놓는다'],
    ],
  },
  {
    id: 'vox_40910', round: 409, hidden: false, title: '통발 쏟기 — 걸리고 엉키고 부대낀다',
    lede: '통발을 기울이면 뒷다리가 그물코에 걸린 게는 매달린다. 얽힌 게는 한 덩어리로 떨어진다.',
    rows: [
      ['걸림', '흔들 때마다 발이 하나씩 빠진다. 마지막 발이 빠지면 떨어진다'],
      ['엉킴', '다리가 얽힌 게는 함께 떨어져 바구니에서 1 ~ 2초 뒤 풀린다'],
      ['집게 다툼', '서로 문 게는 떨어진 뒤에도 3 ~ 6초 놓지 않는다'],
      ['끼임', '여럿이 몰리면 문에서 부대낀다. 끝내 모두 빠져나온다'],
      ['문어', '몸이 물러 틈으로 먼저 빠진다'],
    ],
  },
  {
    id: 'move_4099', round: 409, hidden: false, title: '움직임 — 차 · 배 · 자전거 · 발걸음',
    lede: '차는 모퉁이를 돌고 천천히 선다. 사람과 반려동물의 발은 간 거리만큼 움직인다.',
    rows: [
      ['차', '모퉁이 앞에서 줄이고 곡선으로 돈다. 앞이 막히면 미리 멈춘다'],
      ['배', '몸길이의 세 배쯤 되는 원으로 크게 돈다'],
      ['자전거', '앉아서 페달을 밟는다. 바퀴는 달린 거리만큼 돈다'],
      ['반려동물', '빠르기에 따라 걷기 · 빠른걸음 · 달리기. 다리가 짧으면 먼저 뛴다'],
    ],
  },
  {
    id: 'vox_4097', round: 409, hidden: false, title: '생물 걸음 — 발은 땅에 박히고 몸이 지나간다',
    lede: '게 · 새우 · 갯강구가 발을 번갈아 딛고 걷는다. 장어는 배로 땅을 짚어 나아가고, 물고기는 몸길이의 5분의 1만큼 꼬리를 젓는다.',
    rows: [
      ['게', '걷는 다리 여섯 가운데 늘 셋 이상을 딛는다. 앞다리는 앞으로, 뒷다리는 뒤로 벌려 무거운 집게를 받친다'],
      ['새우', '뒤 세 쌍으로 걷고 앞 두 쌍은 바닥을 더듬는다. 튕길 때는 다리를 뒤로 접는다'],
      ['장어', '머리가 좌우로 길을 내고 뒤 몸이 그 길을 밟는다'],
      ['물고기', '꼬리 폭과 박자가 헤엄 빠르기에 맞는다. 놀라면 크게 젓는다'],
      ['소라', '기어갈 때 뚜껑이 발 뒤에 눕는다'],
    ],
  },
  {
    id: 'vox_4096', round: 409, hidden: false, title: '장어 · 문어 — 이어진 몸 · 매듭',
    lede: '장어 몸과 문어 팔에 마디 고리가 없다. 먹장어는 매듭을 지어 손을 빠져나간다.',
    rows: [
      ['이어진 몸', '몸이 곡선을 따라 부드럽게 휜다. 등무늬 · 지느러미 · 빨판도 함께 휜다'],
      ['손에 든 장어', '목을 잡혀 아래로 늘어지고 꼬리를 좌우로 흔든다. 죽은 장어는 축 늘어진다'],
      ['먹장어 매듭', '들고 있으면 꼬리에 매듭을 짓고 머리 쪽으로 밀며 손을 빠져나가 바구니로 돌아간다. 장갑을 끼면 더 오래 쥔다'],
      ['기기', '바구니 위에서 1초에 10cm쯤 천천히 긴다. 막히면 잠깐 물러나 다른 쪽으로 간다'],
    ],
  },
  {
    id: 'vox_4095', round: 409, hidden: false, title: '통발 생물 — 바구니 벽 · 뿔소라 뚜껑 · 꼬리 치기',
    lede: '쏟은 생물은 바구니 바닥 · 테두리 벽에 박히지 않고, 뿔소라는 흰 뚜껑으로 입을 닫으며, 물고기는 꼬리로 바닥을 친다.',
    rows: [
      ['바구니', '바닥 판 · 테두리 벽 넷 · 바깥 땅이 단단하다. 문어 팔 · 쏟아진 물고기 · 게가 벽 속으로 들어가지 않는다'],
      ['쏟기', '통발을 기울이는 동안 가장 낮은 모서리가 바구니 바닥 위에 오도록 들어 올린다. 관 속 장어는 통발과 함께 옮겨진다'],
      ['뿔소라', '비스듬한 입구 아래로 짧은 발이 나와 기어간다. 주황빛 발바닥 · 작은 더듬이 둘. 만지거나 쏟으면 흰 석회 뚜껑으로 입을 닫고 한참 뒤에 다시 나온다. 뒤집히면 몸을 바로 세운다'],
      ['게 다리', '엉덩이는 쉬는 방향에서 크게 돌지 않고, 벽에 밀린 다리가 제 축으로 비틀려 쌓이지 않는다. 닿지 않는 발은 곧장 다시 딛는다'],
      ['물고기', '높이 뛰지 않는다. 꼬리만 들어 바닥을 치기 · 꼬리로 바닥을 두드리며 부들대기 · 몸을 말았다 펴는 반동으로 잠깐 튀기 — 셋 가운데 하나를 한다'],
    ],
  },
  {
    id: 'vox_4094', round: 409, hidden: false, title: '통발 생물 — 벽 · 바닥을 뚫지 않는다',
    lede: '장어는 마디마다 공을 단 사슬로 벽을 따라 휘고, 물고기 · 문어 · 게는 그려진 몸이 바닥 밑으로 들어가지 않는다.',
    rows: [
      ['장어', '몸이 공 열아홉 개의 사슬이다. 머리가 끌면 몸이 따라오고, 통발 벽 · 서로의 몸에 막혀 휜다. 쏟으면 문으로 머리부터 빠져나와 바구니로 기어간다'],
      ['긴 통 쏟기', '긴 장어 통은 기울였을 때 문이 바구니 바닥 위에 오도록 더 들어 올린다'],
      ['물고기', '꼬리로 바닥을 내려칠 때도 몸이 바닥을 뚫지 않는다. 구르는 동안에는 몸 높이만큼 떠 있다'],
      ['문어', '단지 안에서 몸을 바닥에 붙인다. 팔은 바닥 · 아래 벽을 따라 눕고, 자리가 모자라면 팔을 줄이는 대신 굵어지며 팔 사이 막이 부푼다. 팔끼리 조금 겹쳐도 된다'],
      ['꽃게', '등딱지 양 끝에 긴 옆 가시 · 앞 가장자리에 작은 이 · 발끝은 바닥 위. 알 밴 암컷은 알 뭉치만큼 몸을 든다'],
      ['참군소', '껍데기 없는 연한 몸 — 잘록한 목 · 등을 덮는 날개막과 가운데 틈 · 토끼 귀 같은 촉각 둘 · 입 옆 촉수 둘 · 흰 점'],
    ],
  },
  {
    id: 'vox_4092', round: 409, hidden: false, title: '복셀 생물 손보기 — 매끈한 몸 · 바닥을 치고 뛰는 물고기',
    lede: '통발 창과 해루질 놀이판의 생물이 계단 없이 둥글게 보이고, 1초에 12번 끊어 움직인다. 물고기는 꼬리로 바닥을 친 반동으로 튄다.',
    rows: [
      ['물고기', '몸과 지느러미가 갈린다 — 둥근 몸 · 얇은 막 지느러미 · 몸에 붙은 가슴지느러미 · 눈 · 아가미 선 · 측선'],
      ['퍼덕임', '몸을 C자로 말았다 탁 펴며 꼬리 · 머리로 바닥을 친다. 그 반동으로 뜨고, 가끔 공중에서 돌아 반대쪽으로 눕는다. 지칠수록 약해진다'],
      ['단지 흔들기', '좌우로 끌면 흔들기 · 위아래로 끌면 거꾸로 털기. 문어 단지는 털어야 잘 빠지고 PVC 관은 흔들어야 잘 빠진다. 문어는 팔을 하나씩 놓으며 입구로 미끄러진다'],
      ['게', '집게를 몸 앞에 접고 손가락이 안쪽을 본다. 놀라면 쳐들고 벌린다'],
      ['소라', '나선 껍데기에 가시 두 줄 · 둥근 입구. 기어갈 때 발 · 머리 · 더듬이가 나오고, 놀라면 뚜껑으로 입구를 막는다'],
      ['갯강구', '납작한 일곱 마디 몸 · 다리 일곱 쌍 · 몸만 한 더듬이 · 꼬리 갈래. 아주 빠르게 종종걸음'],
    ],
  },
  {
    id: 'vox_409', round: 409, hidden: false, title: '갯것 · 통발 생물 — 3D 복셀로 움직인다',
    lede: '통발 창 · 해루질 놀이판 · 1인칭 고기가 같은 복셀 생물을 쓴다. 도감 그림 색으로 빚고, 다리는 땅을 딛고 팔은 붙고 몸은 지나온 길을 따라 휜다.',
    rows: [
      ['게', '다리 끝이 바닥에 박혀 있다가 몸이 멀어지면 한 다리씩 들어 옮긴다. 옆으로 걷는다'],
      ['문어', '팔끝이 빨판으로 붙어 몸을 끈다. 통발 안에서는 벽을 따라 팔을 둘러 감고 숨는다 — 숨 쉬며 눈으로 손을 본다'],
      ['통발 안', '통발 안쪽이 3D 공간이다 — 생물은 벽을 뚫지 않고, 다리 · 집게가 벽에 닿으면 들리거나 기댄다. 장어는 통 안 길을 따라 눕는다'],
      ['놀이판', '덮치기 · 줍기 · 당기기는 위에서 약 20° 기울여, 떼기는 옆에서, 파기는 땅속 단면으로 본다. 판 한 칸 = 그림 한 칸'],
      ['새 생물', '성게는 가시가 물결치다 손 쪽으로 곤두선다. 해삼은 오므리며 기고 놀라면 웅크린다. 조개는 열렸다 탁 닫히고 바지락은 수관을 내민다. 거북손은 깃털 다리로 물을 긁는다. 갯지렁이는 꿈틀댄다'],
      ['1인칭 고기', '그 어종의 복셀 몸 — 돔은 꼬리 쪽만, 우럭은 뒤 절반, 참치는 꼬리자루만 휜다. 바늘이 박힐 때 · 뛰어오를 때 C자로 접었다 튕긴다'],
    ],
  },
  {
    id: 'trap_408', round: 408, hidden: false, title: '통발 — 던지고, 숙여 끌어 올리고, 돌려 보며 고른다',
    lede: '통발은 클릭으로 놓지 않는다. 물가에 줄을 묶고 휘둘러 던지고, 걷을 때는 필드에서 숙여 줄을 손으로 번갈아 당긴다. 올린 통발은 작은 창에서 3D로 돌려 보며 하나씩 꺼낸다.',
    rows: [
      ['던지기', 'T로 통발을 들고 물가에서 C(또는 왼쪽 버튼)를 누른 만큼 멀리 — 1kg 통발 끝까지 12m 언저리 · 무거우면 덜 · 줄은 20m'],
      ['묶은 자리', '던진 사람 발치 물가에 매듭 · 말뚝 — 부표까지 줄이 물 위에 눕는다. 배 위로는 못 던지고 매어 둔 배는 줄을 비켜 선다'],
      ['바닥', '바위면 문어 · 장어 · 소라가 잘 들고 걸리기 쉽다. 모래 · 펄이면 게. 닿는 소리로 갈린다'],
      ['부표', '1px 그림 · 실측 파고만큼 출렁 · 위의 작은 시계가 담근 몫만큼 차고 다 되면 초록'],
      ['당기기', '필드에서 숙여 왼손 오른손 번갈아(머리 옆 마우스 그림이 다음 손을 가리킨다). 같은 손 두 번이면 미끄러진다. 줄이 붉으면 무겁고, 산 것이 들면 움찔한다. 통발은 물속 그림자 → 수면 → 들려 발치에'],
      ['무게 짐작', '두 번째 손에 「묵직하다」 · 「가볍네… 비었나」 — 든 것을 손으로 먼저 안다'],
      ['걸림 · 쓸림', '바위에 걸리면 좌우로 흔들어 뺀다. 걸린 채 · 너무 무거운데 당기면 물가 모서리에 줄이 쓸려 끊어진다'],
      ['통발 창', '작물 상세만 한 작은 창 — 끌면 통발이 돈다(1px 3D). 게는 기고 새우는 튀고 문어는 입구로 기어 나간다'],
      ['게는 등 쪽에서', '돌려서 등이 보일 때 집으면 안 물린다. 집게 정면은 물릴 수 있다(장갑이면 덜 · 놓치지 않는다)'],
      ['뒤집어 보기', '집은 것은 눈앞에 떠 끌어 뒤집는다 — 배딱지(수컷 좁고 뾰족 · 암컷 넓고 둥긂) · 주황 알 덩이. 아래 자에 크기 · 붉은 눈금 = 법정 크기'],
      ['문어', '오래 두면 입구로 빠져나간다. 문어 단지는 속이 안 보여 좌우로 세게 흔들어 빼낸다'],
      ['담기 · 놓아주기', '작은 것 · 알밴 암컷 · 금어기는 놓아주기. 잘못 담으면 단속. 창을 그냥 닫으면 남은 것은 바다로'],
      ['미끼 갈기', '다 고르면 미끼를 골라 그 자리에서 다시 던지거나 거둔다'],
    ],
  },
  {
    id: 'chum_407', round: 407, hidden: false, title: '밑밥 개기 — 손으로 붓고 젓고 치댄다',
    lede: '밑밥 품질 창은 1px 그림이다. 단추 대신 손으로 갠다 — 크릴을 누르고, 바가지를 붓고, 통에 원을 그리고, 꾹꾹 치댄다.',
    rows: [
      ['크릴 으깨기', '섞기 전에 통 속 크릴 덩이를 누른다. 으깰수록 반죽이 찰지고 물속에서 넓게 퍼진다'],
      ['물', '바가지를 누르고 있는 동안 붓는다. 다섯 칸 중 가운데가 알맞다. 섞은 뒤에는 바닷물을 붓는다'],
      ['섞기 · 치대기', '통 안에 원을 세 번 그리면 섞이고, 섞은 반죽을 누르면 치대진다(다섯 번까지). 아래 단추로도 한 칸씩'],
      ['반죽 겉모습', '되면 부슬부슬 틈이 벌어지고, 알맞으면 찰진 덩이, 질면 번들거리고 벽에 물이 고인다'],
      ['쥐어 보기', '한 줌 쥐었다 펴면 덩이로 남거나 부서지거나 손가락 사이로 흘러내린다'],
      ['그림 칸 셋', '가라앉는 빠르기 · 물속 퍼짐 · 잡어가 꼬이는 정도'],
      ['배합 수첩', '국민 표준은 처음부터. 낚시점 주인에게 바닥 경단 · 표층 흩뿌림을, 어촌계 공동작업 뒤 잡어 피하기를 배운다. 카드를 누르면 가진 재료로 통을 채운다'],
    ],
  },
  {
    id: 'chum_406', round: 406, hidden: false, title: '밑밥 던지기 — 누른 만큼 멀리, 세 모양으로 난다',
    lede: '정해진 사거리는 없다. C를 오래 누를수록 멀리 가고, 밑밥은 덩이째 · 날다 깨짐 · 흩뿌림 중 하나로 날아간다.',
    rows: [
      ['힘', 'C를 누르는 동안 고리가 발치에서 바깥으로 나간다(약 1초에 끝까지). 마우스는 방향만. 끝까지 간 뒤 더 붙들면 고리가 떨리고 헛힘으로 조금 덜 나간다'],
      ['거리', '기본 주걱 끝까지 22m 언저리. 힘이 세면 최대 8% 더, 긴 밑밥 주걱은 10% 더'],
      ['정확', '긴 주걱이 가장 덜 흩어지고, 민첩(레벨이 오르면 오른다)이 높을수록 덜 흩어진다'],
      ['세 모양', '덩이째(물에 닿고 퍼짐 — 바닥 노리기) · 날다 깨짐(끝에서 몇 덩이로) · 처음부터 흩뿌림(표층에 넓게)'],
      ['깨지는 까닭', '세게 · 맞바람으로 던질수록, 밑밥이 너무 되거나 질수록 잘 깨진다. 잘 치대고 숙련이 오르고 주걱이 좋을수록 덩이를 지킨다'],
      ['원투 컵', '두 주걱을 한 번에 떠 단단히 감싼다 — 세게 멀리 던져도 덩이째 간다(한 번에 두 주걱이 준다)'],
      ['점도', '물은 한 칸씩 다섯 칸(가운데가 알맞음). 섞은 뒤 치대기 다섯 번까지. 시간이 지나면 말라 되어지니 해수를 한 칸씩 붓는다'],
      ['1인칭 팔', '팔꿈치는 아래로만 접힌다(경첩). 위팔은 화면 아래 바깥에서 들어오고, 소매는 손목 쪽이 가늘다'],
    ],
  },
  {
    id: 'chum_405', round: 405, hidden: false, title: '밑밥 — 빈손 주걱으로 던지고 물속에서 구름이 된다',
    lede: '찌를 지켜보는 동안 C로 밑밥을 던진다. 덩이는 물속에서 구름이 되어 흐르고, 미끼와 겹치면 입질이 는다.',
    rows: [
      ['던지기', 'C를 누르고 있으면 발치의 고리가 바깥으로 나가고, 떼면 빈손으로 그 자리에 던진다(406). 1인칭과 탑다운 기다림 창이 같다'],
      ['물속 구름', '물에 닿으면 구름처럼 풀려 천천히 가라앉고 조류를 따라 흐른다. 파우더는 오래 떠 있고, 경단은 빨리 바닥으로 간다(90초 남짓)'],
      ['찌 둘레 빛', '구름이 미끼가 지나는 자리와 겹치면 동조가 올라 입질이 늘고, 찌 둘레가 엷게 빛난다'],
      ['잡어 떼', '얕은 곳에 밑밥이 쌓이면 잡어 떼가 모여 미끼를 따먹는다. 조금 멀리 던지거나 쉬어 간다'],
      ['주걱', '기본 주걱(밑밥통에 딸림) · 긴 밑밥 주걱 · 원투 밑밥 컵(낚시용품점). 가방에 있으면 거리에 맞는 것을 저절로 쓴다 — 성질은 406 카드'],
      ['한 통', '넣은 재료만큼 주걱 수가 정해진다(파우더 한 봉 30 · 크릴 블록 12 · 압맥 10 · 옥수수 7). 한 번에 한 주걱'],
    ],
  },
  {
    id: 'cook_404', round: 404, hidden: false, title: '요리 효과 — 먹으면 몸에 듣는다',
    lede: '잘 만든 요리를 먹으면 효과 하나가 한동안 몸에 걸리고, 상태 창 아래에 칸으로 보인다.',
    rows: [
      ['덜 지침', '맑은 속 · 개운함 · 원기회복 · 회복식 · 여름 보양 · 잔칫날 같은 효과는 움직이고 일할 때 피로가 덜 쌓인다(6 ~ 12%). 앉아 쉬는 회복은 그대로다'],
      ['활력', '오징어볶음 — 달리고 자전거 탈 때 피로가 덜 쌓인다'],
      ['포만감', '매운탕 · 생선조림 · 꽁치조림 · 석쇠 고기 — 허기가 천천히 준다'],
      ['뜨끈한 속', '거제 대구탕 — 그동안 오한이 들지 않고, 추워도 허기가 더 빨리 줄지 않는다'],
      ['섬의 밥상', '제주 옥돔구이 — 그동안 입질이 조금 더 잦다(+8%)'],
      ['겹침', '같은 종류를 또 먹으면 더 센 쪽 · 더 긴 쪽이 남는다. 다른 종류는 함께 듣는다'],
      ['조건', '탄 요리에는 없고, 완성 직후 종합 완성도 60 이상이어야 붙는다. 전복죽 · 지역 요리 · 고기 구이 · 조개구이도 같다'],
      ['보양', '별 3개 이상 매운탕 · 지리 · 조개탕 · 장어구이 · 전복죽 · 대구탕 · 하모 샤부샤부는 따로 한동안 소모가 느려진다'],
      ['상태 칸', '효과마다 그릇 그림 칸 하나 — 아래 막대가 남은 몫, 마우스를 올리면 이름 · 듣는 것 · 남은 분'],
    ],
  },
  {
    id: 'farm_403b', round: 403, hidden: false, title: '산지가 다르면 칸도 다르다 — 「포항초」는 따로 쌓인다',
    lede: '특산 꼬리표가 붙은 농산물 · 가공품은 같은 물건이라도 산지가 다른 것과 한 칸에 섞이지 않는다.',
    rows: [
      ['칸', '포항에서 거둔 「포항초」와 가게에서 산 시금치는 가방에서 두 칸이다 — 섞여서 꼬리표가 지워지는 일이 없다'],
      ['같은 칸', '같은 고장에서 얻은 같은 물건 · 같은 등급끼리는 한 칸에 쌓인다'],
      ['쓸 때', '요리 · 의뢰 · 방앗간 · 갈무리 · 가공장 · 심기는 두 칸을 같은 물건으로 센다. 꼬리표 없는 칸부터 쓰고, 모자라면 특산 칸을 쓴다'],
      ['팔 때', '특산 칸만 특산 값을 받는다(산지 밖 가게면 택배 차익까지)'],
      ['가공품', '구룡포에서 찾은 과메기와 다른 데서 얻은 과메기도 칸이 다르다'],
      ['옛 저장', '예전에 받은 특산 칸은 불러올 때 그대로 특산 칸이 된다'],
    ],
  },
  {
    id: 'farm_403', round: 403, hidden: false, title: '다른 고장 빌린 밭 — 종묘사 옆 네 칸 · 사용료 · 그 고장 씨앗',
    lede: '빌린 밭이 종묘사 옆 빈 땅에 그려진다. 빌린 사람에게만 보이고, 그 고장의 비와 기온으로 자란다.',
    rows: [
      ['밭', '종묘사 옆 풀밭이나 마당에 네 칸 — 마당 텃밭처럼 손에 든 것으로 칸을 밟고 일한다'],
      ['사용료', '주 3,000원이 기한에 저절로 나간다. 하루 전에 손목시계가 울리고, 일지 「나날」의 「앞으로」에 남은 날이 있다'],
      ['밀리면', '새로 심지 못한다 → 두 주가 넘으면 물을 끊는다 → 네 주가 넘으면 다 된 것을 거둬 우편함으로 보내고 밭을 돌려받는다'],
      ['그 고장 씨앗', '「포항 시금치 씨앗」처럼 고장 이름이 붙은 씨앗 · 모종은 그 종묘사만 판다'],
      ['특산', '그 고장 씨앗을 그 고장 밭에서 거둘 때만 「포항초」 같은 특산이 된다'],
      ['날씨', '빌린 밭은 그 고장 비 오는 날 · 서리 날로 자란다(제주 · 부산은 서리가 늦다)'],
    ],
  },
  {
    id: 'farm_402', round: 402, hidden: false, title: '텃밭 칸 — 그림이 할 일을 말한다 · 칸 카드 · 나무 그늘',
    lede: '칸 위에 그림을 띄우지 않는다. 작물과 흙을 보고 할 일을 알아채고, 칸을 밟으면 밭 옆에 카드가 뜬다.',
    rows: [
      ['목마름', '잎이 처지고 빛이 바래며, 두둑 흙이 허옇게 갈라진다'],
      ['할 일', '포기가 기운다(지주) · 아랫잎이 누렇다(웃거름) · 감자가 드러난다(북주기) · 흰나비와 잎 구멍(방충망) · 참새(새 그물) · 싹이 촘촘하다(솎기) · 꽃대가 솟는다 · 고랑에 물이 고인다(두둑) · 흙에 서리(덮기)'],
      ['칸 카드', '단계 띠 · 거둘 때까지 남은 날 · 흙 물기와 알맞은 띠 · 지금 할 일(드는 것 · 모자라면 값 · 걸리는 시간) · 다음 할 일'],
      ['설정', '「놀이」 탭 — 텃밭 표시(그림만 · 모서리 점 · 할 일 그림) · 칸 카드(밟으면 · [F]를 누를 때)'],
      ['나무 그늘', '나무 갓 아래에는 밭을 낼 수 없다. 이미 그늘진 칸은 볕을 좋아하는 작물이 더디 자란다(산채는 그대로). 갓 아래에 서면 갓이 비친다'],
      ['키 큰 칸', '옥수수 · 지주 · 터널 뒤에 서면 그 칸이 비친다'],
    ],
  },
  {
    id: 'farm_401', round: 401, hidden: false, title: '텃밭 칸 — 마당과 같은 1px 그림',
    lede: '텃밭 칸과 작물이 둘레 마당과 같은 굵기의 점으로 그려진다.',
    rows: [
      ['흙', '두둑 두 줄과 고랑 · 흙덩이 · 젖으면 짙어지고 고랑에 물이 반짝인다'],
      ['작물', '잎마다 밝은 쪽과 그늘 · 짙은 테두리 · 땅에 닿는 그림자'],
      ['익음', '토마토 · 고추 · 가지 · 수박 · 참외 · 딸기 · 블루베리 열매 · 보리 · 옥수수 이삭이 익는 대로'],
      ['해 둔 일', '지주와 끈 · 방충망 · 부직포 · 검은 비닐 · 짚 · 북준 흙 · 유인망'],
      ['구획', '둘레는 나무틀'],
    ],
  },
  {
    id: 'near_400', round: 400, hidden: false, title: '가까워진 뒤의 말 — 짧은 말 뒤에 한 구절',
    lede: '사이가 가까워지면 같은 장면의 짧은 말이 조금 달라진다. 숫자는 보이지 않는다.',
    rows: [
      ['언제', '그 사람과 사이가 「따뜻함」 이상일 때'],
      ['어떻게', '원래 말 뒤에 한 구절이 붙는다 — 「…반나절은 더 간다. …너는 볼 줄 안다.」'],
      ['누가', '탁만수 · 정옥선 · 고만석 · 남궁현 · 모진주 · 연태오 · 오세찬'],
      ['배누리', '입부 전에는 주인공을 「아저씨」(여자 주인공은 「언니」), 입부하면 「어른 부원님」'],
      ['조행록 12장', '제주 서귀포항 — 여름 밤 한치'],
    ],
  },
  {
    id: 'prof_399', round: 399, hidden: false, title: '숙련도 — 머리 위로 떠오르고, 배우기 전 몫은 모아 둔다',
    lede: '이야기에서 배운 숙련도는 기술 그림과 함께 머리 위로 떠오른다. 배우지 않은 기술의 몫은 배우는 순간 붙는다.',
    rows: [
      ['머리 위', '기술 그림 + 「손질 손 +26」이 잠깐 떠올랐다 사라진다'],
      ['오른쪽 알림', '「손질 손 숙련 +26」 한 줄이 30초 남는다'],
      ['작은 몫', '던질 때마다 붙는 몫은 「캐스팅 숙련 +7」처럼 1분씩 묶는다'],
      ['단계', '단계가 오를 때만 황동 글 · 황동 테 · 소리로 크게'],
      ['보상 카드', '어느 기술인지 이름과 그림으로 적힌다'],
      ['미리 익힘', '배우지 않은 기술의 몫은 모아 두었다가 배우는 순간 붙는다'],
      ['일지 · 대화', '능력 수치를 말하지 않는다. 손에 남는 감각 한 줄만'],
      ['하트', '우호도가 오르면 그 사람 이름표 옆에 작은 빨간 하트가 떴다 사라진다. 집 · 가게 안에서는 머리 위 오른쪽. 내릴 때는 보이지 않는다'],
    ],
  },
  {
    id: 'boat_398', round: 398, hidden: false, title: '배와 낚시 줄 — 비키고, 닿으면 걷는다',
    lede: '매어 둔 배는 낚시 줄 자리에 서지 않는다. 지나가는 배는 찌를 비켜 돌고, 닿으면 그 낚시를 걷는다.',
    rows: [
      ['매어 둔 배', '낚시하는 사람의 줄 자리(앞 여섯 칸 · 양옆 한 칸)에는 배를 매지 않는다'],
      ['비키기', '뱃머리 앞 열 칸 · 옆 세 칸 안에 찌가 있으면 반대쪽으로 돈다'],
      ['닿으면', '인물은 감아 들이고, 내 기다림 창 · 거치대는 회수한다. 잃는 것은 없다'],
      ['1인칭', '같은 배가 바라보는 쪽을 지나가면 3D로 보인다. 싸우던 고기는 놓친다'],
      ['제주 장', '제주 장의 낚시 · 채집 · 위판 목표는 제주 바다에서 한 것만 센다'],
    ],
  },
  {
    id: 'talk_391', round: 391, hidden: false, title: '대화창 — 말은 따옴표, 몸짓은 밖',
    lede: '사람의 말만 따옴표로 감싼다. 몸짓은 따로 줄을 받는다.',
    rows: [
      ['몸짓', '말 앞뒤나 문장 사이의 몸짓은 따옴표 밖에 선다'],
      ['속말', '주인공의 속말은 괄호째로 찍힌다'],
      ['말끝', '주인공은 어촌계와 대회 심판에게 합니다체, 정옥선 · 도현수 · 고만석 · 바람 · 탁만수 · 나기범 · 서하린 · 짐 강 · 채금자 · 오가윤 · 송기백 · 마감기 · 오세린 · 유리아 · 마라에게 해요체'],
      ['아이 · 라이벌', '탁새벽 · 석독구 · 도현수에게도 반말하지 않는다'],
      ['게임 말', '인물은 레벨이나 몇째 장, 지역이 열렸다는 말을 하지 않는다'],
      ['고만석', '말이 짧다. 숫자 하나, 한 마디로 답한다'],
      ['서브 이야기', '부탁하는 사람 모두에게 해요체. 창고에서 단둘인 남궁현, 찌 장인 문필구, 길 건너 낚시점 차영배에게도 해요체. 어촌계 앞에서는 합니다체'],
      ['강두철', '수협 조합장은 「자네 · -네 · -게」 하게체 한 벌로 말한다'],
    ],
  },
  {
    id: 'jobscene_390', round: 390, hidden: false, title: '일감 — 맡기고, 일하고, 한마디',
    lede: '이야기에서 해 본 적 없는 일감은 고르면 짧은 장면으로 맺힌다. 품삯은 끝까지 듣고 나서 받는다.',
    rows: [
      ['맡기는 말', '그 사람이 자기 말투로 일을 맡긴다'],
      ['일하는 동안', '주인공의 속말과 일 소리가 지나간다. 이때는 말이 멈춘다'],
      ['끝 말', '끝내고 한마디. 끄덕이거나 웃거나 시선을 돌린다'],
      ['품삯', '끝 줄까지 다 읽으면 들어온다. 도중에 창을 닫으면 일하지 않은 것'],
      ['손으로 하는 일', '얼음 나르기는 들고 걷고, 공동작업은 놀이 창이다'],
    ],
  },
  {
    id: 'coop_389', round: 389, hidden: false, title: '공동작업 — 당기고 떼고 고른다',
    lede: '어촌계 공동작업은 계장의 한두 마디 뒤 손으로 하는 일 세 가지다. 잘한 만큼 품삯이 오르고, 끝나면 계장이 한마디 한다.',
    rows: [
      ['양망 보조', '앞사람이 몸을 뒤로 젖힐 때 같이 당긴다. 혼자 당기면 줄이 붉어지다 그물코가 터진다. 너울이 오면 앞사람이 기다린다'],
      ['걸린 것 떼기', '손을 올려 누르고 있으면 빠진다. 누른 채 홱 움직이면 터지고 고기가 상한다. 게는 오래 걸린다'],
      ['미역 고르기', '길고 검푸르고 구멍 없으면 상품. 짧거나 구멍 나거나 빛이 빠지면 하품. 누렇게 뜨거나 미역이 아니면 버림'],
      ['품삯', '잘함 1.2배 · 보통 그대로 · 서툶 0.7배. 그만두면 없다'],
      ['계장의 한마디', '등급과 가장 서툴렀던 곳 한 가지로 말이 갈린다'],
      ['언제부터', '「공동작업」 이야기를 받은 뒤부터 매일 같은 놀이'],
    ],
  },
  {
    id: 'ice_388', round: 388, hidden: false, title: '얼음 나르기 — 들고 걸어가 내려놓는다',
    lede: '정옥선 씨의 얼음 일은 상자를 받아 들고 정한 자리까지 걸어가 내려놓은 뒤, 돌아가 품삯을 받는 일이다. 처음 얼음을 날라 본 뒤에야 맡긴다.',
    rows: [
      ['갈 자리', '경매장 하역대 · 동명항횟집 · 관광수산시장 외할머니횟집 가운데 그날 하나. 정옥선 씨가 건물 이름으로 말한다'],
      ['품삯', '멀수록 더 준다(최대 세 배). 돌아가서 「다녀왔어요.」'],
      ['녹는 얼음', '먼 자리는 쉬지 않고 가면 버틴다. 늦으면 녹은 만큼 깎이되 절반 밑으로는 안 내려간다. 발밑 막대가 남은 얼음'],
      ['외출증', '상자 셋을 받아 세 횟집 문 앞에 하나씩. 하루 몫과 상관없다'],
      ['아버지의 마지막 장', '외출증 뒤 일지 조행록 맨 위에 아버지 글씨 한 장. 그다음부터 내 기록'],
      ['일감 이력', '일감은 그 사람과 처음 엮이는 이야기를 끝내야 뜬다'],
    ],
  },
  {
    id: 'note_386', round: 387, hidden: false, title: '머리 위 쪽지 · 외출증 · 홈타운 그림',
    lede: '부탁이 있는 사람 머리 위에는 압정으로 꽂은 쪽지가 뜬다. 홈타운 마당의 집 · 보건소 · 우물 · 데크 · 나무도 바깥 마을과 같은 입체 그림이 되었다.',
    rows: [
      ['압정 쪽지', '새 부탁이 있다'],
      ['도장 찍힌 쪽지', '맡은 일을 끝내러 가면 된다'],
      ['옅은 쪽지', '맡은 일이 아직 진행 중이다'],
      ['가까이 가면', '말을 걸 수 있는 거리에서는 쪽지가 사라진다. 바람이 세면 나부낀다'],
      ['건물 뒤', '쪽지는 건물보다 위에 그려 건물 뒤에 선 사람도 보인다'],
      ['보건소', '일곱 칸 × 네 칸 한 채. 문 앞에서 들어간다'],
      ['쪽지 두 장', '부탁이 둘 이상이면 뒤에 한 장이 더 꽂힌다. 미니맵 · 지도 표시도 같은 쪽지'],
      ['마을 밖 길', '버스 정류장에서 동쪽으로 차선 도로가 마을 밖으로 나간다. 들판에는 들풀과 나무가 더 섰다'],
      ['혼잣말 넘김', '「클릭 또는 Enter」 안내는 처음 한 번. 그 뒤는 ▼만'],
    ],
  },
  {
    id: 'guide_385', round: 385, hidden: false, title: '알려 주는 손 · 할 일 길 · 끝맺음 한 번',
    lede: '처음 여는 창은 흰 장갑 손이 직접 해 보이며 알려 준다. 할 일이 있는 곳까지는 발자국이 길을 내고, 이야기는 마지막 장면에서 곧장 끝맺는다.',
    rows: [
      ['흰 장갑 손', '누르기 · 두 번 · 올리기 · 끌기 · 휠 · 우클릭을 손이 먼저 해 보인다. 해 보면 대상이 반짝이고 결과가 떠오른다'],
      ['해설 상자', '짧은 말 한마디와 건너뛰기 · 다음. 키는 키캡으로 보인다'],
      ['할 일 화살표', '할 일이 화면 밖이면 가장자리 화살표와 거리, 화면 안이면 머리 위 핀'],
      ['발자국', '건물 · 물을 돌아가는 길로 다음 열 칸에 발자국이 흐른다'],
      ['지도 찾기', '전체 지도 위 칸에 이름을 치면 맞는 곳이 빛나고 목록이 선다. 범례 아이콘을 누르면 그 종류만'],
      ['끝맺음', '의뢰인과의 마지막 장면 뒤 곧장 끝내는 대본으로. 받은 것은 보상 카드 한 장'],
      ['홈타운 마당', '바다 · 모래 · 흙길 · 풀이 속초와 같은 1px 그림'],
      ['1인칭 시선', '한 걸음 뒤에서 넓게 본다. 팔은 두 마디'],
    ],
  },
  {
    id: 'fp3d_373', round: 373, hidden: false, title: '1인칭 낚시 — 3D 무대 · 허리 벨트 · 잡은 뒤 기록지 · 다친 몸',
    lede: '1인칭 낚시는 선 자리 둘레를 3D로 세운 무대다. 화면에는 허리 벨트 하나만 있고, 싸움 중에는 주인공이 혼잣말로 상황을 일러 준다. 고기를 올리면 들어 보이고, 돌려 보고, 기록지에 남긴다.',
    rows: [
      ['무대', '그 자리의 지형 · 건물 · 방파제 · 테트라포드와 실제 해 자리 · 바람. 입질까지는 게임, 싸움 · 랜딩은 3D 엔진이 굴린다'],
      ['허리 벨트', '아래 가운데 칸 넷 — 뜰채 N · 갸프 K · 가방 I · 어창 수. 평소엔 조금 흐리고 쓸 때가 되면 황동으로 빛난다'],
      ['ESC', '일시정지 메뉴(계속하기 · 환경설정 · 낚시 그만하기). 메뉴가 열린 동안 낚시가 멈춘다'],
      ['F1 · /', '조작 키 칩이 대 끝 · 릴 · 아래에 4초 떴다가 사라진다'],
      ['혼잣말', '상황이 바뀌면 한 줄 — 「솟구친다. 대를 낮춰 받아 주자」. 키 칩이 붙는다. 같은 말은 10초 안에 다시 하지 않는다'],
      ['뜰채 · 갸프', '허리 칸에 차면 곧바로, 가방에 있으면 2.5초. 이빨 고기는 그물을 찢고, 무거우면 자루 마디가 꺾인다. 갸프 자국은 값을 10 ~ 20% 깎는다'],
      ['뜰채 뜨기', '테를 고기 앞 물에 담가 두고 대로 고기를 테 위로 끌어온다. 테 위 수면 고리가 초록이면 뜬다.'],
      ['갸프 찍기', '고기가 지치면 갸프를 꺼내 갈고리를 고기 밑 물에 담가 둔다. 대로 고기를 끌어와 아가미 뒤가 갈고리 위에 오면 수면 고리가 초록이 된다. 그때 밑에서 손 쪽으로 쓸어 찍는다. 노랑은 몸통이라 살이 상한다'],
      ['물속 그물', '깊이 든 테와 그물은 물빛에 섞여 흐리고, 자루가 물에 드는 자리에 물결이 인다. 담그면 시선이 테 쪽으로 가까워진다'],
      ['들어 보이기', '올린 고기를 턱 잡고 들어 보이며 퍼덕인다. Space로 건너뛴다'],
      ['돌려 보기', 'H = 손을 감추고 고기만 끌어 돌린다(Shift 끌기 · 휠 = 굴림). 「다음」으로 기록지'],
      ['기록지', '사진 · 날짜 · 장소 · 물때 · 크기 · 등급 · 성향 · 바늘 자리. 1 어창 · 2 가방 · 3 놓아주기 · 4 놓친 채비. 고르기 전에는 나가지 않는다'],
      ['성향 · 바늘', '잡은 고기 상세보기와 일지에 남는다. 목구멍까지 삼킨 고기는 놓아줘도 살기 어렵다(35%) — 놓아주기 확인 창에 「삼켰다」'],
      ['신발', '운동화 1 · 갯바위 단화 0.45 · 스파이크 0.32 · 장화 0.8 — 미끄러지는 정도'],
      ['단속', '방파제 테트라포드 위는 출입통제 — 단속원이 지나면 100만 원. 금지체장 고기를 갸프로 찍으면 단속원이 지날 때 80만 원'],
      ['젖음', '너울에 젖은 채 나가면 필드에서도 한동안 젖어 있고, 추운 날이면 오한 확률이 오른다'],
      ['다친 몸', '넘어지면 출혈 · 손목 염좌 · 발목 염좌 · 골절이 몸 상태로 남는다(붕대 · 부목). 골절이면 「심각한 골절로 낚시를 할 수 없다!」 — 나을 때까지 던지지 못한다'],
      ['체력', '1인칭의 체력은 게임 체력이다. 칸은 없고, 다쳤을 때 체력이 반 · 3할 · 1할 5푼 아래로 내려가면 주인공이 혼잣말로 알린다. 피를 흘리며 싸우면 1분에 1.5씩 더 빠진다'],
      ['대 놓침', '미끄러지며 대를 놓치면 셋에 하나꼴로 초릿대가 부서진다. 싸우던 중이면 줄이 터지고 고기는 달아난다'],
      ['릴 감기', '손잡이는 맨 위에서 대 끝 쪽(앞)으로 넘어가 아래로 내려오고 몸 쪽으로 돌아온다'],
      ['싸움 반고리', '「낚시 싸움 도움」을 켜면 싸우는 동안 릴 왼쪽 위에 반고리 — 띠는 줄 장력(초록 · 황동 · 빨강), 흰 눈금은 드랙, 바깥 황동 줄은 권하는 드랙, 가운데는 드랙 칸'],
      ['놓친 순간', '한마디와 잃은 채비 그림만 뜨고 짧게 흔들린 뒤 2초 뒤 필드로. 끊어진 곳 · 잃은 것은 그날 일지에'],
      ['기다림 창', '찌 · 원투를 던지면 그 자리에 선 채 작은 창으로 찌 · 초릿대를 본다. 창 테두리가 깜빡이면 우클릭으로 챔질 — 걸리면 1인칭 싸움. 창을 누르면 1인칭으로 보고, 걸으려 하면 채비를 거둘지 묻는다. 루어 · 에깅은 바로 1인칭'],
      ['거치대 창', '원투 봉돌이 바닥에 닿은 뒤 걸어 나가면 발 앞에 거치대를 세우고 대를 걸어 둔다. 기다림 창은 화면 위 거치대 창 줄로 접힌다 — 걸어 둔 대마다 그 순간의 바다를 찍은 작은 창. 입질이면 테두리가 깜빡이고 초릿대가 까딱, 고기가 걸리면 크게 휘어 들썩인다. 그 대 앞에서 [F]로 잡으면 손에 든 대의 기다림 창 · 걸린 대는 곧바로 1인칭 싸움. 1인칭에서는 왼쪽 위 모서리에 보인다'],
      ['화면 흔들림', '설정 「화면」 탭에서 끄면 놓친 순간 · 장비 고장 · 해루질 · 입질 손맛 · 고기 몸부림에도 화면이 흔들리지 않는다'],
      ['옆으로 달릴 때', '두 수 다 맞다. 반대로 눕히면 머리가 돌아 빨리 지친다(하중은 드랙이 받는다). 따라 눕히면 힘이 빠지지만 고기는 계속 달려 줄이 나간다. 그쪽에 테트라포드 · 바위가 있으면 반대로'],
      ['곧게 겨눔', '대 끝을 고기 쪽으로 곧게 겨눠 대가 휘지 않으면 몸부림이 줄에 그대로 가서 잘 터진다. 대를 세워 휘게 한다'],
      ['숫자 창 릴', '라인 카운터 릴(레드씨 150 카운터 · 카이젠 지깅 300 카운터 · 오션지거 2000 CT)이면 릴 아래에 풀린 줄이 뜬다 — 액정은 0.1m, 숫자 바퀴는 1m'],
    ],
  },
  {
    id: 'cast_371', round: 371, hidden: false, title: '던지기 — 떼고, 황동에서 한 번 더',
    lede: '누르면 대가 젖혀지고, 떼면 휘두른다. 휘두르는 도중 대 끝이 황동 칸을 지날 때 한 번 더 누르면 원줄이 풀려 날아간다.',
    rows: [
      ['누르기', 'C 또는 왼쪽 버튼. 누르는 동안 힘이 한 번 차오르며 대가 뒤로 젖혀진다'],
      ['떼기', '휘두르기 시작한다. 젖히는 동안 대 끝 길 위의 황동은 겨눈 곳까지 닿는 힘이다'],
      ['세 고리', '누르는 동안 땅에 조준 띠와 고리 셋이 뜬다. 가운데는 맞게, 하늘색은 일찍, 주황은 늦게 놓았을 때 떨어질 자리다'],
      ['황동 칸', '그 힘으로 가장 멀리 가는 순간이다. 처음엔 넓고 던질수록 좁아진다. 칸 안에서 누르면 그 순간 쪽으로 조금 당겨 준다'],
      ['누른 자리', '누르면 호 위에 1초 남는다. 황동 안이면 초록, 밖이면 빨강. 호의 뒤쪽이 일찍, 앞쪽이 늦게다'],
      ['거리', '떨어진 자리 위에 뜬다. 그 장비로 가장 멀리 던졌으면 「새 기록」(설정 「화면」에서 끈다)'],
      ['던지기 빠르기', '「첫 캐스팅」 전에는 황동 가까이에서 화면이 느려진다. 끝낸 뒤에는 장비창 「던지기」 칸에서 느리게와 빠르게를 고른다. 빠르게는 대를 젖히는 것도 빠르다'],
      ['한 번 더', '휘두르는 도중 황동 칸에서 누르면 정투다. 이르면 높이 떠 짧고, 늦으면 낮게 깔린다. 끝까지 안 누르면 채비가 대 끝을 감아 돌고 매달린다'],
      ['날아가는 채비', '대 끝에서 쏘지 않는다. 휘두르는 동안 대 끝에 끌려오던 채비가 놓는 순간 제 속도로 날고, 줄은 풀려 나가며 배가 지고 늦게 내려앉는다'],
      ['페더링', '날아가는 동안 C를 누르고 있으면 줄이 덜 나가 짧게 떨어진다'],
      ['찌 채비', '무거운 구멍찌가 앞서고 봉돌 · 미끼가 따라온다. 뒤따르던 쪽이 따라잡으면 엉킨다'],
      ['베이트 릴', '가벼운 채비를 세게 던지면 스풀이 줄보다 빨리 돌아 백래시가 난다'],
      ['오버헤드', '처음부터 쓰는 자세. 머리 위로 곧게 휘두르고 대는 앞 45°에서 멈춘다'],
      ['쓰리쿼터', '이야기 「만리포 서프」를 끝내면 배운다. 장비창 미리보기의 「던지기」 칸에서 고른다. 몸을 옆으로 돌려 대 끝을 뒤 땅 가까이 내렸다가 비스듬히 휘두른다'],
      ['쓰리쿼터의 득실', '던질수록 익어 최대 30% 더 멀리 간다. 때를 놓치면 옆으로 더 샌다. 뒤와 옆이 좁으면 오버헤드로 던진다. 무거운 봉돌에 가는 원줄이면 휘두르다 끊긴다'],
      ['감아 들이기', '걷어 들이는 채비는 감는 만큼 줄을 따라 끌려온다. 늘어진 줄이 먼저 펴지고, 팽팽해지면 떨어진 자리에서 채비가 온다. 찌는 물결 자국을 남기고, 봉돌과 루어는 물속으로 온다'],
      ['대가 몸 뒤', '대를 쥔 손이 몸의 반대쪽(오른손이면 왼쪽 위 · 왼쪽 · 왼쪽 아래)이면 대는 몸과 머리 뒤로 지난다. 위 · 아래를 볼 때는 젖힌 대가 머리 뒤로 지난다'],
    ],
  },
  {
    id: 'dine_370', round: 370, hidden: false, title: '식당 — 갈래 여덟 · 탁자 · 구워 먹기',
    lede: '음식점은 이름과 자리에 따라 여덟 갈래로 나뉜다. 갈래마다 메뉴 · 여는 시간 · 탁자 · 손님이 다르다.',
    rows: [
      ['갈래', '횟집 · 고깃집 · 조개구이 · 국밥 · 백반 · 포차 · 중식 · 분식. 이름으로 모르면 바닷가 가까이는 횟집 · 조개구이, 안쪽은 백반 · 고깃집이 많다'],
      ['여는 시간', '횟집 11 ~ 22시 · 고깃집 17 ~ 24시 · 조개구이 17 ~ 02시 · 국밥 24시간 · 백반 7 ~ 21시 · 포차 18 ~ 03시 · 중식 11 ~ 21시 · 분식 10 ~ 22시'],
      ['탁자', '노포 고깃집은 드럼통 · 고깃집과 조개구이는 가운데 석쇠 탁자 · 포차는 플라스틱 원탁에 빨간 의자 · 국밥 · 백반 · 횟집은 좌식 · 중식은 회전 원탁'],
      ['구워 먹기', '석쇠 탁자 의자에 앉아 고른다. 연탄 화덕은 연료가 끝없고 바람을 안 탄다. 방을 나가면 석쇠는 비운다'],
      ['고기', '생삼겹살 · 목살 · 양념 소갈비 · 흑돼지(제주) — 1인분 날것. 식자재마트 삼겹살 300g은 캠핑 화구에도 굽는다'],
      ['쌈', '상추 · 깻잎을 곁들이면 한 끼가 든든해진다. 텃밭 상추 · 깻잎도 같은 재료다'],
      ['조개구이 상차림 값', '가게 조개 모둠 없이 앉으면 4,000원을 한 번 내고 잡아 온 조개 · 생선을 굽는다'],
      ['손님', '갈래의 붐비는 때 · 금토 저녁 · 비(국밥 · 포차는 늘고 나머지는 줆) · 축제를 따라 찬다. 앉을 자리 둘은 늘 남는다'],
    ],
  },
  {
    id: 'rod_carry_369', round: 369, hidden: false, title: '대를 들고 뛸 때 — 감김 · 부딪힘 · 거두기',
    lede: '걸을 때는 아무 일도 없다. 대를 세워 들고 뛰면 대 끝이 상할 수 있다.',
    rows: [
      ['줄 감김', '매단 채비가 크게 흔들리면 줄이 대 끝에 감긴다. 뛰다 급히 멈추거나 돌 때, 바람이 셀수록 잦다'],
      ['감긴 채 던지기', '풀지 않고 던지면 초릿대가 부러질 수 있다. 부러지지 않아도 채비가 나가지 않는다'],
      ['무거운 채비', '대가 받는 무게보다 무거운 봉돌이나 지그를 매단 채 뛰면 흔들려 대 끝을 때린다'],
      ['부딪힘', '뛰다 벽 · 나무에 부딪히거나 가지 밑을 지나거나 뛰어 와서 문으로 들어가면 대 끝이 닿는다'],
      ['뽑기식과 꽂기식', '접는 뽑기식 대는 초릿대가 안으로 들어가 대개 끝 가이드만 깨진다. 꽂기식은 초릿대가 드러나 있다'],
      ['끝 가이드 깨짐', '대는 계속 쓸 수 있지만 줄이 빨리 닳고 조금 덜 나간다. 수리점에서 갈아 끼운다'],
      ['거두기 [H]', '누를 때마다 훅 키퍼에 걸기 · 끝까지 감아올리기 · 다시 내리기. 줄이 감겼으면 서서 푼다'],
      ['훅 키퍼와 감아올리기', '훅 키퍼에 걸면 흔들리는 사고가 없다. 감아올리면 감기지 않지만 무거운 봉돌은 끝 가이드를 두드린다'],
      ['바람', '매단 찌는 실제 바람을 따라 옆으로 흔들린다. 가벼운 찌일수록 많이 날린다'],
    ],
  },
  {
    id: 'pets_368b', round: 368, hidden: false, title: '하네스 — Y자 · H자 · 조끼',
    lede: '목줄 말고도 몸에 채우는 하네스가 셋 있다. 몸집에 맞는 치수만 채울 수 있다.',
    rows: [
      ['세 가지', 'Y자는 가슴을 Y로 감싸 어깨가 자유롭다. H자는 목과 가슴 두 띠라 입히기 쉽다. 조끼는 몸통을 천으로 감싸 목에 걸리는 힘이 가장 적다'],
      ['치수', '소형 · 중형 · 대형. 지금 몸무게로 정해지고, 강아지 때는 작은 치수를 입는다. 자라면 다시 사야 한다'],
      ['채우기', '집에서 「산책 가자」를 누르면 무엇을 채울지 고른다. 줄은 그대로 있어야 하고, 하네스를 채우면 줄이 등 고리에 걸린다'],
      ['파는 곳', '사이소와 동물병원'],
      ['줄은 손에서', '줄은 주인의 손에서 나간다. 다른 것을 들고 있으면 빈손으로 쥔다'],
      ['줄이 몸 뒤로', '줄이 사람이나 개의 몸 · 머리 뒤로 지나가면 그 부분은 가려진다. 개가 앉거나 엎드리면 줄 끝도 등 위 고리를 따라 간다'],
      ['줄이 나무 뒤로', '줄 한쪽만 나무나 집 뒤로 들어가면 그 토막만 가려진다'],
      ['고개 숙인 자세', '바닥에 코를 댈 때는 앞몸을 낮추고 앞다리를 굽힌다. 꼬리에서 등, 목, 머리까지 한 곡선으로 이어진다'],
    ],
  },
  {
    id: 'pets_368', round: 368, hidden: false, title: '산책 — 목줄 · 냄새 · 텃밭 지키기',
    lede: '강아지는 목줄을 매고 함께 걷는다. 코로 숨은 것을 찾고, 밤에는 텃밭을 지킨다.',
    rows: [
      ['산책 나서기', '집에서 강아지에게 「산책 가자」. 목줄이 있어야 하고, 맹견은 입마개도 씌운다. 문을 나서면 곁을 따라오고 집에 들어오면 끝난다'],
      ['돌아서기', '주인이 돌아서 반대로 걸으면 강아지도 일어나 주인 쪽을 보고 따라온다. 줄에 끌려올 때도 걷거나 뛴다'],
      ['풀어 주기', '모래밭과 풀밭에서만 목줄을 푼다. 공을 던지면 물어 오고, 부르면 정과 훈련만큼 돌아온다'],
      ['냄새', '바람이 불어오는 쪽의 냄새를 멀리 맡는다. 숨은 해루질 · 산나물 자리, 누가 떨어뜨린 물건을 찾아 줄을 당긴다'],
      ['잃은 물건', '이웃 몇이 잃어버린 물건을 찾아 달라고 한다. 산책길에 강아지 코로만 찾을 수 있다'],
      ['배변봉투', '걷다 보면 볼일을 본다. 봉투로 치우지 않고 두면 본 사람이 언짢아한다'],
      ['하루 걸음', '몸집과 품종마다 걸어야 할 만큼이 있다. 채우면 기운이 나고, 거르면 처지고 살이 찐다'],
      ['다른 개', '개를 데리고 걷는 이웃이 있다. 곁에 가면 성격대로 인사한다'],
      ['텃밭 지키기', '밤에는 고라니 · 멧돼지 · 도둑이 올 수 있다. 집 개가 짖어 쫓고, 없으면 허수아비와 울타리 그물이 조금 막는다'],
    ],
  },
  {
    id: 'pets_367', round: 367, hidden: false, title: '늦게 만나는 아이들 — 사연 · 브리더 · 맹견 허가',
    lede: '몇몇 품종은 보호소에 오르지 않는다. 사정이 생긴 이웃의 부탁, 병원 게시판의 공고, 등록 브리더로 만난다.',
    rows: [
      ['사연이 들어오는 때', '첫 아이와 일주일 넘게 지내고 정이 깊어지면 첫 사연이 들어온다. 그 뒤로 며칠마다 하나씩'],
      ['이웃의 부탁', '사정이 생겨 더는 못 키우게 된 이웃이 「무슨 일 있으세요?」에 사연을 털어놓는다. 데려가면 쓰던 이동장과 사료를 넘겨준다'],
      ['병원 게시판', '불법 번식장 · 투견장에서 구조된 아이, 번식을 마친 은퇴묘의 공고가 붙는다. 어느 고장 병원에서든 본다. 입양비 100,000원'],
      ['등록 브리더', '게시판의 안내를 들으면 부산 감천 동물병원에서 등록 브리더의 새끼를 넘겨받을 수 있다. 두 달 넘게 어미 곁에서 큰 아이만. 값은 실제 시세'],
      ['맹견 사육허가', '핏불테리어는 병원 접수대에서 다섯 단계 — 동물등록, 중성화, 책임보험, 기질평가, 소유자 교육. 밖에서는 입마개와 짧은 줄'],
      ['허가의 이득', '다섯 단계를 마치면 집 아이 모두 진료비와 약값이 반으로 줄고, 훈련이 두 배로 빨라진다. 개를 무서워하던 이웃들의 말도 달라진다'],
    ],
  },
  {
    id: 'pets_366', round: 366, hidden: false, title: '동물병원 — 진료 · 보호소 · 첫 강아지',
    lede: '고장마다 동물병원이 하나씩 있다. 아픈 아이를 진료하고, 집 없는 아이를 보호하고, 잠시 맡아 준다.',
    rows: [
      ['이동장', '아이는 이동장에 넣어 데려간다. 이동장(9kg까지)과 큰 켄넬(40kg까지) — 넣으면 몸무게가 짐 무게에 든다. 집에 들어오면 나온다'],
      ['진료', '접수대에서 진료 15,000원. 아프면 약을 지어 준다(하루 3,000원 · 첫날은 병원에서). 접종이 안 됐으면 함께 맞히고 동물 등록도 해 준다'],
      ['병', '날것 · 상한 것 · 과식은 배탈, 털 관리 · 목욕 · 화장실을 오래 미루면 피부병. 약은 집에서 하루 한 번 먹인다. 약 없이도 낫지만 더 오래 걸린다'],
      ['보호 칸', '병원 안 보호 칸의 아이들은 고장마다 매주 월요일 바뀐다. 입양비 100,000원(접종 · 중성화 · 등록 포함)'],
      ['맡기기', '병원 · 속초 탁새벽네 공방 · 서귀포 해녀 모녀 집에 맡길 수 있다. 맡긴 아이는 그 집에 있고 언제든 데려온다'],
      ['첫 강아지', '고양이가 식구가 되고 며칠 뒤, 속초 방파제 난간에 강아지가 묶여 있다. 목줄을 풀어 동물병원에 데려가면 열흘 동안 주인을 찾는다. 아무도 오지 않으면 입양비 없이 데려간다'],
    ],
  },
  {
    id: 'pets_364', round: 364, hidden: false, title: '반려동물 — 고양이와 강아지',
    lede: '고양이 한 마리와 강아지 한 마리까지 집에서 함께 산다. 품종마다 생김새와 성격이 다르고, 날이 갈수록 자란다.',
    rows: [
      ['품종', '고양이 10 · 강아지 12. 몇몇 품종은 이야기가 깊어져야 만난다'],
      ['함께 살기', '고양이 하나 · 강아지 하나까지. 새 아이를 들이면 앞 아이는 이웃이 맡아 준다'],
      ['돌봄', '배부름 · 정 · 기분 · 기운 · 털 상태. 게임을 끈 동안은 그대로다'],
      ['나이', '하루가 한 달이다. 새끼 · 청소년 · 다 큰 모습 · 늙은 모습이 따로 있다. 늙어도 떠나지 않는다'],
      ['하루', '고양이는 새벽과 해 질 녘에 뛰어다닌다. 비 오면 창가, 천둥이면 숨는다. 맑은 낮엔 햇빛 드는 바닥에 눕는다'],
      ['마중', '집에 들어오면 강아지가 달려와 반긴다. 오래 비울수록 더 반긴다'],
      ['이름', '반려동물 앞에서 [F] → 이름 짓기'],
    ],
  },
  {
    id: 'interior_363', round: 363, hidden: false, title: '실내 — 바깥과 같은 크기 · 같은 그림',
    lede: '집과 가게 안도 바깥 마을처럼 한 칸이 1m이고, 가구와 진열대가 입체로 그려진다.',
    rows: [
      ['크기', '바닥 한 칸이 1m다. 침대 · 냉장고 · 진열대가 사람 키에 맞는 크기로 선다'],
      ['내 집', '방이 넓어졌다(16 × 13칸). 가구는 방향마다 입체 그림이 있고 배치 모드에서도 그 그림을 든다'],
      ['가게', '편의점 · 마트 · 식당 · 낚시점 · 보건소 · 위판장이 모두 넓어졌다. 진열 상품 색은 가게마다 다르다'],
      ['앉기', '의자 · 소파 · 대기 의자 · 방석의 앉는 높이에 맞춰 앉는다. 등을 보이고 앉으면 등받이가 몸 앞에 온다'],
      ['라디오', '원탁 위에 놓여 있다'],
      ['옛 저장', '내 집 가구는 새 방의 기본 자리로 돌아간다. 산 가구는 넣어 둔 가구로 옮겨진다'],
    ],
  },
  {
    id: 'cast_362', round: 362, hidden: false, title: '던지기 — 황동에서 떼면 정투',
    lede: '낚싯대를 던질 때 대가 실제 길이로 보이고, 대 끝이 그리는 길 위의 황동 칸에서 떼면 겨눈 곳에 떨어진다.',
    rows: [
      ['힘 모으기', '누르고 있으면 대가 뒤로 젖혀진다(371부터 한 번만 차오른다). 대 끝이 지나는 길에 점선이 그려진다'],
      ['황동 칸', '겨눈 곳까지 닿는 힘이다. 371부터 정투는 휘두르는 도중 한 번 더 누르는 때가 정한다'],
      ['벗어나면', '조금 벗어나면 옆으로 샌다. 약하게 떼면 짧게 떨어지고, 크게 벗어나면 줄이 엉킨다. 베이트릴은 세게 떼면 백래시가 난다'],
      ['젖히기', '누른 채 몸 쪽으로 끌어당기면 더 젖혀 멀리 간다. 뒤에 건물이 있으면 걸릴 수 있다'],
      ['채비마다', '찌는 높고 부드럽게, 원투는 크게 넘겨 낮고 길게, 루어는 짧고 빠르게 옆으로, 에기는 빠르게 던진다'],
      ['날아가는 채비', '실제 채비 모양으로 난다. 찌 아래 봉돌이 뒤따르고 루어는 빙글 돈다. 줄은 바람 쪽으로 휜다'],
    ],
  },
  {
    id: 'rod_reel_361', round: 361, hidden: false, title: '세워 든 낚싯대 — 릴과 대 끝의 찌',
    lede: '들고 걷는 낚싯대에 끼운 릴이 보이고, 대 끝에는 짧은 줄로 찌가 매달려 걸을 때 덜렁인다.',
    rows: [
      ['릴', '끼운 릴의 생김새대로 보인다. 스피닝 · 베이트 · 양축 · 큰 트롤링 릴이 서로 다르다'],
      ['매다는 것', '채비대로 매단다. 찌를 달았으면 그 찌, 루어 채비면 루어, 봉돌 채비면 봉돌이 매달린다. 빈 대에는 아무것도 없다'],
      ['머리 뒤', '배 앞에서 곧게 든 대는 큰 머리가 아래쪽을 가려, 어느 쪽을 보든 대는 머리 위로만 보인다'],
      ['흔들림', '걸으면 뒤로 끌리고, 멈추면 앞으로 흔들리다 잦아든다. 방향을 바꾸면 휙 돈다'],
    ],
  },
  {
    id: 'rod_carry_360', round: 360, hidden: false, title: '낚싯대는 세워 든다',
    lede: '낚싯대를 들고 걸을 때는 접은 대를 배 앞에서 세워 든다. 던지고 감을 때만 앞으로 뻗는다.',
    rows: [
      ['들고 걷기', '쥔 손은 배 앞이고 대는 살짝 뒤로 기운다. 앞에서 보면 대가 턱 아래로만 보이고 머리 위로 끝이 나온다. 뒤에서 보면 뒤통수 위로 보인다'],
      ['던지기 · 감기', '낚시 자세에서는 지금처럼 대를 앞으로 뻗는다'],
      ['쥔 손', '낚싯대 · 뜰채 같은 든 것은 오른손에 든다. 우산은 오른손 · 왼손을 고를 수 있다'],
    ],
  },
  {
    id: 'clothing_359', round: 359, hidden: false, title: '패딩 · 우비 · 우산 — 주인공의 겉옷',
    lede: '주인공도 날씨에 맞춰 겉옷을 사 입는다. 패딩은 추위를, 우비와 우산은 비를 막는다.',
    rows: [
      ['겉옷', '패딩 점퍼 · 경량 패딩 조끼 · 우비 · 우산'],
      ['따뜻함', '패딩은 두 겹, 조끼는 한 겹. 비에 젖으면 몸이 빨리 식는데 우비 · 우산이 그것을 막는다'],
      ['우산', '오른손이나 왼손에 들고 있으면 비 올 때 저절로 편다. 가방에만 있으면 펴지 않는다. 낚시 · 채집 · 자전거 · 실내에서는 접는다. 바람이 센 날은 펴지 않는다. 우비를 입으면 두 손이 자유롭다'],
      ['우산 모양', '옆에서 본 반원 돔. 지름은 사람 폭의 두 배이고 살 끝은 뾰족하다. 손잡이 · 대 · 갓이 한 직선이고 갓은 대와 직각이다. 배 앞에서 쥐고 살짝 뒤로 기울여 들어, 앞에서 보면 대가 머리 뒤로 숨고 뒤에서 보면 뒤통수 위로 보인다. 보는 방향마다 갓을 다시 그린다'],
      ['빗방울', '비가 오면 갓의 살 끝에서 물방울이 똑똑 떨어져 땅에서 튄다. 마을 사람의 우산도 같다'],
      ['닳기', '밖에서 입은 시간만큼 닳고, 비가 오면 두 배로 닳는다. 다 닳으면 따뜻함 · 방수가 절반이다'],
      ['수선', '옷가게 · 브랜드 매장의 「수선하기」. 그 브랜드 옷은 그 브랜드 매장에서 반값이다. 일회용 우비 · 비닐우산은 고치지 않는다'],
    ],
  },
  {
    id: 'clothing_shops_359', round: 359, hidden: false, title: '옷가게와 브랜드 매장',
    lede: '겉옷은 여러 가게에서 판다. 싼 옷은 금방 닳고 모양이 투박하고, 브랜드 옷은 비싸지만 오래 간다.',
    rows: [
      ['사이소', '싼 아웃도어. 한 색이고 무겁다'],
      ['편의점', '일회용 우비와 비닐우산'],
      ['낚시용품점', '낚시 전문 「갯바위 ROCKLINE」의 패딩 · 우비'],
      ['옷가게', '여러 브랜드의 겉옷과 우산'],
      ['브랜드 매장', '한 브랜드만. 「해안선 TIDEWAY」(중가) · 「갯바위 ROCKLINE」(낚시) · 「먼바다 FARSEA」(고급)'],
      ['자리', '속초 둘 · 여수 · 부산 감천 · 울산 · 포항 · 제주시. 미니맵에 점퍼 아이콘'],
    ],
  },
  {
    id: 'char_create_359', round: 359, hidden: false, title: '캐릭터 만들기 — 네 탭 · 끄는 막대 · 나이',
    lede: '몸 · 얼굴 · 머리 · 옷과 이름 네 탭에서 고른다. 막대는 끌어서 맞추고, 되돌리기를 누르면 기본으로 돌아간다.',
    rows: [
      ['미리보기', '입체 인형이 네 방향으로 바로 보인다. 걷기 · 달리기는 누르면 그려진다'],
      ['머리', '머리 모양 열둘 · 끝 모양 · 앞머리 길이 · 수염 모양'],
      ['나이', '20 ~ 40세. 이야기 속 나이와 햇수가 고른 나이를 따라간다'],
      ['무작위', '막대는 기본값 가까이에서만 바뀐다'],
    ],
  },
  {
    id: 'vox_npcs_358', round: 358, hidden: false, title: '마을 사람도 입체 인형으로 선다',
    lede: '이야기 인물과 가게 주인 · 지나가는 사람이 주인공과 같은 입체 인형 그림으로 선다. 아이는 몸이 작고 어르신은 등이 조금 굽는다.',
    rows: [
      ['이야기 인물', '한 사람씩 따로 그렸다. 얼굴 · 머리 · 옷이 사람마다 다르다'],
      ['가게 주인 · 지나가는 사람', '하는 일에 맞는 차림을 입는다. 시장은 앞치마와 장화, 바닷가는 낚시 조끼와 모자, 놀러 온 사람은 배낭'],
      ['옷 색', '같은 차림이라도 사람마다 옷 색이 다르다'],
      ['나이', '아이는 머리는 그대로이고 몸이 작다. 청소년은 조금 작다. 어르신은 앞으로 조금 숙인다'],
    ],
  },
  {
    id: 'pontoon_357', round: 357, hidden: false, title: '부잔교 — 물때로 오르내리는 물 위 데크',
    lede: '항구 안벽과 부두 끝에 물에 뜬 데크가 생겼다. 연결 다리를 타고 내려가 데크 끝에서 낚시한다. 데크는 물이 빠지면 함께 내려가고, 파도와 지나가는 배의 물결에 출렁인다.',
    rows: [
      ['어디에', '고장마다 항구 안벽 · 부두 끝에 여덟 곳. 작은 배가 한 척씩 매여 있다'],
      ['물때', '만조에는 안벽 가까이 떠 있고 간조로 갈수록 내려간다. 연결 다리도 그만큼 기운다'],
      ['고장마다', '서해(인천 · 태안)는 많이 내려가고 동해(속초 · 포항 · 울산 · 울릉 · 독도)는 조금만 내려간다'],
      ['출렁임', '그날 파도와 배 물결이 지나갈 때 데크 · 매어 둔 배 · 그 위에 선 사람이 같이 출렁인다'],
      ['낚시', '데크 가장자리에서 그대로 던진다'],
    ],
  },
  {
    id: 'town_3d_356', round: 356, hidden: false, title: '마을이 입체로 구워졌다 — 건물 여덟 모양 · 밤 창 불',
    lede: '건물 · 차 · 배 · 소품 · 테트라포드를 입체 모형으로 만들어 1px 도트로 구웠다. 건물은 자리와 쓰임에 따라 여덟 모양으로 서고, 밤에는 창마다 불이 켜지고 꺼진다.',
    rows: [
      ['건물 모양', '어촌 슬래브집(칼라강판 맞배 · 평지붕 옥상) · 붉은 벽돌집 · 다세대 빌라 · 펜션 · 상가주택 · 횟집 · 모텔 · 창고'],
      ['어디에 무엇이', '바닷가 · 시장 둘레는 어촌 슬래브집이 많고, 안쪽은 벽돌집 · 빌라가 섞인다. 모래사장 가까이에는 펜션이 있다'],
      ['1층', '문 · 창 · 간판(조명 둘) · 차양 · 횟집 수조 · 창고 셔터 · 창 커튼까지 건물과 한 그림이다'],
      ['밤 창 불', '저녁에는 창이 많이 켜지고 새벽으로 갈수록 하나씩 꺼진다. 가끔 텔레비전 푸른빛이 새어 나온다'],
      ['그대로인 것', '걷는 길 · 문 자리 · 부딪히는 자리는 전과 같다 — 그림만 바뀌었다'],
    ],
  },
  {
    id: 'seaside_356', round: 356, hidden: false, title: '방파제와 바닷가 — 틈 바닷물 · 물보라 · 노란 방지턱 · 과속방지턱',
    lede: '방파제 테트라포드 틈으로 바닷물이 들고, 파도가 높은 날에는 물보라가 잦다. 바닷가 길에는 차가 떨어지지 않게 노란 방지턱이 서고, 골목에는 과속방지턱이 생겼다.',
    rows: [
      ['테트라포드 틈', '블록 위만 안전하다. 틈에 발이 빠지면 휘청이고 다치며 손에 든 것을 떨어뜨린다. 비 오는 날 · 파도 높은 날은 더 미끄럽다. 갯바위 신발이 줄여 준다'],
      ['방파제 표지판', '방파제 입구에 위험 표지판이 서 있다. 가까이서 [F]로 읽는다'],
      ['계단 · 난간', '테트라포드로 내려가는 계단은 높은 쪽에 쇠 난간이 있다. 방파벽 위에는 낮은 펜스가 이어지고 계단 입구만 트였다'],
      ['노란 방지턱', '길이 모래사장 · 바다와 맞닿은 곳에 노란 블록이 띄엄띄엄 선다. 사람도 넘지 못한다. 모래사장 쪽은 계단, 안벽 쪽은 V자 계단 · 사다리로 내려간다'],
      ['과속방지턱', '식당 · 시장 · 해수욕장 둘레 골목에 빗금 턱이 있고, 차는 그 앞에서 천천히 넘는다'],
    ],
  },
  {
    id: 'waves_356', round: 356, hidden: false, title: '배가 지나가면 파도가 퍼진다',
    lede: '배가 지나간 자리에서 V자 파도 띠가 양옆으로 끝까지 퍼진다. 띠가 닿는 순서대로 정박한 배와 부표가 출렁이고, 테트라포드에 닿으면 물보라가 오른다.',
    rows: [
      ['큰 배 · 작은 배', '큰 배일수록 띠가 높고 멀리 간다'],
      ['떨어진 것 · 착수', '채비가 물에 닿거나 물건이 떨어지면 작은 고리 하나 — 배 물결보다 훨씬 작다'],
      ['너울', '바다 전체는 그날 실제 파고와 바람대로 오르내린다'],
      ['물 흐름', '물때(몇 물)가 셀수록 흐름이 빠르고 물돌이에는 거의 멈춘다'],
    ],
  },
  {
    id: 'flora_356', round: 356, hidden: false, title: '들꽃 — 군락 · 개화 · 꺾기 · 꽃 선물',
    lede: '들꽃 8종이 해마다 같은 자리에 군락을 이룬다. 그해 실제 기온에 따라 일찍 · 늦게 피고, 비바람 뒤에는 덜 핀다. 꺾은 꽃은 사흘이면 시든다.',
    rows: [
      ['꺾기', '핀 포기 앞에서 [F]. 동백은 떨어진 꽃을 줍는다'],
      ['선물', '사람마다 좋아하는 꽃 · 싫어하는 꽃이 있다. 꽃다발로 묶으면 더 반긴다'],
      ['간직하기', '꽃병에 꽂거나 집 책장에서 압화로 눌러 둔다'],
      ['도감', '도감 「들풀」 탭에 산나물과 들꽃이 함께 있다'],
    ],
  },
  {
    id: 'equip_view_355', round: 355, hidden: false, title: '장비창에서 캐릭터를 돌려 본다',
    lede: '장비창의 캐릭터를 끌면 45도씩 돌아가고, 서기 · 걷기 · 달리기를 골라 입은 옷과 장비를 움직이는 모습으로 본다.',
    rows: [
      ['돌리기', '캐릭터를 좌우로 끈다 — 여덟 방향'],
      ['동작', '서기 · 걷기 · 달리기 칸을 누른다'],
    ],
  },
  {
    id: 'guide_pointer_353', round: 353, hidden: false, title: '안내는 가리킨다 — 짧은 이름표와 통통 튀는 화살표',
    lede: '창을 처음 열 때 나오는 안내가 긴 말풍선 대신, 짚을 곳 위에 짧은 이름표를 세우고 그 사이에서 화살표가 통통 튀며 가리킨다. 읽을 것보다 눈으로 따라갈 곳이 먼저다.',
    rows: [
      ['누르는 단계', '「누르기」 한마디. 무엇을 누를지는 화살표와 금빛 테두리가 말한다. 직접 눌러야 다음으로 넘어간다'],
      ['끄는 단계', '「끌어 옮기기」. 우클릭할 곳이면 「우클릭」'],
      ['설명 단계', '이름 한 줄 + 짧은 설명 한 줄(「가방 / 가진 물건이 모두 담긴다」 · 「짐 무게 / 무거우면 걸음이 느려진다」)'],
      ['자리', '이름표는 짚는 곳 위에 서고, 위에 자리가 없으면 아래에 선다. 짚는 곳이 아주 크면 그 안 위쪽에 선다'],
      ['어디서나', '가방 · 장비 · 상점 · 일지 · 지도 · 손질 · 요리 · 텃밭 · 집 안처럼 안내가 있는 창 모두와 첫날 길잡이 말풍선이 같은 모양이다'],
      ['짐 무게 막대', '가방 아래 짐 무게는 눈금 막대다 — 40 · 55 · 70kg에서 색이 바뀌고(가벼움 · 느려짐 · 못 달림 · 못 움직임) 지금 무게가 막대 위에 표시된다'],
    ],
  },
  {
    id: 'smooth_walk_352', round: 352, hidden: false, title: '걷기가 부드러워졌다 — 걸음 12장 · 떨리지 않는 화면',
    lede: '주인공의 걷기 · 달리기 그림이 한 바퀴 6장에서 12장이 됐고, 걸을 때 캐릭터가 배경과 따로 1칸씩 떨리던 것을 고쳤다.',
    rows: [
      ['걸음', '같은 걸음을 12장으로 나눠 그린다. 한 바퀴 걸리는 시간은 전과 같아 빨라지지 않고 매끄러워진다'],
      ['화면', '카메라가 주인공을 살짝 늦게 따라가는 맛은 그대로 두고, 주인공과 배경이 늘 같은 칸에 맞춰 그려진다 — 오른쪽 · 아래로 갈 때 화면이 멈칫했다 튀던 것도 없어졌다'],
      ['처음 한 번', '새 그림을 굽는 데 처음 한 번 9초쯤 걸린다. 그동안은 전 그림이 서 있다가 다 구워지면 바뀐다'],
    ],
  },
  {
    id: 'voxel_player_351', round: 351, hidden: false, title: '주인공은 입체 인형으로 굽는다 — 여덟 방향 · 숨쉬기 · 옷 색 바꾸기',
    lede: '주인공을 작은 입체 블록 인형으로 지은 뒤 도트 그림으로 구워 쓴다. 대각선으로 걸으면 대각선을 보고, 서 있으면 숨을 쉰다. 구운 그림은 브라우저에 남아 다음에 켤 때는 바로 나온다.',
    rows: [
      ['여덟 방향', '위 · 아래 · 왼쪽 · 오른쪽에 대각선 넷까지 — 비스듬히 걸으면 비스듬한 모습이다'],
      ['자세', '서기(숨쉬기) · 걷기 · 달리기 · 앉기 · 낚시(대 쥐기 · 젖히기 · 던지기 · 감기)'],
      ['굽는 시간', '처음 한 번 9초쯤(그동안은 전 그림) · 다음부터는 0.5초. 옷 모양을 바꾸면 다시 굽는다(5초쯤)'],
      ['옷 · 장비', '상의 넷 · 하의 넷 · 신발 셋 · 모자 다섯 · 겉옷 셋 · 장갑 · 배낭 · 손에 든 것(낚싯대와 릴 · 뜰채 · 갸프 · 상자 · 미끼통)이 모두 입체 모형이다'],
      ['옷 색', '색만 바꾸면 다시 굽지 않고 바로 바뀐다'],
      ['얼굴 · 모자', '얼굴은 손으로 찍은 도장이다. 모자 · 머리카락과 살 사이에 짙은 경계선이 있고, 챙 모자 아래에는 그늘 한 줄이 진다. 모자는 눈을 덮지 않고, 모자를 쓰면 앞머리는 모자 속으로 들어간다'],
      ['아직', '마을 사람 · 지나가는 사람 · 캐릭터 만들기 화면은 전 그림이다 — 차례로 바뀐다'],
    ],
  },
  {
    id: 'poisson_trees_350', round: 350, hidden: false, title: '숲의 나무는 고르게 흩어져 선다',
    lede: '산 숲 · 풀밭 나무 · 옛 지도 잔디를 칸마다 확률로 세우던 것을, 어떤 두 그루도 너무 붙지 않으면서 빈틈없이 채우는 방식(푸아송 디스크)으로 바꿨다. 칸 격자 줄이 비치거나 이웃끼리 몰리던 것이 없어졌다.',
    rows: [
      ['간격', '자리마다 다르다 — 산 높은 곳일수록 빽빽하고 산자락은 성기다. 풀밭은 무늬마다 간격이 다르다'],
      ['걷기', '큰 나무 줄기 사이는 늘 사람이 지나갈 만큼 벌어진다'],
      ['그대로', '가로수 줄 · 가게 앞 화분 · 둥근 교차로 나무는 일부러 줄 세운 것이라 그대로다'],
    ],
  },
  {
    id: 'prerender_props_349', round: 349, hidden: false, title: '길가 소품도 입체로 구웠다 — 길 쪽을 바라본다',
    lede: '가로등 · 자판기 · 세움 간판 · 화분 · 어상자 · 울타리 같은 길가 소품 27가지를 입체 모형으로 그려 도트로 구웠다. 바라보는 쪽이 있는 소품은 곁의 차도 · 보도 쪽을 본다.',
    rows: [
      ['방향', '바라보는 쪽이 있는 것은 네 방향, 둥근 것은 세 각도로 구웠다. 둘레에 길이 없으면 앞모습'],
      ['머리 모양', '포니테일 · 낮은 포니테일 · 트윈테일 · 똥머리 · 땋은 머리 · 상투 · 곱슬과 한 덩어리로 흘러내리는 긴 머리(끝 모양 셋)를 입체 인형용으로 마련했다 — 캐릭터 만들기에서 고르는 것은 다음 차례'],
    ],
  },
  {
    id: 'prerender_trees_348', round: 348, hidden: false, title: '나무와 풀은 입체로 구운 그림이다',
    lede: '넓은잎 가로수 · 측백 · 큰 소나무 · 관목 · 덤불 · 꽃을 입체 모형으로 그려 도트로 구웠다. 같은 나무를 세 각도로 돌려 구워 숲 · 가로수 줄이 똑같이 되풀이되지 않는다.',
    rows: [
      ['크기', '큰 나무는 사람 키의 세 배쯤이다'],
      ['가림', '나무 뒤로 들어가면 그 나무가 비친다 — 잎이 덮은 자리만큼'],
      ['부딪힘', '마을에 놓인 나무는 줄기에만 부딪힌다 — 잎 밑은 지나간다'],
      ['바람', '잎만 바람대로 흔들리고 그림자는 제자리다'],
    ],
  },
  {
    id: 'character_345', round: 345, hidden: false, title: '캐릭터는 점 1px · 3등신으로 다시 그렸다 — 걷기 · 달리기 · 앉기 · 낚시 동작',
    lede: '주인공과 마을 사람 모두 화면 키는 그대로(56px)이고, 점이 반으로 작아져 얼굴 · 머리카락 · 옷이 훨씬 자세해졌다. 머리가 몸의 3분의 1인 3등신이다.',
    rows: [
      ['얼굴', '속눈썹 줄 · 빛이 한 점 든 검은 눈동자 · 코 그늘 · 입 · 볼 홍조. 「눈동자 크게」는 정면 눈동자가 한 칸 넓어진다. 옆모습은 한 눈(눈동자가 앞) · 코끝 · 귀'],
      ['머리카락', '정수리에서 퍼지는 갈래와 윤기 띠 · 이마를 덮는 앞머리 뭉치. 머리 모양 여덟(짧은 머리 · 단발 · 꽁지 · 긴 머리 · 짧게 깎은 머리 · 곱슬 · 땋은 머리 · 상투)'],
      ['옷', '반팔 · 걷은 소매 셔츠 · 후드 · 니트 · 청바지 · 반바지 · 치마 · 가슴장화 · 조끼 · 앞치마 · 재킷 · 운동화 · 부츠 · 장화 · 장갑 · 가방 · 모자 다섯이 그대로 입혀진다'],
      ['걷기 · 달리기', '걸을 때는 팔다리가 엇갈리고 아래로 걸으면 고개가 살짝 돈다. 달리면 몸을 앞으로 숙이고 무릎을 높이 든다'],
      ['앉기', '의자 · 소파에 앉으면 손을 무릎에 얹은 앉은 자세다'],
      ['낚시 동작', '힘을 모으는 동안 대를 뒤로 젖히고, 채비가 나는 동안 대를 앞으로 뻗는다'],
    ],
  },
  {
    id: 'stacked_345', round: 345, hidden: false, title: '달리는 차와 운항하는 배는 층층이 쌓아 그린다',
    lede: '차와 배는 위에서 본 단면을 층층이 쌓아 입체로 그린다. 길이 꺾여 차가 비스듬히 달려도 지붕 · 유리 · 바퀴가 제자리에 서고, 빛은 늘 왼쪽 위에서 온다.',
    rows: [
      ['방향', '서른두 방향(11.25도마다) 그림 가운데 가는 쪽에 가장 가까운 것을 보인다'],
      ['달리는 차', '승용차 · 소형차 · 승합차 · 1톤 트럭(생선 상자 · 그물) · 택시. 길이 · 폭은 전과 같다'],
      ['운항하는 배', '바닷가 지역의 먼바다(물가에서 30m 넘게)를 어선이 오간다 — 푸른 채낚기 배 · 흰 소형 어선 · 붉은 선체. 지나간 자리에 V자 물보라가 퍼진다'],
      ['멀어진 배', '플레이어에게서 멀어진 배는 화면 밖 먼바다로 옮겨 와 다시 오간다. 배는 배경이라 부딪히지 않는다'],
    ],
  },
  {
    id: 'town_redesign_344', round: 344, hidden: false, title: '바닷가 마을을 새로 놓았다 — 곧은 길 · 블록 · 남향 건물',
    lede: '모든 바닷가 지역(속초 · 부산 둘 · 울산 · 포항 · 거제 둘 · 여수 · 태안 둘 · 제주 셋 · 울릉 · 독도 · 인천 — 16곳)의 길과 건물을 새로 놓았다. 지도의 넓이와 바다 · 섬 모양 · 가게 이름은 그대로이고, 비스듬하던 골목은 반듯한 블록이 되었다.',
    rows: [
      ['큰길', '지역마다 큰길 서넛이 긴 가로세로 토막으로 지난다(4칸 폭 · 노란 겹줄). 속초는 동해대로 · 번영로 · 중앙로가 곧게, 청초호반로는 물가 모양대로 간다'],
      ['블록', '큰길 사이는 반듯한 블록이다 — 블록 안 땅이 12 × 8칸(60 × 40m). 세로 골목은 줄마다 반 칸 어긋나 T자 갈림목이 섞인다. 길은 모두 이어진다'],
      ['물가 길', '항구 · 방파제를 따라가는 옛 길은 그대로 둔다. 큰 풀밭 · 산의 오솔길도 그대로다'],
      ['건물', '건물은 모두 남쪽을 보고 길가에 선다(문 앞에 붉은 블록 띠). 블록 안쪽은 마당 · 텃밭 · 나무다. 이름 있는 큰 건물은 제자리에 서고 길이 비켜 간다'],
      ['둥근 교차로', '지도의 큰 로터리는 여덟모 차도와 가운데 섬(나무 · 꽃)으로 섰다 — 속초 중앙로 로터리 · 울산 · 여수 등'],
      ['가게 자리', '가게는 원래 자리에서 30m(6칸) 안의 길가 건물에 선다. 자리가 없으면 이웃 건물에 문을 하나 더 낸다(살림집 1층이 가게가 되거나 넓은 가게를 둘로 가른다). 이야기에 나오는 가게 · 길 모퉁이 가게가 먼저 자리를 잡는다'],
      ['가게가 빽빽한 거리', '여수 구도심 · 서귀포처럼 가게가 몰린 거리는 2칸 폭 가게가 줄지어 붙는다. 그래도 모자라면 조금 떨어진 건물에 문을 낸다'],
      ['속초 중앙시장', '둘레 길 안이 큰 시장이다 — 파란 골함석 지붕의 가게 줄 열 줄 · 가게 칸 일흔. 통로 위에는 반쯤 비치는 아케이드 지붕이 덮이고, 그 밑에 서면 그 칸이 더 비친다. 남 · 북 입구에 시장 문'],
      ['설악금강대교', '상판은 그대로 높이 지나고, 아바이마을 쪽 땅 위 상판 밑은 주차장 · 그늘 쉼터(긴 의자 · 자판기) · 포장마차 줄이다. 쉼터 옆 마을 쪽에 상판으로 오르는 옆 계단과 건널목이 있다'],
      ['옆 계단', '계단 발치에서 걸어 오르면 상판 위, 상판에서 계단 쪽으로 걸어 내려가면 땅이다. 상판 밑에서 계단으로 나오거나 계단 옆에서 오를 수는 없다'],
    ],
  },
  {
    id: 'map_scale_337', round: 338, hidden: false, title: '지도가 두 배로 커졌다 — 코드로 찍은 소품 · 차 · 언덕',
    lede: '바닷가 지역의 한 칸이 화면에서 두 배(64px)로 커졌다. 문은 사람 머리보다 크고, 가로수 · 가로등 · 벤치 · 차 · 표지판 · 등대 · 배는 모두 같은 도트 굵기로 다시 그렸다.',
    rows: [
      ['걷기', '지도가 커진 만큼 바닷가 지역에서는 걸음이 1.4배 빠르다'],
      ['건물 뒤', '건물 뒤로 들어가면 지붕이 비쳐 보인다. 가게 안 사람은 발 자리대로 건물 앞뒤에 선다'],
      ['언덕', '산은 안쪽으로 한 층씩 높아지고 오솔길 · 디딤단으로 오른다. 방파제 피복(테트라포드 · 사석) 띠는 한 층 낮다. 실제 높이 자료는 아니다'],
      ['산의 나무', '언덕은 나무로 덮인다. 나무가 사람을 가리면 그 나무가 비쳐 보인다'],
      ['움직이는 소품', '나무 · 가로수 · 꽃 · 화분은 바람 세기대로 흔들리고, 파라솔 · 깃발은 바람 부는 쪽으로 펄럭인다. 수조 물고기가 헤엄치고 배 · 뜬 부표는 물결에 출렁인다'],
      ['방파제 낚시', '방파제 가장자리에서는 피복 띠(3칸) 너머로 채비를 던질 수 있다'],
    ],
  },
  {
    id: 'ui_redesign_335', round: 336, hidden: false, title: '창 모양을 새로 — 남색과 황동 · 픽셀 글꼴',
    lede: '모든 창 · 안내 말풍선 · 메인 화면을 한 규격(남색 바탕 + 황동 테 · 픽셀 글꼴 「갈무리」)으로 다시 그렸다. 늘 떠 있는 상태 창은 작아졌다.',
    rows: [
      ['창 제목', '창 제목 왼쪽에 황동 띠가 서고 제목 글자는 금빛 굵은 글씨다 — 필드 창 · 팝업 · 일시정지 · 설정 · 메인 메뉴가 같다'],
      ['글꼴', '게임 글자는 픽셀 글꼴 「갈무리」다. 설정 「화면」에서 다른 글꼴로 바꿀 수 있다'],
      ['또렷한 확대', '설정 「화면」의 「또렷한 확대」 — 큰 화면에서도 도트와 글자가 번지지 않게 정수 배로 키운 뒤 맞춘다'],
      ['상태 창', '320 × 195에서 300 × 132로 줄었다. 지역 채널은 쓰지 않을 때 흐려진다'],
      ['도움말', '오른쪽 아래 「도움말」 단추는 없다 — ESC 일시정지 메뉴의 「도움말」 또는 F1로 연다'],
    ],
  },
  {
    id: 'save_epoch_342', round: 342, hidden: false, title: '큰 업데이트 때는 저장 기록이 새로 시작된다',
    lede: '아직 출시 전이라, 세계가 크게 바뀐 업데이트(지도 · 가게 자리가 통째로 바뀌는 것 등)에서는 이전 저장 기록을 이어 쓰지 않는다. 게임을 켜면 저장 기록을 비우고 타이틀에서 한 번 알린다.',
    rows: [
      ['비우는 것', '저장 슬롯 1 ~ 3의 진행(가방 · 돈 · 이야기 · 집 · 밭 …)'],
      ['남는 것', '설정(음량 · 글꼴 · 접근성) · 여럿이 하기 서버 주소 · 시세 기록'],
      ['알림', '저장 기록이 있었던 사람에게만 타이틀에서 한 번 — 무엇이 바뀌었는지 한 줄과 함께'],
    ],
  },
  {
    id: 'bag_delete_334', round: 334, hidden: false, title: '고른 아이템은 Delete 키로 버린다 · 소리 종류마다 켜고 끄기',
    lede: '가방에서 고른 아이템을 Delete 키로 버릴 수 있다. 우클릭 「버리기」와 같은 확인 창을 거친다. 설정 「음향」에서는 효과음 · 배경 음악 · 환경음 · 대사 소리를 따로 켜고 끈다.',
    rows: [
      ['고르기', '칸을 누르거나 우클릭하면 그 아이템이 고른 아이템이 된다. 칸 네 모서리에 꺾쇠가 서고 아래 요약 줄에 그 아이템이 뜬다. 탭을 바꾸거나 그 아이템이 가방에서 사라지면 풀린다'],
      ['Delete', '고른 아이템 하나를 버릴지 묻는다 — 우클릭 「버리기」와 같은 확인 창이다'],
      ['Shift + Delete', '가진 것을 모두 버릴지 묻는다 — 우클릭 「완전제거」와 같다'],
      ['확인 창', '한 번에 하나만 뜬다. ESC는 확인 창만 닫고 가방은 그대로 둔다. 가방을 닫으면 확인 창도 같이 닫힌다'],
      ['듣지 않는 때', '다른 창을 누른 뒤(가방을 다시 누르면 듣는다) · 처음 보는 안내 말풍선이 떠 있을 때 · 글을 치는 중 · 아이템을 끄는 중 · 퀵슬롯에 넣을 자리를 고르는 중'],
      ['버릴 수 없는 것', '이야기에서 맡은 물건 · 내용물이 든 쿨러는 우클릭 때와 똑같이 까닭만 알려 준다'],
      ['ESC', '확인 창 → 우클릭 메뉴 → 「정리」 메뉴 → 퀵슬롯 등록 대기 순으로 하나씩 접힌다. 접을 것이 없으면 가방이 닫힌다'],
      ['소리 스위치', '설정 「음향」의 네 줄(효과음 · 배경 음악 · 환경음 · 대사 소리)마다 「숫자%」 오른쪽에 있다. 끄면 그 소리만 멎고 음량 값은 남는다 — 다시 켜면 그 음량이다'],
      ['끈 줄', '슬라이더가 흐려지지만 그대로 움직일 수 있다. 바꾸면 바로 저장된다'],
    ],
  },
  {
    id: 'kama_process_333', round: 333, hidden: false, title: '가마살 — 떼어 내고 도려내고 저민다',
    lede: '큰 방어류 · 다랑어류 · 새치류를 해체할 때 머리에서 가마살 덩이를 칼로 떼어 내고, 그 덩이에서 가슴지느러미 아래 뱃살만 도려내 횟감 가마살을 얻는다. 한쪽에서 두세 점이 나오고, 큰 개체일수록 더 많이 나온다.',
    rows: [
      ['어떤 생선', '방어 · 부시리 · 잿방어 · 참다랑어 · 눈다랑어 · 황새치 · 청새치의 큰 개체(네 덩어리로 해체하는 크기). 작은 개체와 큰 바리류에는 이 작업이 없다'],
      ['머리따기', '사선이 가슴지느러미 밑동 뒤를 지나 배까지 간다 — 가슴지느러미가 붙은 가마살이 머리와 함께 떨어진다. 그래서 지느러미 작업은 등 · 뒷지느러미 두 선뿐이다(작은 개체도 같다)'],
      ['가마살 떼기', '머리를 떼면 이어서, 떼어 낸 머리가 도마에 또렷이 보인다. 위 끝을 가로로 끊고 아가미 선을 따라 배까지 내려 그으면 가마살 덩이 하나 — 앞면 · 뒷면 한 칼씩이다. 「껍질 붙은 가마살」 둘이 머리와 함께 나온다'],
      ['가마살 도려내기', '덩어리 다듬기에서 가마살 덩이 둘이 도마에 놓인다(껍질 쪽이 위 — 가슴지느러미가 붙어 있다). 가슴지느러미 바로 아래를 가로질러 그으면 내장을 감싸던 넓은 뱃살만 떨어진다. 이것이 횟감 「가마살」이다(덩이 무게의 4할쯤)'],
      ['회썰기', '횟감 가마살을 도마에 올려 저미면 회 조각이 나온다. 대방어(12kg쯤)까지는 한쪽 두세 점 — 양쪽을 다 하면 네 점에서 여섯 점이다'],
      ['큰 개체', '점 수는 횟감 무게를 따라 는다 — 한 점이 35g쯤이 되게 저민다(횟감 한 덩이에서 많아야 열두 점). 뱃살이 그보다 크면 도려낼 때 횟감 여러 덩이로 나뉜다(한쪽에 많아야 네 덩이). 방어 100cm = 한쪽 네 점 · 참다랑어 200cm = 한쪽 세 덩이 × 열 점 · 황새치 250cm = 한쪽 네 덩이 × 열두 점'],
      ['덩이를 그대로 두면', '도려내지 않고 손질을 마치면 껍질 붙은 가마살이 가방에 남는다 — 구이감이다. 나중에 도마에 다시 올리면 도려내기부터 이어 한다. 전에 얻어 둔 가마살도 「껍질 붙은 가마살」로 이름이 바뀌어 같은 길을 탄다'],
      ['그림', '가마살 덩이 · 횟감 가마살은 그 생선의 것이다(방어류는 세모 덩이, 다랑어류는 길쭉한 띠, 새치류는 앞 아래 세모). 머리와 가마살이 나간 몸통에는 가슴지느러미 자국이 남지 않는다'],
      ['그대로인 것', '등살 · 뱃살 덩어리 · 사쿠 · 중골 살 · 혈합육 · 큰 바리류의 손질'],
    ],
  },
  {
    id: 'loin_spine_332', round: 332, hidden: false, title: '큰 생선 해체 — 곧은 뼈 · 칼집대로 갈리는 살 · 중골 살 · 혈합육 그림 · 무게 표기',
    lede: '큰 생선을 네 덩어리로 해체할 때 드러나는 등뼈가 곧게 그려지고, 등살 · 뱃살은 옆줄에 넣은 칼집을 따라 갈린다. 중골 살 · 혈합육은 그 생선의 살빛으로 그려지고, 무거운 부위는 kg으로 읽힌다.',
    rows: [
      ['등뼈', '덩어리를 떼어 낸 자리에 드러나는 등뼈가 머리 쪽에서 꼬리 쪽까지 곧은 한 줄이다. 전에는 몸 윤곽을 따라 물결치는 일이 있었다'],
      ['살이 갈리는 줄', '등살 · 뱃살은 옆줄에 넣은 칼집에서 갈린다. 칼집 위쪽이 등살, 아래쪽이 뱃살이다. 전에는 칼집 표시와 살이 갈린 자리가 따로 놀았다'],
      ['중골 살 긁기', '긁는 선이 등뼈 바로 위에 놓인다. 머리 쪽에서 꼬리 쪽으로 한 번 훑는다'],
      ['가마살', '가마살을 따로 내는 것은 방어 · 부시리 · 잿방어 · 참다랑어 · 눈다랑어 · 황새치 · 청새치 일곱 어종이다. 큰 자바리 · 다금바리 · 능성어는 가마살을 따로 내지 않는다 — 머리에 붙여 서더리(매운탕거리)로 쓴다. 그 몫만큼 머리가 무겁다'],
      ['중골 살 · 혈합육 그림', '등뼈에서 긁어 낸 중골 살은 살점이 소복이 쌓인 무더기, 덩어리에서 도려낸 혈합육은 검붉은 살 띠로 그려진다. 살빛은 그 생선의 것이다 — 참다랑어는 짙은 붉은색, 황새치는 옅은 살구색, 바리류는 흰 살. 전에 얻어 둔 것도 새 그림으로 보인다'],
      ['무게 표기', '손질에서 나온 부위는 1,000g부터 kg을 먼저 적고 괄호 안에 g을 적는다 — 「참다랑어 머리 6.8kg(6,823g)」. 1,000g이 안 되면 전처럼 「279g」이다. 전에 얻어 둔 부위의 이름도 같은 표기로 바뀐다'],
      ['황새치 · 청새치의 크기', '도마 위 그림이 커졌다. 긴 주둥이를 뺀 몸길이가 참다랑어 그림과 비슷하다. 지느러미 끝은 도마 틀을 조금 넘는다'],
      ['그대로인 것', '덩어리의 무게 · 값 · 등급 · 다듬는 차례'],
    ],
  },
  {
    id: 'char_dot_329', round: 329, hidden: false, title: '필드 캐릭터는 도트 캐릭터 — 둥근 머리 · 또렷한 눈 · 옆모습',
    lede: '필드에 서는 사람의 모습을 새 도트 방식으로 다시 그렸다. 머리는 둥글고, 왼쪽 · 오른쪽을 볼 때는 옆모습이며, 아래로 걸을 때는 발을 디딜 때마다 고개가 살짝 번갈아 돌아간다.',
    rows: [
      ['무엇이 달라졌나', '주인공 · 마을 인물 · 지나가는 사람 · 함께 접속한 사람 모두 같은 방식으로 다시 그려졌다. 캐릭터 만들기에서 고른 머리 모양 · 색 · 옷은 그대로이고 보이는 모습만 바뀐다'],
      ['몸의 비율', '머리가 키의 절반에 조금 못 미친다(약 2.3등신). 정수리는 위로 갈수록 좁아져 둥글다. 처음 판보다 몸통 · 팔 · 다리를 한 줄씩 키웠다'],
      ['눈', '두 줄짜리 작은 눈이다. 검은 눈동자는 언제나 바라보는 쪽에 놓인다 — 정면을 볼 때는 눈 가운데(양옆이 흰자), 옆을 볼 때는 얼굴 앞쪽이다. 눈동자 아랫칸에 고른 눈 색이 들어간다'],
      ['눈동자 크기', '캐릭터 만들기에서 작게 · 크게를 고른다. 크게는 정면을 볼 때 코 쪽 흰자 한 열이 눈동자가 되어 눈 색이 더 넓게 보인다(귀 쪽 한 열만 흰자). 넓어진 칸은 같은 색을 한 번 더 칠한 것이 아니라 위는 짙게 · 아래는 밝게 칠한다. 옆모습은 크기와 상관없이 같다'],
      ['마을 사람의 눈동자', '이야기 인물은 얼굴 초상에 맞췄다. 초상에서 눈이 크고 둥근 사람(아이 · 청소년 모두와 젊은이 · 중년 일부 — 스물셋)은 크게, 가늘게 뜬 눈 · 날카로운 눈 · 어르신(스물둘)은 작게다. 초상이 없는 마을 사람은 나이를 따른다 — 청소년은 크게, 젊은이는 셋 중 둘, 중년은 셋 중 하나, 어르신은 작게'],
      ['살', '다섯 단계로 칠한다. 그늘은 회색이 아니라 붉은 쪽으로 짙어진다 — 앞머리 아래와 턱 밑이 가장 짙다'],
      ['얼굴 둘레', '얼굴에는 검은 테두리가 없다. 머리카락과 그늘이 얼굴의 윤곽이 된다. 테두리는 옷 바깥에만 선다'],
      ['머리카락', '거의 한 색이고 앞머리 사이로 그늘진 이마가 비친다. 빛이 왼쪽 위에서 와서 그쪽에 밝은 칸이 몇 개 찍힌다'],
      ['왼쪽 · 오른쪽을 볼 때', '옆모습이다. 앞을 보는 눈 하나 · 코끝 한 칸 · 귀가 보이고 몸도 옆으로 선다. 배낭은 등 뒤로, 모자챙은 얼굴 앞으로 나온다'],
      ['옆으로 걷기 · 달리기', '다리가 앞뒤로 엇갈리고 팔은 다리와 반대로 흔들린다. 달릴 때는 같은 동작이 빨라진다'],
      ['아래로 걷기', '한 발씩 들고 반대쪽 팔이 올라간다. 발을 디딜 때마다 고개가 그쪽으로 15도쯤 돌아갔다 돌아온다 — 머리 윤곽은 그대로이고 눈 · 입 · 앞머리만 한 칸 옮겨 간다'],
      ['머리 모양 · 모자', '머리 모양 여덟(단발 컷 · 보브 · 포니테일 · 긴 머리 · 짧은 스포츠 · 곱슬 · 땋은 머리 · 상투 번)과 모자 다섯 갈래(캡 · 비니 · 챙 모자 · 두건 · 바이저)가 정면 · 옆모습 · 뒤마다 따로 그려진다'],
      ['그대로인 것', '서 있는 자리 · 착용한 옷과 장비가 그림에 반영되는 것 · 저장한 캐릭터'],
    ],
  },
  {
    id: 'guide_shared_328', round: 328, hidden: false, title: '지아이뼈는 위아래 두 칼 · 손질 유도선은 생선마다 제자리',
    lede: '지아이뼈 분리는 뼈 줄을 사이에 두고 위쪽 한 번, 아래쪽 한 번 자른다. 꼬리 칼집 · 갈빗대 · 껍질 벗기기 · 큰 생선 해체의 유도선도 어느 생선에서나 제자리에 놓인다.',
    rows: [
      ['지아이뼈 분리', '옛 판은 가운데 한 줄을 두 번 그었다. 이제 첫 칼은 뼈 줄의 살짝 위, 둘째 칼은 살짝 아래를 지난다. 두 칼은 머리 쪽에서 벌어져 꼬리 쪽 끝에서 만난다 — 가운데 뼈 줄이 길쭉한 조각으로 떨어져 나온다'],
      ['긋는 차례', '위 선이 먼저다. 지금 그을 선은 또렷하게, 다음에 그을 선은 가는 점선으로 보인다. 첫 칼을 넣으면 아래 선이 또렷해진다'],
      ['필렛 B', '반대쪽 필렛은 좌우로 뒤집힌 모습이라 머리가 오른쪽이다. 오른쪽에서 왼쪽으로, 똑같이 위 선 다음 아래 선'],
      ['뼈 줄의 자리', '필렛 살 높이의 한가운데를 따라간다. 생선마다 필렛 모양이 달라도 가운데를 지난다'],
      ['꼬리 칼집', '꼬리지느러미 바로 앞, 몸이 가장 가는 곳에 놓인다. 생선마다 그림에서 그 자리를 찾는다'],
      ['갈빗대 · 껍질 벗기기 · 핏줄 긁기', '여러 생선에서 맞춰 본 선의 평균 자리를 쓴다. 생선마다 필렛 그림 모양에 맞춰 옮겨진다'],
      ['큰 생선 해체', '참다랑어 · 눈다랑어 · 황새치 · 청새치 · 큰 방어 · 부시리 · 잿방어 · 큰 바리류의 옆줄 · 등살 · 뱃살 선이 같은 모양이다. 등살 선은 머리 쪽 등에서 등 가장자리를 따라 꼬리 자루로, 뱃살 선은 배 가장자리를 따라 꼬리 자루로 모인다. 중골 살은 등뼈를 따라 곧게 한 번 훑는다'],
      ['참돔과 밤에 낚은 참돔', '같은 생선이라 손질 유도선도 같다'],
      ['암수 모습이 다른 생선', '용치놀래기 수컷, 큰 돌돔 수컷처럼 모습이 다른 개체도 같은 자리를 자른다'],
      ['생선마다 다른 것', '숨통 끊기 · 피 빼기 · 비늘 · 머리 · 지느러미 선은 생선의 생김새를 따라 저마다 다르다'],
    ],
  },
  {
    id: 'trim_head_327', round: 327, hidden: false, title: '손질한 머리 · 척추뼈 그림은 그 생선의 것',
    lede: '손질에서 나온 머리와 척추뼈는 어종마다 따로 그린 그림으로 보인다. 게임을 다시 켜도 가방의 머리 · 필렛 그림이 비지 않는다.',
    rows: [
      ['무엇이 달라졌나', '옛 판의 머리 그림은 손질하는 자리에서 한 번 만들어 쓰는 그림이라, 게임을 다시 켜면 가방의 머리 칸이 비어 보였다. 이제는 칸을 그릴 때 필요한 그림을 다시 고른다'],
      ['머리 그림', '어종마다 따로 그린 머리다(41종 — 참돔 야간은 참돔 그림). 주둥이가 왼쪽, 잘린 면이 오른쪽이고 잘린 면에 살과 아가미가 보인다. 감성돔 · 잿방어 · 광어는 원래 쓰던 사진 그대로다'],
      ['척추뼈 그림', '세장뜨기 하고 남은 등뼈도 어종마다 따로 그렸다 — 꼬리지느러미의 모양과 색이 그 생선의 것이다. 넙치류는 다섯장뜨기 하고 남은 뼈를 위에서 본 모습이다'],
      ['그림이 없는 어종', '새로 들어온 어종처럼 그린 그림이 아직 없으면, 머리는 그 생선의 도마 그림에서 「머리 제거」 칼선 앞쪽을 잘라 낸 것으로 보인다'],
      ['옛 세이브', '이미 가방 · 보관함 · 쿨러에 있던 머리 · 척추뼈도 다시 불러오면 새 그림으로 보인다'],
      ['필렛', '어종 필렛 그림이 없는 어종의 색 입힌 필렛 그림도 같은 까닭으로 비던 것을 함께 고쳤다'],
      ['갈빗대뼈', '어종군(돔류 · 방어류 · 광어류) 사진을 쓴다'],
      ['지아이뼈 · 껍질 · 내장', '생선과 상관없이 한 칸에 쌓이는 물건이라 그림도 하나다'],
      ['장어류', '붕장어 · 갯장어 · 먹장어의 머리 · 뼈는 제 그림 그대로다'],
    ],
  },
  {
    id: 'shop_sort_326', round: 326, hidden: false, title: '상점 늘어놓는 순서 · 가방 무게순 정리 · 냉장고 목록',
    lede: '가게 진열과 팔 물건을 값 · 무게 · 이름 순으로 늘어놓을 수 있다. 가방 「정리」에는 무거운 것부터 놓는 순서가 생겼고, 냉장고 창의 가방 목록은 열두 줄을 넘어도 끝까지 넘겨 볼 수 있다.',
    rows: [
      ['어디', '상점 창의 사기 · 팔기 탭 — 종류 칩 줄 오른쪽 끝, 찾기 칸 옆 단추. 누르면 순서 메뉴가 단추 아래로 펼쳐진다'],
      ['고를 수 있는 순서', '기본 순서 · 가나다순 · 값 싼 순 · 값 비싼 순 · 가벼운 순 · 무거운 순. 기본 순서가 아니면 단추가 초록으로 켜진다'],
      ['값', '칸에 찍힌 값 그대로 — 살 때는 흥정 · 사이 할인이 든 값(묶음 판매는 묶음 값), 팔 때는 그 가게의 한 개 매입가'],
      ['무게', '사면 가방에 들어오는 무게 — 묶음 판매는 묶음째, 세트는 구성품을 더한 무게. 집으로 배달되는 가구는 짐이 아니라 맨 뒤에 놓인다'],
      ['함께 쓰기', '종류 칩 · 이름 찾기로 거른 뒤 그 안에서 줄을 세운다. 사기 탭과 팔기 탭의 순서는 따로다'],
      ['이어짐', '고른 순서는 가게를 옮겨도 이어진다. 게임을 다시 켜면 기본 순서로 돌아온다'],
      ['가방 「정리」', '누르면 「종류 · 이름순」 / 「무거운 것부터」를 고른다. 무거운 것부터는 칸에 든 묶음 무게순이다'],
      ['냉장고 목록', '냉장고 창 오른쪽의 가방 음식 목록은 열두 줄씩 보이고, 목록 위에서 휠을 굴리면 넘어간다. 아래에 「몇 번째 ~ 몇 번째 / 전체」가 뜬다(옛 판은 13번째부터 넣을 수 없었다)'],
      ['도감', '도감 칸은 줄 세우지 않는다 — 아직 만나지 못한 것의 값 · 크기가 순서로 드러나기 때문이다'],
    ],
  },
  {
    id: 'carry_weight_324', round: 324, hidden: false, title: '짐 무게 — 40 · 55 · 70kg',
    lede: '모든 물건에 무게가 생겼다. 든 것 전부(가방 · 입고 든 장비 · 쿨러 속 고기)의 무게가 40kg을 넘으면 몸이 느려지고, 70kg을 넘으면 움직일 수 없다.',
    rows: [
      ['1단계 · 가벼움', `${core.TUNING.encumbrance.freeKg}kg 이하 — 평소와 같다`],
      ['2단계 · 무거움', `${core.TUNING.encumbrance.freeKg}kg 초과 — 걷기 · 달리기가 느려지고 자전거를 탈 수 없다. 허기 · 수분 · 피로가 더 든다. ${core.TUNING.encumbrance.heavyKg}kg에서 걷기 ${Math.round((1 - core.TUNING.encumbrance.moveAtHeavy) * 100)}% 느림 · 달리기 덧속도 ${Math.round((1 - core.TUNING.encumbrance.runBonusAtHeavy) * 100)}% 줄어듦 · 피로 ${Math.round((core.TUNING.encumbrance.drainAtHeavy[2] - 1) * 100)}% 더 든다`],
      ['3단계 · 매우 무거움', `${core.TUNING.encumbrance.heavyKg}kg 초과 — 달릴 수 없다. 걸음이 2단계보다 훨씬 가파르게 준다(${core.TUNING.encumbrance.maxKg}kg 직전 ${Math.round((1 - core.TUNING.encumbrance.moveAtMax) * 100)}% 느림 · 피로 ${Math.round((core.TUNING.encumbrance.drainAtMax[2] - 1) * 100)}% 더 든다)`],
      ['4단계 · 움직일 수 없음', `${core.TUNING.encumbrance.maxKg}kg 초과 — 그 자리에서 움직이지 못한다. 버스도, 집으로 가기도 안 된다`],
      ['사잇값', '단계 안에서도 무게대로 달라진다 — 41kg와 54kg는 같은 「무거움」이어도 느려지는 정도가 다르다(47.5kg = 걷기 10% 느림)'],
      ['어디서 보나', '가방 창 맨 아래 왼쪽의 「짐」(단계마다 색이 바뀐다) · 화면 왼쪽 위 상태 줄의 가방 그림 칸 · 물건 상세보기의 「무게」'],
      ['덜어 내기', '우클릭 「내려놓기」로 발밑에 두고 [F]로 다시 줍는다(보통 물건은 묶음째). 내려놓은 음식은 바닥에서도 시간이 흘러 상한다. 집 보관함에 두거나 팔아도 된다'],
      ['큰 고기', `들고는 움직일 수 없는 고기를 낚으면 어획 창에 「집으로 보내기」가 뜬다. 용달이 얼음에 재워 집 앞 우편함에 실어다 놓는다(기본 ${core.TUNING.encumbrance.haulBaseWon.toLocaleString()}원 + kg당 ${core.TUNING.encumbrance.haulPerKgWon}원 — 110kg이면 ${core.haulFeeWon(110).toLocaleString()}원). 그 자리에서 해체해 덩어리로 옮겨도 된다`],
      ['무거운 것', '쿨러 3.5kg · 대용량 각얼음 3kg · 집어제 1 ~ 1.5kg · 통발 0.7 ~ 3.5kg · 가구(소파 32kg · 식탁 16kg) · 작업대 18kg. 자전거는 타거나 끌고 다녀 짐으로 세지 않는다'],
    ],
  },
  {
    id: 'big_game_324', round: 324, hidden: false, title: '큰 고기와 큰 고기용 장비',
    lede: '참다랑어는 바다마다 크기가 다르게 낚인다. 눈다랑어 · 황새치 · 청새치가 새로 들었고, 돌돔 · 방어류 · 다랑어 · 새치를 보고 만든 장비가 생겼다.',
    rows: [
      ['참다랑어의 크기', '제주 · 남해 · 서해에서는 어린 고기(50 ~ 125cm · 평균 80cm · 10kg 안팎), 동해 · 울릉에서는 큰 고기(130 ~ 270cm · 평균 180cm · 110kg 안팎)가 낚인다'],
      ['큰 고기의 힘', '큰 개체일수록 체중에 견준 순간 힘은 준다. 참치류는 110cm, 새치류는 전장 170cm, 방어류는 120cm를 넘으면 그만큼 무뎌진다 — 그래도 체중이 훨씬 무거워 필요한 줄은 굵어진다'],
      ['큰 고기의 싸움', '큰 고기는 맞게 대응하는 것만으로 제압되지 않는다. 참다랑어 25kg급까지는 대응만으로 제압되지만, 그보다 크면 고기가 실제로 지쳐야 한다(111kg은 절반쯤 지쳐야 끌려온다) — 그동안 줄이 100 ~ 160m 나간다. 싸움이 긴 만큼 초당 탈출 확률은 낮다'],
      ['되살아남', '제압된 큰 고기는 끌려오다 다시 힘을 쓴다 — 초릿대가 다시 깊이 처박히고(예고 약 1초) 여 박기나 횡이동이 바로 일어난다. 다시 겨뤄 제압해야 끌어오기가 이어진다(한 번에 10여 초 · 줄 20m 남짓). 참다랑어 25kg급 아래 · 방어 · 돔은 되살아나지 않고, 몸집이 클수록 여러 번이다(130cm급 한 번 · 180cm급 두 번 · 2m급 세 번까지 · 회차마다 약해진다)'],
      ['줄과 릴의 급', '100kg급 참다랑어(180cm)는 합사 10 ~ 12호 + 20000번 이상(드랙 28 ~ 30kg · 권사량 240m 이상), 150cm(64kg)는 합사 6 ~ 8호 + 8000 ~ 14000번, 110cm(25kg) 아래는 합사 3 ~ 4호 + 4000번. 옛 채비(합사 4호 · 4000번)로는 100kg급이 걸자마자 터진다'],
      ['드랙과 충격', '드랙이 줄보다 약하게 물린 채비는 갑작스러운 힘을 드랙이 먼저 받는다 — 줄이 터지는 한계가 √(줄 쪽 드랙 상한 ÷ 릴 드랙)배로 는다(합사 12호 108kg + 드랙 30kg이면 1.75배). 드랙이 줄만큼 센 채비는 그대로다'],
      ['감아 들이기', '무거운 고기는 어느 릴이든 가장 느린 속도로 감긴다. 그 바닥 속도가 릴 크기를 따른다 — 4000번까지 그대로 · 8000번 1.4배 · 20000번 2.2배 · 30000번 2.7배(양축릴은 번수 × 20)'],
      ['새 어종', '눈다랑어(참치류 · 깊은 중층) · 황새치(새치류 · 밤 · 깊은 곳 · 평균 전장 230cm 75kg) · 청새치(새치류 · 수면 · 자주 뛴다 · 평균 전장 250cm 66kg). 셋 다 드물고, 참다랑어처럼 4덩어리로 해체한다'],
      ['돌돔 · 강담돔', '돌돔 원투대(5 ~ 5.3m) + 돌돔 양축릴 + 굵은 나일론 원줄 16 ~ 20호 + 카본 목줄 16호 + 돌돔 바늘. 봉돌 30 ~ 50호'],
      ['방어 · 부시리 · 잿방어', '지깅대(양축 · 스피닝) + 지깅 양축릴이나 8000번 스피닝 + 합사 4 ~ 6호 + 롱 지그 150 ~ 300g. 수면은 캐스팅대 + 펜슬 · 포퍼'],
      ['참다랑어 · 눈다랑어', '캐스팅대(합사 8 ~ 12호를 받는 것) + 14000 ~ 30000번 스피닝(드랙 25 ~ 30kg) + 쇼크리더 40 ~ 60호 + 펜슬 · 포퍼. 산 미끼는 참치 서클 훅'],
      ['새치', '스탠드업 · 트롤링대(50 · 80 · 130lb) + 레버 드랙 릴(드랙 18 ~ 36kg) + 트롤링 모노 30 ~ 50호나 굵은 합사 + 트롤링 스커트'],
      ['만든 곳', '같은 급이라도 만든 곳마다 자중 · 내구도 · 드랙 · 값이 다르다 — 가볍고 오래 가는 것은 비싸고, 싼 것은 무겁거나 덜 질기다(8000번 세 가지: 드랙 15 · 18 · 25kg · 자중 650 · 780 · 625g). 이름은 모두 가상이다'],
      ['릴과 줄', `굵은 줄은 큰 릴에만 감긴다. 권사량 = 3호 기준 길이 × 3 ÷ 호수 — ${core.REEL_MIN_LINE_M}m도 안 감기면 던질 수 없다(4000번에 합사 8호는 75m). 드랙이 약하면 큰 고기가 줄을 끌고 나가고, 감긴 줄이 다 풀리면 스풀이 바닥나 끊어진다`],
      ['대와 바늘', '줄과 드랙 가운데 약한 쪽이 대가 버티는 힘의 1.5배를 넘으면 대가 먼저 부러질 수 있다. 바늘도 버티는 힘이 있다(감성돔 바늘 15kg · 트레블 훅 25kg · 돌돔 바늘 60kg · 참치 서클 훅 200kg) — 굵은 줄에 작은 바늘이면 바늘이 펴진다'],
      ['줄의 결', '8합사는 겉이 매끈해 덜 닳는다(솔라인 0.8배 · 바리보스 0.85배) · 보급형 4합사는 조금 빨리 닳는다(1.1배)'],
      ['파는 곳', '직판장 채비 코너와 낚시용품점'],
    ],
  },
  {
    id: 'tuna_real_size_323', round: 323, hidden: false, title: '참다랑어 크기는 실제 어획 크기로',
    lede: '도감의 참다랑어 체장 · 체중을 우리 바다에서 실제로 잡히는 크기로 고쳤다. 어린 고기와 큰 고기, 두 무리가 든다.',
    rows: [
      ['어린 고기', '남해와 제주에 드는 30kg 미만의 어린 고기(몸길이 50cm ~ 1m 남짓). 국제 관리 기준에서도 30kg이 소형어와 대형어를 가르는 금이다'],
      ['큰 고기', '여름 동해(강원 · 경북)에 드는 몸길이 1.5 ~ 2m, 100 ~ 150kg급. 2025년 7월 영덕에서 1,300여 마리, 2026년 6월 주문진에서 170여 마리가 한꺼번에 들었다'],
      ['가장 큰 것', '동해에서 300kg이 넘는 것도 잡혔다(2025년 2월 영덕 314kg). 다 자라면 몸길이 3m, 450kg에 이른다'],
      ['규제', '금지체장과 금어기는 없다. 대신 나라마다 한 해에 잡을 수 있는 양(어획 한도)이 정해져 있다'],
      ['위키 표기', '체중은 1kg부터 kg으로 적는다(10000~80000 g처럼 큰 숫자를 g로 늘어놓지 않는다)'],
    ],
  },
  {
    id: 'new_species_art_322b', round: 322, hidden: false, title: '새 어종 9종 그림 · 손질 열림',
    lede: '전어 · 청어 · 멸치 · 참조기 · 백조기 · 붉바리 · 자바리 · 다금바리 · 능성어의 그림이 들어왔다. 도감 · 가방 · 도마가 제 그림으로 그려지고, 아홉 종 모두 손질할 수 있다.',
    rows: [
      ['어종 그림', '아홉 종의 옆모습 그림 — 도감 카드 · 어획 결과 · 가방 칸 · 손질 도마 옆면이 같은 그림을 쓴다. 다금바리는 실물 사진을 보고 다시 그렸다(뾰족한 주둥이 · 앞으로 나온 아래턱 · 머리보다 높은 몸통)'],
      ['필렛 그림', '어종마다 갈빗대 붙은 필렛 · 갈빗대 뗀 한 면 필렛 · 껍질 붙은 필렛 · 순수 필렛. 전어 · 청어 · 멸치는 잔뼈를 핀셋으로 뽑아 한 덩이로 남으므로 한 면 필렛이 따로 없다'],
      ['손질 열림', '전어 · 청어 · 멸치 = 작은 생선 공정 / 참조기 · 백조기 · 붉바리 · 자바리 · 다금바리 · 능성어 = 방어류 흐름 삼장뜨기. 회썰기까지 제 필렛 그림으로 이어진다'],
      ['큰 바리 해체', '자바리 · 다금바리 · 능성어는 80cm부터 4덩어리 해체 — 덩어리 살빛은 붉은 살이 아니라 흰 살이다'],
    ],
  },
  {
    id: 'scute_new_species_322', round: 322, hidden: false, title: '전갱이 모비늘 제거 · 새 어종 9 · 확정 유도선 4종',
    lede: '전갱이류는 밑손질에서 옆줄의 딱딱한 모비늘을 칼로 저며 낸다. 전어 · 청어 · 멸치 · 참조기 · 백조기 · 붉바리 · 자바리 · 다금바리 · 능성어가 바다에 들어왔다.',
    rows: [
      ['모비늘 제거', '전갱이류만 가진 옆줄 뒤쪽의 가시 비늘 줄 — 비늘치기로는 안 벗겨진다. 밑손질 작업 목록에 「모비늘 제거」가 하나 더 생기고(머리 · 지느러미 · 비늘과 순서 자유), 칼을 눕혀 꼬리 자루에서 머리 쪽으로 앞면 · 뒷면 한 번씩 저민다. 저민 면은 누런 빗살 줄이 벗겨져 옅은 띠가 남는다. 고등어 · 방어 · 다랑어에는 없다'],
      ['청어과 셋', '전어(가을 · 서해 · 남해 내만 · 금어기 5.1~7.15 — 강원 · 경북은 빠진다) · 청어(겨울 동해 · 20cm 이하 방생) · 멸치(봄 · 가을 표층 떼). 작은 바늘 여러 개 채비와 크릴에 문다'],
      ['조기류 둘', '참조기(서해 · 추자도 바닥 · 15cm 이하 방생 · 7월 금어기) · 백조기(표준명 보구치 · 여름 서해 · 남해 선상). 갯지렁이에 잘 문다'],
      ['바리류 넷', '붉바리(남해 · 제주 얕은 암초 · 여름) · 능성어(구문쟁이 · 암초) · 자바리(제주에서 다금바리라 부르는 큰 바리 · 가끔) · 다금바리(표준명 · 깊은 바다 · 5~8월에 아주 드물게 · 1m 안팎). 생미끼 · 생선살 · 루어. 물면 굴로 처박는다'],
      ['드문 어종', '자바리 · 다금바리는 바다 · 철 · 수심 · 미끼가 다 맞는 자리에서도 드물다 — 가장 알맞은 자리에서 자바리는 스무 번에 한 번, 다금바리는 백 번에 한 번꼴'],
      ['손질 갈래', '전어 · 청어 · 멸치 = 작은 생선 공정 / 참조기 · 백조기 · 붉바리 = 방어류 흐름 삼장뜨기 / 자바리 · 다금바리 · 능성어 = 같은 삼장뜨기, 80cm부터는 4덩어리 해체'],
      ['값', '참조기 kg 30,000 · 붉바리 90,000 · 능성어 65,000 · 자바리 150,000 · 다금바리 170,000원(기본값 — 위판 시세가 잡히면 그 값). 전어 12,000 · 청어 6,000 · 멸치 5,000 · 백조기 10,000원'],
      ['확정 유도선', '벵에돔에 이어 전갱이 · 긴꼬리벵에돔 · 감성돔의 손질 유도선을 실측값으로 바꿨다(시메부터 박피까지 — 지아이뼈 선은 그림의 혈합육 줄을 따른다)'],
    ],
  },
  {
    id: 'pin_stage_whole_side_321', round: 321, hidden: false, title: '지아이뼈는 한 면 필렛에서 가른다 · 1면 · 2면 뜨기 선 공통',
    lede: '갈빗대를 떼어 낸 다음 화면은 등살과 뱃살이 붙은 한 면 필렛이다. 가운데 지아이뼈 줄을 두 번 그어 가른 뒤부터 한 덩어리 필렛 그림이 나온다.',
    rows: [
      ['단계와 그림', '갈빗대 제거 = 갈빗대 붙은 한 면 필렛 → 지아이뼈 분리 = 갈빗대만 뗀 한 면 필렛 → 박피 = 껍질 붙은 한 덩어리 → 손질 끝 = 순수 한 덩어리. 갈빗대 단계와 지아이뼈 단계는 필렛이 같은 방향(머리 왼쪽)으로 놓인다'],
      ['전에는', '지아이뼈를 가르기 전인데 이미 가른 한 덩어리 그림이 나왔다(319에 필렛 그림을 한 덩어리로 바꾸면서 생긴 잘못 — 감성돔 · 잿방어는 그전부터)'],
      ['유도선', '지아이뼈 분리 선은 그 어종 한 면 필렛 그림의 혈합육 줄을 따라간다(흰 살은 살 높이 가운데). 같은 선을 두 번 긋는 것은 그대로'],
      ['어종', '돔류 · 방어류 흐름 21종. 감성돔 · 잿방어의 한 면 필렛은 원본 사진 한 장을 같이 쓴다. 작은 생선은 잔뼈를 핀셋으로 뽑아 필렛이 한 덩이 그대로다'],
      ['가방', '갈빗대만 뗀 필렛(「껍질이 붙어있는 … 필렛」)의 아이콘도 한 면 필렛이다. 지아이뼈를 가른 뒤의 「순살 필렛」부터 한 덩어리 아이콘'],
      ['1면 · 2면 뜨기', '장뜨기 화면은 어종군이 같은 그림을 쓴다 — 유도선 8개는 벵에돔에서 확정한 자리를 돔류 · 방어류 흐름 전체가 같이 쓴다(장어류 · 넙치류 · 참치 해체는 이 단계가 없다)'],
    ],
  },
  {
    id: 'side_view_own_art_320', round: 320, hidden: false, title: '손질 옆면은 언제나 그 생선 그림',
    lede: '손질하는 동안 생선을 옆에서 보는 화면은 어느 자세로 두었든 그 어종의 그림이다. 머리와 지느러미를 뗀 모습 그대로 꼬리 칼집까지 이어진다.',
    rows: [
      ['옆면', '배 속을 씻은 뒤 생선을 뒤집지 않은 채 다음 작업(꼬리 칼집 · 장뜨기)을 골라도 도마에는 그 어종 그림이 나온다 — 전에는 방어류 흐름은 잿방어, 돔류 흐름은 감성돔 그림으로 바뀌었다'],
      ['어종', '둥근 생선 27종 전부(돔류 흐름 9 · 방어류 흐름 13 · 작은 생선 5). 넙치류 · 장어류 · 참치 해체는 처음부터 제 그림이다'],
      ['그대로인 것', '배를 위에서 보는 화면(내장 · 혈관 · 세척)과 등쪽 · 배쪽 장뜨기 화면은 어종군 공용 그림에 어종 색을 입힌다'],
      ['함께 고친 것', '설계도 종이가 채비 칸 후보로 뜨던 것 · 지역 가공품 다섯(과메기 · 명이 장아찌 · 오징어순대 · 대구포 · 반건조 옥돔)의 설명이 「비상 식량」으로만 나오던 것 · 도움말의 가게 종류(13종)와 영업시간(낚시용품점 24시간 · 종묘사 · 방앗간 8 ~ 19시 · 철물점 8 ~ 20시 · 가공장 7 ~ 20시)'],
    ],
  },
  {
    id: 'split_fillet_art_319', round: 319, hidden: false, title: '필렛 그림은 두 덩어리 중 한 덩어리 · 벵에돔 칼선 확정',
    lede: '지아이뼈를 가르는 돔류 · 방어류의 순수 · 껍질 붙은 필렛 그림이 반쪽 필렛 통째가 아니라, 감성돔 · 잿방어처럼 가늘고 긴 등살 한 덩어리가 됐다. 벵에돔 손질 칼선이 사용자 확정 좌표로 바뀌었고, 칼선 끝 너머 가는 목으로 붙어 남던 지느러미 끝도 지운다.',
    rows: [
      ['한 덩어리', '지아이뼈 분리 뒤 한 면에서 껍질 붙은 필렛이 두 장 나온다 — 그림 한 장이 그 한 덩어리다. 혈합육이 있는 어종은 가른 면을 따라 띠로 보이고, 껍질 붙은 필렛은 등 쪽 가장자리에만 껍질 띠가 있다'],
      ['어종', '참돔 · 벵에돔 · 긴꼬리벵에돔 · 돌돔 · 강담돔 · 망상어 · 용치놀래기 · 방어 · 부시리 · 고등어 · 전갱이 · 삼치 · 농어 · 우럭 · 청볼락 · 황볼락 · 열기 · 숭어 · 가숭어(19). 감성돔 · 잿방어는 원래 그림, 꽁치 같은 작은 생선은 잔뼈를 핀셋으로 뽑아 한 덩이 그대로'],
      ['어디에', '도마(박피 · 손질 끝) · 가방 아이콘 · 회썰기 탑뷰 · 측면 · 한 점 — 지아이뼈를 가르는 단계는 한 면 필렛이다(321)'],
      ['벵에돔', '시메부터 갈빗대 제거까지 22단계 칼선이 사용자가 확정한 자리다. 지아이뼈 · 박피 칼선은 새 그림에서 다시 맞춘다'],
      ['붙어 남은 지느러미 끝', '칼선 끝 너머 지느러미 끝이 가는 목(2 ~ 3칸)으로만 몸에 붙어 남으면 그것도 지운다. 원래부터 가는 꼬리 끝 · 가시는 그대로다. 그보다 굵게 남으면 칼선을 끝까지 그어 맞춘다'],
    ],
  },
  {
    id: 'home_u_fin_fragments_318', round: 318, hidden: false, title: '집 안에서도 U · 떠 있는 지느러미 조각은 지운다',
    lede: '활용 창(U)이 집 안과 첫날 홈타운에서도 열린다. 지느러미를 뗀 뒤 몸통과 떨어져 떠 있던 지느러미 끝 · 점은 도마 그림에서 지운다.',
    rows: [
      ['집 안 U', '채비하기 · 요리(도마) · 밑밥 · 제작 — 필드와 같은 창. ESC는 손질 · 회썰기 창부터 닫고, 그다음 활용 창, 그다음 일시정지 메뉴. 가방의 채비 열기도 이 창의 채비 탭'],
      ['첫날', '속초에 가기 전 첫날에도 U가 열린다(다른 창은 배운 만큼만 그대로). 직판장에서 팔 냉동 오징어는 도마에 올라가지 않는다'],
      ['지느러미 조각', '칼선은 선이 닿은 만큼만 지운다 — 선 끝 너머 지느러미가 밑동을 잃고 떠서 남던 것을 지운다. 몸통에 붙은 채 남는 지느러미는 칼선을 그 밑동까지 그어야 지워진다'],
    ],
  },
  {
    id: 'loin_breakdown_317', round: 317, hidden: false, title: '4덩어리 해체 · 지느러미는 그은 칼선대로 · 초상 상의 색',
    lede: '참다랑어와 큰 방어류는 삼면뜨기가 아니라 등살 · 뱃살 4덩어리로 해체한다 — 같은 방어라도 크기로 공정이 갈린다. 지느러미를 떼면 그림에서 그은 칼선 모양대로 잘리고, 캐릭터 만들기 초상의 티셔츠가 고른 상의 색을 따른다.',
    rows: [
      ['누가 해체하나', '참다랑어는 늘 · 방어 70cm · 부시리 80cm · 잿방어 100cm부터(크기 등급 「대」). 그보다 작으면 지금처럼 삼면뜨기'],
      ['앞 공정', '시메 · 피 빼기 · 비늘(참다랑어는 없음) · 머리 · 지느러미 · 내장 · 핏줄 · 세척은 방어류와 같다. 머리를 뗀 다음 가마살 덩이 둘을 떼어 낸다(큰 바리류는 가마살을 따로 내지 않는다)'],
      ['양면 해체', '1면 · 2면마다 옆줄 칼집 → 등살 떼기 → 뱃살 떼기 — 떼어 낼 때마다 껍질 붙은 덩어리 하나(등살 · 뱃살). 뗀 자리에는 척추와 가시가 드러난다. 그림과 유도선은 머리 · 지느러미를 지운 몸통 모양에서 한 식으로 나온다'],
      ['중골', '양쪽을 다 떼면 뼈 사이 살을 숟가락으로 긁어 「중골 살」을 받는다. 여기서 마치면 덩어리 넷은 껍질 붙은 채 가방에 남는다'],
      ['덩어리 다듬기', '덩어리마다 혈합육 떼기 · 껍질 벗기기 · 사쿠 나누기(순서 자유). 도마에서는 두 토막에서 다섯 토막으로 나누고, 가방에 들어오는 사쿠는 하나가 400g쯤이 되게 무게로 센다 — 큰 덩어리는 토막마다 사쿠가 여럿 나온다(방어 100cm = 덩어리마다 4개 · 참다랑어 200cm = 등살 덩어리 하나에 39개). 껍질 붙은 덩어리를 나중에 다시 도마에 올리면 그 덩어리 하나만 다듬는다 — 등급은 해체할 때 그대로'],
      ['사쿠 회썰기', '사쿠는 반듯한 살 덩어리 그림으로 일반 회뜨기(14컷) · 고급 사시미(16컷)를 탄다 — 「참다랑어 뱃살 회 조각」. 한 번에 사쿠 한 토막만 쓴다(사쿠가 400g쯤이라 한 점이 25 ~ 30g이다). 참다랑어는 뱃살이 등살보다 비싸다'],
      ['지느러미', '지느러미를 떼고 나면 그림에서 지우는 자리가 그은 칼선이다 — 몸 위 가장자리 선이면 선 위쪽, 아래 가장자리 선이면 아래쪽. 짧고 가파른 가슴지느러미 선은 몸을 지우지 않는다'],
      ['손질 창', '비늘치기 · 핏줄 긁기 게이지는 도마 아래(작업 목록 창과 겹치지 않는다) · 1면 뜨기 둘째 칼부터 막히던 것 고침'],
      ['초상 상의 색', '캐릭터 만들기 초상의 티셔츠가 고른 상의 색을 따른다(맨몸이면 그대로)'],
    ],
  },
  {
    id: 'fillet_species_art_316', round: 316, hidden: false, title: '어종별 필렛 그림 — 배를 가른 뒤에도 그 어종',
    lede: '배를 가른 뒤 도마 · 가방 · 회썰기에 나오는 필렛 그림이 어종마다 따로 생겼다(둥근 생선 27종 · 순수 · 껍질 붙은 · 갈빗대 붙은 세 가지). 그전에는 잿방어 · 감성돔 필렛에 어종 색을 약하게 입힌 그림이었다.',
    rows: [
      ['도마', '갈빗대 제거 = 그 어종의 갈빗대 붙은 필렛 · 지아이뼈 = 순수 필렛 · 박피 = 껍질 붙은 필렛(껍질 띠가 그 어종 몸 색 — 돌돔은 검은 줄무늬 · 고등어는 청록 물결 · 우럭은 짙은 회갈색). 꼬리가 왼쪽, 두툼하게 비스듬히 잘린 머리 쪽이 오른쪽'],
      ['유도선', '갈빗대 · 지아이뼈 · 박피 선은 어종 그림을 따라간다 — 그림 자리뿐 아니라 열마다 살의 위 · 아래 끝에 맞춰 옮겨, 꼬리가 뾰족한 필렛에서도 박피 손잡이 · 당기기 선이 살 밖으로 나가지 않는다'],
      ['가방', '「껍질과 갈빗대가 붙어있는 필렛」 · 「껍질이 붙어있는 (순살) 필렛」 · 손질을 마친 필렛 아이콘이 그 어종 그림'],
      ['회썰기', '일반 회뜨기 탑뷰 · 고급 사시미 측면 · 한 점 그림이 그 어종 필렛에서 나온다 — 컷 유도선도 그 필렛 윤곽으로 자리 잡는다. 회 조각 아이콘도 그 어종 한 점'],
      ['그대로인 것', '잿방어 · 감성돔의 순수 · 껍질 붙은 필렛은 원래 그림(그 어종이 원본이다 — 갈빗대 붙은 필렛만 새 그림). 참돔(야간)은 참돔 그림. 넙치류 · 두족류 · 장어류는 전용 그림 그대로'],
    ],
  },
  {
    id: 'wild_greens_tab_314', round: 314, hidden: false, title: '「농작물」 탭 · 산나물은 산나물끼리',
    lede: '산자락에서 캐는 산나물이 어종 · 수산생물 사이에 섞여 있던 것을 갈랐다. 위키는 「농사」 탭이 「농작물」이 되고 그 안에서 작물 · 산나물로 나뉜다. 게임 도감(N)에도 「산나물」 탭이 생겼다.',
    rows: [
      ['위키 「농작물」', '윗단 두 갈래 — 작물(텃밭 · 집 안 선반에서 기르는 86종과 농산물 · 씨앗 · 모종 · 농자재) / 산나물(산자락에서 뜯고 캐고 꺾는 아홉 — 곰취 · 산마늘 · 눈개승마 · 부지깽이 · 어수리 · 두릅 · 곤드레 · 엄나무순 · 쑥)'],
      ['산나물 카드', '자라는 곳 · 나는 달 · 보이는 때 · 거두는 법 · 나는 고장 · 거두면 — 금어기 · 조명 · 미끼처럼 바다 생물 줄은 없다. 텃밭에서도 기르는 여덟은 그 작물 카드로 건너가고, 작물 카드에서도 산나물로 돌아온다'],
      ['작물 쪽 이름', '텃밭에서 기르는 산나물 갈래는 「텃밭 산나물」'],
      ['어종 · 수산생물', '물고기 · 두족류 · 조개 · 갑각류 · 극피 · 자포동물만(86)'],
      ['게임 도감(N)', '탭 일곱 — 어종 도감 · 해양생물 · 산나물 · 아이템 · 요리 · 특산 · 나의 조과 기록. 해양생물 탭은 바다 생물 22, 산나물 탭은 아홉(손놀림 · kg당 값 · 나는 달 · 발견 줄 · 못 본 것은 실루엣과 「주간 · 산자락」)'],
    ],
  },
  {
    id: 'butchery_species_313', round: 313, hidden: false, title: '손질 어종 넓히기 · 어종마다 제 그림 · 요리 도구 파는 곳',
    lede: '농어 · 우럭 · 볼락 · 숭어와 작은 생선 다섯, 개서대 · 망상어 · 용치놀래기 · 갑오징어를 손질한다. 도마 위 생선은 개복하기 전까지 그 어종의 그림이다. 캠핑 요리 도구는 사이소 · 편의점이 판다.',
    rows: [
      ['몸통이 둥근 어종', '농어 · 우럭 · 청볼락 · 황볼락 · 열기 · 숭어 · 가숭어 — 방어류와 같은 삼면뜨기(시메 · 방혈 → 밑손질 → 배따기 … → 박피)'],
      ['작은 생선', '꽁치 · 학꽁치 · 눈퉁멸 · 보리멸 · 문절망둑 — 비늘 제거 → 머리 · 내장 제거 → 검은 막 · 혈합육 세척 → 삼장뜨기(윗살 · 아랫살 · 척추뼈) → 갈비뼈 제거 → 잔뼈 뽑기(핀셋). 시메 · 방혈 · 지느러미 · 꼬리 칼집 · 박피가 없다'],
      ['돔류 트리', '망상어 · 용치놀래기 — 감성돔과 같은 공정 · 그림은 제 것(용치놀래기는 암수 그림이 다르다)'],
      ['광어 트리', '개서대 — 다섯장뜨기(머리 S자 절단 · 엔가와 · 박피)'],
      ['도마 방향', '넙치 · 강도다리 · 개서대는 머리가 왼쪽, 도다리와 문치가자미는 오른쪽이다. 칼선도 그 방향이고, 포를 뜰 때 도마를 돌리는 방향도 반대다(Shift+R)'],
      ['갑오징어', '무늬오징어와 같은 손질(시메 → 개복 · 내장 → 뼈 → 껍질 → 날개 · 아가미 → 머리부 분할)'],
      ['어종마다 제 그림', '개복하기 전 도마 위 생선(시메 · 방혈 · 비늘 · 머리 · 지느러미 · 꼬리)은 손질되는 모든 어종이 그 어종의 그림이다 — 고등어 · 전갱이 · 삼치 · 문치가자미 · 도다리 · 강도다리도. 유도선은 그 그림 위로 옮겨 그린다. 배를 가른 뒤의 장뜨기 · 필렛 그림은 어종군 공용(어종 색으로 물듦)'],
      ['요리 도구', '생활용품점 사이소 — 휴대용 가스스토브 · 부탄 캐니스터 · 코펠 냄비 · 양념 / 편의점 — 휴대용 가스스토브 · 부탄 캐니스터 · 양념. 새 게임 가방에는 요리 도구가 없다'],
      ['아직', '장어류(붕장어 · 갯장어 · 먹장어) · 참다랑어 · 복어는 손질 준비 중'],
    ],
  },
  {
    id: 'portrait_fest_okseon_312', round: 312, hidden: false, title: '얼굴 초상 · 축제 알림 · 밤의 정옥선 · 봉돌 채비',
    lede: '상투처럼 당겨 묶은 머리에서 민머리 윤곽이 비치지 않는다. 첫날 축제 소식은 집을 나선 뒤에 듣는다. 밤에 좌판 거리에 닿으면 할머니가 가까운 가게에서 나온다. 원투 채비는 감아도 바닥으로 꽂히지 않는다.',
    rows: [
      ['얼굴 초상', '머리 모양이 민머리보다 작으면(상투) 머리칼 밖으로 비어져 나온 정수리를 그리지 않는다 — 흰 · 밝은 머리에서 보이던 피부색 호 · 머리칼 사이 살색 점이 없다. 캐릭터 만들기 · 대화창 · 일지가 같은 초상'],
      ['첫날 축제 소식', '집 안 튜토리얼(상자 ~ 오징어 · 저장) 동안에는 알리지 않는다 — 오징어를 챙겨 집을 나서면 지역 채널에 한 줄(손목시계를 차면 알람)'],
      ['밤의 좌판 거리', '처음 좌판 거리에 닿았을 때 정옥선 씨가 좌판에 없으면(저녁 7시 ~ 새벽 3시 — 집에 있다) 가까운 가게 문에서 나와 나와 마주친다. 말을 걸 때까지 그 자리에 있다'],
      ['철물점 둘 더', '부산 백운포 용호동 가게 거리(용호철물) · 독도 동도 경비대 옆(독도 보급철물)'],
      ['봉돌 채비 감기', '중층에 떠 있던 원투 채비는 감아도 바닥으로 꽂히지 않는다 — 무게대로 살짝 뜬다(무거울수록 덜). 바닥에 닿아 있던 무거운 봉돌(30g 넘게)만 바닥을 긁으며 따라오고, 내려가는 쪽은 그 봉돌이 가라앉는 빠르기로'],
      ['봉돌 채비 바닥', '놔두면 바닥에 닿는다 — 수심 정보에 「바닥 … · 닿음」, 그림은 봉돌이 바닥에 눕고 미끼가 그 위(목줄 끝). 찌 없는 채비에는 매듭 한계선이 없다'],
    ],
  },
  {
    id: 'hardware_herb_311', round: 311, hidden: false, title: '철물점 · 쑥(약초)',
    lede: '철사 · 목재 같은 제작 재료는 철물점이 판다. 약초는 산자락에서 쑥을 뜯어도 얻는다.',
    rows: [
      ['철물점', '철사 · 목재 · 에폭시 · 도료 · 무명천 · 목장갑 — 8~20시. 속초 항구 앞(항구철물) · 남쪽 시내(설악철물공구) · 부산 남항(남항철물) · 여수 · 서귀포'],
      ['다른 고장 철물점', '울산 방어진철물 · 포항 구룡포철물 · 거제 지세포철물 · 해금강철물 · 태안 안흥철물 · 만리포철물 · 제주 제주철물공구 · 모슬포철물 · 울릉 도동철물 · 인천 연안철물 · 부산 백운포 용호철물 · 독도 보급철물 — 지도에 망치 표시'],
      ['식자재마트', '식재료 가게 — 제작 재료는 팔지 않는다(굵은소금은 판다)'],
      ['밤에는', '생활용품점 사이소 · 수산물 직판장도 같은 재료를 판다(직판장은 철사 · 목재)'],
      ['편의점 이름의 가게', '지도에서 생활용품점으로 잡히던 편의점 체인(속초 11곳)은 이제 편의점이다'],
      ['쑥(약초)', '3~10월 · 낮 · 어느 고장 산자락에나 난다 — 잎을 뜯는다(1~2개). 거두면 약국에서 파는 것과 같은 약초 — 상비약 · 쑥 모기향 재료'],
    ],
  },
  {
    id: 'craft_mats_farm_intro_310', round: 310, hidden: false, title: '제작 재료 · 농사 입문',
    lede: '철사 · 목재 같은 제작 재료는 밤에도 산다. 농사는 속초 좌판의 정옥선 씨가 처음 가르쳐 준다.',
    rows: [
      ['철사 · 목재', '식자재마트(10~22시) · 생활용품점 사이소 · 수산물 직판장(그물망 옆) — 사이소와 직판장은 밤에도 연다'],
      ['에폭시 · 도료 · 무명천', '에폭시 · 도료는 식자재마트 · 사이소, 무명천은 약국 · 사이소. 굵은소금은 식자재마트 · 직판장'],
      ['약초', '약국(10~22시)에서만 판다 — 상비약 · 쑥 모기향에 쓴다'],
      ['광질이 필요한가', '아니다 — 도면 재료는 모두 가게 · 채집 · 손질에서 나온다. 주석 잉곳도 직판장이 판다'],
      ['농사 입문', '「귀퉁이 바구니」 — 레벨 12가 되면 속초 좌판의 정옥선 씨가 남는 씨앗 · 모종을 나눠 준다(철마다 다르다). 두 칸 심고 처음 거두면 「첫물」로 이어진다'],
      ['텃밭은 언제나', '입문 이야기 없이도 집 마당 텃밭 · 집 안 선반에서 기를 수 있다 — 이야기는 안내와 선물이다'],
    ],
  },
  {
    id: 'plates_beads_twitch_309', round: 309, hidden: false, title: '접시 · 반달구슬 · 트위칭',
    lede: '밤에도 회를 접시에 담고 반유동 찌 채비를 엮을 수 있다. 트위칭한 채비는 무게대로 내려온다.',
    rows: [
      ['사시미 접시', '식자재마트(10~22시) · 생활용품점 사이소는 소 · 중 · 대 · 특대 넷 · 편의점(24시간)은 소 · 중. 값은 어디서나 같다'],
      ['반달구슬 · 쿠션고무', '사이소 초보 기본 채비에도 있다(한 팩 16개 · 한 봉지 5개) — 찌 세트의 「구슬」 · 「쿠션고무」 칸에 끼운다. 직판장 · 낚시용품점도 판다'],
      ['트위칭', '좌클릭 두 번 — 원투 · 찌 · 루어 채비 모두 「채비가 살짝 떴다 가라앉습니다」. 0.2초에 1m 빠르게 떠오른다'],
      ['내려오는 속도', '정해진 그림이 아니라 그 채비의 무게대로다 — 가벼운 찌 채비는 천천히(0.5초에 약 0.1m), 무거운 봉돌 원투는 곧바로 바닥에 돌아온다'],
    ],
  },
  {
    id: 'interior_together_308', round: 308, hidden: false, title: '집 안에서 서로 보기',
    lede: '같은 집 안에 있는 집주인과 손님은 서로를 본다. 걸어 다니는 모습도, 소파에 앉은 모습도 그대로다.',
    rows: [
      ['누가 보이나', '같은 집 안에 들어와 있는 사람만 — 집주인은 손님을, 손님은 집주인을(손님이 여럿이면 서로도) 본다. 마당에 있는 사람은 집 안에 그려지지 않는다'],
      ['보이는 모습', '그 사람이 만든 얼굴 · 입은 옷 · 이름표 · 걸어 다니는 모습 · 소파 · 의자에 앉은 자세(가구에 가려 다리가 숨는다)'],
      ['알림', '누가 들어오면 「OO 씨가 들어왔다.」, 나가면 「OO 씨가 나갔다.」 한 줄 — 들어선 직후에 이미 있던 사람은 조용히 보인다'],
      ['우클릭', '손님이 집주인을 우클릭하면 「집 구경 마치기」, 집주인이 손님을 우클릭하면 「손님 배웅하기」'],
      ['앉아 있기', '소파 · 의자에 앉은 손님은 집주인이 그 가구를 옮기지 않는 한 계속 앉아 있다'],
      ['마당에서 보면', '집 안에 들어간 사람은 마당에서는 마지막 자리에 흐리게 「집 안」 배지와 함께 보인다(전과 같다)'],
    ],
  },
  {
    id: 'interior_visit_307', round: 307, hidden: false, title: '집 안 구경 · 남의 집 할 일 화살표',
    lede: '집 구경 중인 손님은 집주인 집 안에도 들어가 꾸민 모습을 볼 수 있다. 보기만 하고, 집 안의 일은 집주인이 한다.',
    rows: [
      ['들어가기', '남의 집 문 앞에서 [F] 「집 안 구경하기」 — 집주인이 꾸민 가구 · 화분(물이 말랐는지까지) · 켠 스탠드 · 수조의 고기 · 벽 어탁이 그대로 보인다'],
      ['할 수 있는 것', '걸어 다니며 보고, 소파 · 의자에 앉았다 일어설 수 있다(쉬기 · 라디오 · 식사는 내 집에서). 내 가방 · 장비 · 일지는 그대로 열린다'],
      ['집주인 몫', '침대(저장) · 옷장 · 선반 · 냉장고 · 부엌 · 스탠드 · 수조 · 화분 · 고양이 · 가구 옮기기 — 손님 앞에는 [F] 표시가 뜨지 않는다. 보관함 속 물건은 손님에게 보내지도 않는다'],
      ['따라오는 모습', '집주인이 가구를 옮기면 손님 집 안에도 몇 초 안에 따라온다(선 자리가 막히면 현관으로 비킨다). 집주인이 집 안에 들어가 있어도 집 구경 청을 받는다'],
      ['끝', '집 안에 있는 동안 배웅받거나 집주인이 자리를 비우면 밖으로 나와 내 집으로 돌아온다. 손님의 세이브는 처음부터 끝까지 그대로다'],
      ['할 일 화살표', '남의 집 마당에서는 할 일 화살표(노란 · 파란 고리)가 사라진다 — 「지금 할 일」 줄은 그대로고, 내 집이나 다른 곳으로 가면 다시 뜬다'],
    ],
  },
  {
    id: 'bait_visit_306', round: 306, hidden: false, title: '빈 바늘 · 집 구경',
    lede: '따먹힌 미끼는 하나뿐이고, 그 바늘은 감아 들이기 전까지 빈 바늘이다. 함께하기에서는 친구의 집을 청해 구경할 수 있다.',
    rows: [
      ['따먹힘', '입질이 챔질 없이 끝나면 미끼를 하나 따먹힌다 — 가방의 같은 미끼가 한꺼번에 사라지지 않는다'],
      ['빈 바늘', '따먹힌 바늘은 감아 들여 다시 던지기 전까지 빈 바늘이라 고기가 물지 않는다(반짝이 바늘만 남으면 전갱이만 · 미끼 칸이 빈 채 던져도 같다)'],
      ['입질 유도', '1 · 2단계 입질 중 감기를 1초 이어 가거나 뒷줄을 견제하면 70% 확률로 3단계(완전 흡입)가 온다 — 감아 들이는 중에도 걸린다'],
      ['집 구경 청하기', '1칸 안의 사람을 우클릭 → 「집 구경 청하기」 — 집주인이 1분 안에 「들이기」를 누르면 그 집으로 간다(나중에는 일시정지 메뉴에서)'],
      ['손님이 보는 것', '집주인의 마당 · 텃밭 · 우편함 깃발을 지금 모습 그대로 본다 — 보기 · 말 · 거래 · 선물만 되고 손님의 세이브에는 아무것도 남지 않는다'],
      ['끝', '손님이 마치거나 · 다른 곳으로 가거나 · 집주인이 배웅하거나 · 어느 쪽이 자리를 비우면 끝나고 손님은 내 집으로 돌아온다(307 — 집 안 구경은 위 항목)'],
    ],
  },
  {
    id: 'hometown_own_305', round: 305, hidden: false, title: '홈타운은 사람마다 한 벌',
    lede: '홈타운은 각자의 집이다. 함께하기 세션에서도 친구의 집과 내 집은 서로 다른 곳이고, 집 안의 것은 그 집 주인 것이다.',
    rows: [
      ['서로의 홈타운', '친구가 제 집 마당에 서 있어도 내 마당에는 보이지 않는다 — 마당에 놓은 화구 · 거치대 · 통발, 캔 채집 자리도 그 집 것만 바뀐다. 같은 칸에 각자 놓을 수 있다'],
      ['같은 하늘', '날씨는 같은 마을 하늘이라 모두 같다'],
      ['주인 것', '집 안 · 텃밭 · 우편함 · 마당 설치물은 그 집 주인 것이다(옛 세이브도 불러올 때 주인을 적는다)'],
      ['남의 집에서', '보기 · 말 · 거래 · 선물만 된다 — 집 안 · 우편함 · 텃밭 · 마당 꾸미기 · 설치 · 거두기 · 채집은 「남의 집 …」 한 줄과 함께 막힌다'],
      ['머무는 집', '남의 집은 함께하기에 접속해 있고 · 주인이 지금 있고 · 방문이 허락됐을 때만 — 아니면 내 집으로 들어가고 까닭을 한 줄로 알려 준다. 주인이 나가면 몇 초 안에 내 집으로 돌아온다'],
      ['다음', '방문 신청 · 허락 · 주인 집 모습 보기는 아직 없다(지금은 언제나 내 집)'],
    ],
  },
  {
    id: 'butchery_flow_304', round: 304, hidden: false, title: '손질 작업 목록은 그 생선의 공정대로',
    lede: '고등어 손질이 「비늘치기」에서 막히던 것을 고쳤다. 작업 목록은 그 생선에게 실제로 있는 공정으로만 짜인다.',
    rows: [
      ['고등어', '잔비늘이라 비늘을 치지 않는다 — 밑손질은 머리 제거 · 지느러미 제거 둘. 시메 · 방혈 → 밑손질 → 배따기 … → 박피까지 27단계 · 필렛 2장'],
      ['막혔던 까닭', '목록에 「비늘치기」가 떠 있어 누르면 화면은 비늘치기인데 칼질은 배따기 · 필렛 뜨기로 넘어갔고, 갈빗대 단계(살 위로 뷰 — 뒤집기로는 못 간다)에서 멈췄다'],
      ['이미 막힌 손질', '창을 닫으면(✕ · ESC) 원물이 그대로 돌아온다 — 다시 올려 손질하면 된다'],
      ['점검', '손질되는 22종(돔류 7 · 방어류 3 · 고등어 · 전갱이 · 삼치 · 넙치류 4 · 오징어 3 · 문어 2)을 손질 창 규칙대로 끝까지 돌려 본다'],
    ],
  },
  {
    id: 'dish_photos_303', round: 303, hidden: false, title: '지역 요리 사진 넷',
    lede: '그 고장 이야기를 끝내면 배우는 지역 요리 넷에 제 사진이 생겼다. 요리 창 · 가방 · 도감에서 같은 계열 기본 요리 그림을 빌리지 않는다.',
    rows: [
      ['거제 대구탕', '검은 양수 냄비 · 뽀얀 맑은 국물 · 큰 입 대구 머리와 반점 무늬 토막 · 곤이 · 미나리'],
      ['제주 옥돔구이', '배를 갈라 넓적하게 펼친 옥돔 한 마리 · 둥근 이마 · 분홍빛 붉은 껍질 · 구운 자국 · 레몬'],
      ['구룡포 꽁치조림', '얕은 냄비 · 주둥이가 뾰족한 꽁치 · 양념 밴 무와 시래기 · 빨간 양념'],
      ['여수 하모 샤부샤부', '맑은 금빛 국물에 꽃처럼 피어난 갯장어 살 · 부추 · 팽이버섯 · 대추'],
      ['도감', '요리 「발견 기록」 칸의 요리 그림 · 못 만든 변형 실루엣이 칸 바탕에 가려 보이지 않던 것을 고쳤다'],
    ],
  },
  {
    id: 'fish_price_302', round: 302, hidden: false, title: '생선 값 다시 보기 — 경락 표에 없던 여섯',
    lede: '잡히는 물고기 60종의 kg 단가와 마리 값을 실제 시세와 대조했다. 값표에 없어 「g당 10원」으로 팔리던 물고기와 실제보다 낮던 물고기의 값을 고쳤다.',
    rows: [
      ['새로 넣은 값', '용치놀래기 kg 13,000원(국내 도매 1.05~1.58만) · 열기 18,000원 · 황볼락 15,000원 · 망상어 7,000원 · 문절망둑 6,000원 · 밤에 낚은 참돔은 참돔과 같은 값'],
      ['올린 값', '쥐치 14,000 → 26,000원(국내 도매 2.6~3만 — 말쥐치의 두 배 넘는 횟감) · 도루묵 6,000 → 9,000원(2023년 위판 평균 9,177원)'],
      ['그대로', '갈치(노량진 경락 평균보다 이미 높다) · 근거를 못 찾은 복섬 · 개서대 · 노래미 · 눈퉁멸 · 보리멸 · 성대 — 작은 물고기는 한 마리 1,000원 바닥이 받친다'],
      ['시장 시세 연동', '「볼락」 품목의 우럭 · 쏨뱅이 품종이 청볼락 시세로 잡히던 것을 바로잡았다 · 불볼락 · 황볼락 · 놀래기 · 망상어 · 망둥어 품목도 알아본다'],
    ],
  },
  {
    id: 'festivals_298', round: 298, hidden: false, title: '지역 축제 달력 — 축제 달과 절정 주',
    lede: '고장마다 해마다 같은 때에 축제가 선다 — 속초 양미리·도루묵(11월) · 부산 자갈치(10월) · 구룡포 과메기(11월) · 거제 대구(12월) · 모슬포 방어(11월) · 울릉도 오징어(8월) · 안면도 대하(9월) · 소래포구(9월) · 여수 섬슐랭(11월). 축제 달 내내 그 고장 가게가 축제 특산을 더 쳐주고, 실제 축제가 열리는 절정 주에는 값이 더 오르고 거리가 붐비고 그 고장 사람이 일손을 부탁한다. 열린 고장의 축제는 일지 「나날」과 라디오로 안다.',
    rows: [
      ['축제 달', '달 내내 — 그 고장 가게에서 축제 특산을 팔면 값 ×1.1 · 직판장 축제 매대의 그 고장 가공품 20% 싸게 · 거리 1.25배 · 그 고장 사람이 축제 일손을 부탁한다 · 라디오 「이달 … 열립니다」'],
      ['절정 주', '실제 축제가 열리는 며칠(해마다 같은 날짜로 어림) — 값 ×1.3 · 축제 매대 30% 싸게 · 거리 두 배(땅 상한도 두 배) · 축제 일손 품삯 ×1.3 · 첫날 손목시계 알람과 채널 「[축제]」(해마다 한 번)'],
      ['값은 그 고장에서만', '축제 값은 그 고장에서 얻은 특산을 그 고장 가게에서 팔 때만 붙는다. 제철 배율과 곱하고, 다른 고장에 가져가는 택배 차익과는 따로다(위판에는 안 붙는다)'],
      ['일지 「나날」', '앞으로 칸에 열린 고장의 축제가 가까운 순으로 — 「지금 한창」 · 「축제 달 · N일 뒤 절정」 · 「N일 뒤」. 도감 「특산」 카드에도 축제와 기간이 적힌다'],
      ['축제 아홉', '속초 양미리·도루묵(속초항 · 11/7~16) · 부산 자갈치(10/17~26) · 구룡포 과메기(아라광장 · 11/13~19) · 거제 대구(외포항 · 12/15~23) · 모슬포 방어(11/19~23) · 울릉도 오징어(저동항 · 8/3~9) · 안면도 백사장 대하(9/20~27) · 소래포구(9/25~28) · 여수 섬슐랭 페스타(11/1~3) — 2024 ~ 2026년 실제 일정에서 어림'],
      ['없는 곳', '울산(정자 가자미) · 울릉 산나물 · 독도는 확인된 축제가 없어 비워 두었다'],
    ],
  },
  {
    id: 'gifts_297', round: 297, hidden: false, title: '인물 선물 — 드리고 싶은 게 있어요',
    lede: '말을 걸면 「드리고 싶은 게 있어요.」가 선다 — 가방에 줄 수 있는 것이 있을 때만. 먹을거리 · 가공품 · 술 · 커피 · 단것을 하나 고르면 그 사람이 받고 한마디 한다. 아주 좋아하는 것이면 우호도가 크게, 싫어하는 것이면 조금 깎인다. 한 사람에게 하루 한 번이다. 반응을 보면 그 사람 취향이 수첩에 적힌다.',
    rows: [
      ['고르기', '선택지를 누르면 「선물 고르기」 창이 열린다. 장비 · 이야기 물건 · 번호 붙은 개체는 보이지 않고, 먹을거리 · 농산물 · 가공품 · 요리 · 술 · 커피 · 단것 · 담배만 선물이 된다. 하나를 고르고 「건네기」'],
      ['반응', '아주 좋아함 · 좋아함 · 보통 · 싫어함 — 사람마다 다른 한마디. 그 사람 고향 특산(그 고장에서 얻은 것)은 적어도 좋아한다. 가게에서 산 같은 물건은 특산이 아니다'],
      ['우호도', '아주 좋아함 +0.12 · 좋아함 +0.06 · 보통 +0.02 · 싫어함 −0.06. 선물의 효과는 우호도뿐이다 — 값 · 보상 · 품삯은 바뀌지 않는다'],
      ['하루 한 번', '같은 사람에게는 이야기 하루에 한 번만. 다시 누르면 「오늘은 이미 받았어요. 마음만으로 충분해요.」'],
      ['수첩', '일지(J) 수첩 맨 위 「선물 취향」 — 「정옥선 씨 — 막걸리를 아주 좋아함」처럼 건네 본 것만 적힌다'],
      ['선물 칭호', '아주 좋아하는 것을 처음 받은 사람 수로 센다 — 마을 사람 절반이면 「산타」(선물 우호도 +25%), 전원이면 「박애주의자」(선물 우호도 +50% · 상점 구매가 −3%). 싫어하는 것에는 배율이 걸리지 않는다'],
    ],
  },
  {
    id: 'mailbox_296', round: 296, hidden: false, title: '집 앞 우편함 — 유찰품 · 받지 못한 물건의 길',
    lede: '홈타운 집 문 앞 길 옆에 우편함이 섰다. 위판장에서 팔리지 않은 물건은 위판장이 집 우편함으로 돌려보내고, 걷은 통발이나 화구에서 내린 용기처럼 저절로 돌아오는 물건도 가방이 가득하면 사라지지 않고 우편함으로 온다. 편지가 오면 깃발이 올라가고 지역 채널 · 손목시계가 알린다.',
    rows: [
      ['우편함', '집 앞 길 오른쪽에 선다. 편지가 있으면 빨간 깃발이 올라가고 머리 위에 표시가 뜬다 — 미니맵에도 「우편함」. 앞에서 [F] 「우편함 열기」'],
      ['편지', '보낸 곳 · 제목 · 본문 · 붙어 온 물건. 「받기」를 누르면 가방에 들어오고, 자리가 모자라면 들어간 것만 빠지고 남은 것은 우편함에 있다. 든 동안 물건은 상하지 않는다'],
      ['유찰품', '위판장에 맡긴 물건이 팔리지 않으면 위판장이 「유찰된 물건을 돌려보냅니다」 편지로 집 우편함에 보낸다(회차가 서지 않은 날도 같다). 경매 전에 창구에서 찾아오는 길은 그대로다'],
      ['받지 못한 물건', '걷은 통발 · 화구에서 내린 용기처럼 저절로 돌아오는 물건은 가방이 가득하면 우편함으로 온다. 화구 자체는 가방에 자리를 만든 뒤에 회수한다'],
      ['알림', '편지가 오면 지역 채널에 「[우편]」 한 줄, 손목시계를 차고 있으면 알람. 붙어 온 물건을 다 받은 편지는 「지우기」로 치운다'],
    ],
  },
  {
    id: 'island_species_specialty_295', round: 295, hidden: false, title: '섬 어종 다섯 · 명산지 꼬리표 · 산지 매대 · 가공장 · 지역 레시피',
    lede: '자리돔 · 혹돔 · 옥돔 · 참다랑어가 바다에 들었고, 독도새우(도화새우)는 울릉 · 독도 바다의 새우 통발에서만 올라온다. 그 지역에서 얻은 특산은 이름 앞에 고장 이름이 붙고 가방 칸에 산지 봉인이 찍힌다. 다른 고장 가게에 가져가면 더 쳐주고, 구룡포 · 울릉 · 속초 · 거제 · 서귀포의 가공장에 맡기면 그 고장만의 가공품이 된다. 그 지역 이야기 한 편을 끝내면 그 고장 요리를 배운다.',
    rows: [
      ['섬 어종', '자리돔(제주 · 울릉 흔함 · 작다) · 혹돔(갯바위 큰 돔 · 울릉 · 제주) · 옥돔(제주 모래 바닥 30~200m · 금어기 7/21~8/20) · 참다랑어(50~300cm · 가장 센 파이팅 — 제주 · 울릉 · 남해) · 독도새우(새우 통발 · 울릉 · 독도 바다만 · 10~4월)'],
      ['명산지 꼬리표', '그 지역에서 잡은 · 캔 · 거둔 특산은 「구룡포 과메기」처럼 고장 이름이 앞에 붙고 가방 칸에 산지 봉인이 찍힌다. 가게에서 산 것은 특산이 아니다. 다른 지역 것과 섞이면 꼬리표가 사라진다'],
      ['산지 매대 · 택배 차익', '그 고장 직판장에는 특산 매대가 선다. 특산을 다른 고장 가게에 팔면 1.15배(제철 배율과 곱) — 위판 정산에도 원산지가 적힌다'],
      ['지역 가공장', '구룡포 과메기 덕장 · 울릉 명이 장아찌 · 속초 오징어순대 · 거제 대구포 · 서귀포 반건조 옥돔 — 재료와 공임을 맡기면 시간이 지나 가공품이 된다(방앗간처럼 손목시계가 알린다). 가공품은 상하지 않고 그 고장 특산이다'],
      ['지역 레시피', '과메기 쌈 · 오징어순대 · 거제 대구탕 · 옥돔구이 — 그 고장 이야기 한 편을 끝내면 배우고, 주재료는 그 어종만 든다'],
      ['도감 「특산」 탭', '열린 지역의 특산 카드(얻어 본 것은 밝게) — 제철 · 배율 · 유래 · 얻은 곳'],
    ],
  },
  {
    id: 'islands_specialty_294', round: 294, hidden: false, title: '울릉도 · 독도 · 지역 특산 · 집마다 문 소리',
    lede: '배로만 가는 두 섬이 열려 조행록 16 · 17장과 이야기 22편이 그 땅에서 벌어진다. 동해 먼바다는 부시리 · 방어 · 전갱이 같은 등푸른 물고기가 많고 광어 · 서대는 드물다. 어디서 잡고 캐고 거둔 것인지가 물건에 남아, 그 지역 특산이면 값을 더 쳐주고 상세보기에 유래가 적힌다. 집 문 앞에서는 집마다 다른 소리로 두드리거나 벨을 누른다.',
    rows: [
      ['울릉도 도동', '도동항에 내려 걷는다 — 행남등대 아래가 부시리 자리. 오세라 · 연태오 · 석대양 · 석독구가 산다(6장부터 · 배로만)'],
      ['독도 동도', '동도 접안시설 — 조사선으로 닿는 땅. 이야기로 온 사람이 접안시설 앞에 서 있다(7장부터 · 배로만)'],
      ['동해 먼바다 어종', '울릉 · 독도는 제주처럼 돔류(참돔 · 돌돔 · 벵에돔)와 등푸른 물고기(부시리 · 방어 · 전갱이 · 고등어)가 흔하고, 모래 바닥 어종(광어 · 서대 · 도루묵)은 드물다. 제주 연안의 감성돔은 드문 쪽이다'],
      ['지역 특산 44', '속초 도루묵 · 부산 고등어 · 대저 토마토 · 방어진 방어 · 구룡포 꽁치 · 포항초 · 거제 대구 · 여수 갯장어 · 태안 꽃게 · 제주 은갈치 · 구좌 당근 · 울릉 명이 · 독도 대문어 … — 그 지역에서 얻은 것만(가게에서 산 것은 아니다). 제철이면 값 ×1.1~1.5, 제철 밖은 보너스의 절반'],
      ['얻은 곳 꼬리표', '잡은 · 캔 · 거둔 물건은 얻은 지역을 기억한다. 상세보기에 「특산」 · 「유래」 두 줄(지리적 표시 · 축제 · 주산지)이 붙는다'],
      ['집마다 문 소리', '문 앞 [F]는 집마다 「문 두드리기」(똑똑 세 가지) 또는 「벨 누르기」(띵동 세 가지) — 아파트 · 민박 · 관사는 벨. 같은 문을 쓰는 식구는 한 줄씩(탁씨 공방 부자 · 고만석 · 고해나 · 부순덕 · 강해솔 · 행남등대 관사)'],
    ],
  },
  {
    id: 'forage_feel_293', round: 293, hidden: false, title: '해루질 놀이 손맛 · 집 문 식구 · 일감 대사',
    lede: '실플레이 피드백으로 해루질 놀이의 손맛을 다시 잡았다. 떼기는 헛짚어도 틈이 덜 줄고, 파기는 도구 끝이 녀석에게 닿는 순간 잡히며, 당기기는 문어가 부풀 때 손을 뗄 시간이 생겼다. 같은 집에 사는 식구는 문 앞에서 따로 부를 수 있고, 일감을 물으면 그 사람이 자기 말투로 답한다.',
    rows: [
      ['떼기', '판 바탕이 옆에서 본 물가(하늘 · 바다 · 갯바위)가 됐다 — 거북손 · 홍합 · 굴은 바위에 붙어 산다. 틈(초록)과 집게 끝은 생물 그림 위에 그려져 키 큰 그림에 가려지지 않는다. 헛짚으면 틈이 0.85배(삿갓조개 0.62배)로 줄어 두 번째 자리도 할 만하다'],
      ['파기', '파는 양이 두 배, 소란은 천천히 차고, 쉬는 동안 구멍이 메워지는 빠르기는 1/3. 녀석은 「도구 끝이 닿는 선」에 그려져 구멍 바닥이 녀석 그림에 겹치는 순간 잡힌다. 쉬지 않고 파면 녀석이 더 빨리 달아난다(제한 16초)'],
      ['당기기', '문어가 몸을 부풀리는 예고가 0.7초로 길어졌고, 버틸 때 긴장이 오르는 세기는 1.1, 끌어내는 양은 0.34. 잠잠할 때만 당기면 5~8초에 올라온다(제한 22초)'],
      ['집 문 식구', '한 문을 쓰는 식구(부순덕 · 강해솔 · 탁씨 공방)는 문 앞 [F]가 「집 — 이름 부르기」로 한 줄씩이다. 해솔은 어머니와 한집이 됐고(구: 오세린의 집 문과 겹침), 하민지는 동쪽 아파트로 옮겼다'],
      ['일감 대사', '「일손이 필요하진 않으세요?」를 고르면 그 사람이 자기 말투로 답한다(21편 · 「OOO 씨」) — 구: 정의문 한 줄'],
    ],
  },
  {
    id: 'region_life', round: 292, hidden: false, title: '지역마다 일감 · 일과 · 낚시용품점',
    lede: '속초 밖 여덟 지역에서도 사람들에게 품삯 일을 받고, 그 사람들은 저마다 일과대로 일터와 집을 오간다. 포항 · 거제 · 태안에는 밤새 여는 낚시용품점이 생겼고, 라디오는 이야기가 열어 준 바다를 전부 읽는다.',
    rows: [
      ['품삯 일감', '속초 밖 8지역 인물 18편(지역마다 2~3) — 부산 가게 손질 · 수조 검역 · 울산 갑판 물청소 · 포항 야간 입고 정리 · 거제 계류줄 점검 · 여수 호텔 짐 · 태안 뱃전 녹 긁기 · 제주 해녀 탈의장 정리 · 촬영 보조 · 인천 보면대 나르기. 그 사람이 서 있는 지역에서 「일손이 필요하진 않으세요?」'],
      ['일과 · 집', '속초 밖 인물 20명이 집(문 앞 칸)을 얻어 일과대로 오간다 — 가게 주인은 새벽 장, 선장과 낚시꾼은 동트기 전부터, 작가 · 방송인 · 호텔 직원은 사무 · 손님 시간. 물류창고 야간 관리인 남궁현은 밤(18~06시)에만 밖에 있다. 밤낚시 동아리 · 폐어선 · 캠핑카 · 갯바위의 두 소녀는 집이 없어 늘 밖'],
      ['낚시용품점', '새 가게 종류 — 미끼 · 루어 · 에기 · 원줄 · 입문 대 · 릴 · 헤드랜턴을 팔고 24시간 연다(위판 창구 · 매입 없음). 포항 구룡포 둘 · 거제 지세포 · 해금강 · 태안 안흥 · 만리포에 하나씩, 여수 · 울산의 낚시점도 같은 종류'],
      ['편 지역 정정', '대본이 속초에서 벌어지는 다섯 편(배를 보러 가자 · 제주 항로 · 총회 · 합방 요청 · 하늬의 「빈 방」 넷)은 편의 지역을 대본대로 옮겼다 — 안내 화살표와 출장이 그 지역을 따른다'],
      ['라디오', '집 라디오가 이야기가 열어 준 바다(속초 · 부산 · 울산 · 포항 · 거제 · 여수 · 태안 · 제주 · 인천)를 차례로 읽는다 — 아직 닫힌 바다는 읽지 않는다'],
    ],
  },
  {
    id: 'guest_npc', round: 291, hidden: false, title: '출장 나온 사람 · 만나는 자리',
    lede: '다른 지역 이야기를 맡은 사람은 그 이야기가 열려 있는 동안 그 지역 항구에 나와 있다. 「너도 감천 왔냐」처럼 그 지역에서 만나야 하는 대화는 그곳에서만, 떠나기 전에 듣는 이야기는 그 사람 집에서 열린다.',
    rows: [
      ['출장', '의뢰인이나 대화 상대가 그 지역에 살지 않으면, 그 이야기를 받을 수 있는 동안 · 진행하는 동안 그 지역의 항구 · 시장 앞에 나와 선다. 이야기가 끝나면 돌아간다'],
      ['그 지역에서', '대본이 그 지역에서 만났다고 쓴 자리(도착 인사 · 현장에서 재기 · 건네기)는 그 지역에서만 열린다 — 집에 있는 그 사람에게 말을 걸어도 그 이야기는 나오지 않는다'],
      ['집에서', '떠나기 전 · 돌아온 뒤에 하는 이야기(「부산 갈 준비는 됐냐」 · 공방에서)는 그 사람이 사는 곳에서만 열리고, 그동안은 다른 지역에 나오지 않는다'],
      ['어디서든', '전해 들은 소식 · 지시처럼 자리를 가리지 않는 이야기는 집에서도, 출장 자리에서도 받고 보고할 수 있다'],
      ['출장 자리', '속초 동명활어센터 앞 · 부산 남항 공동어시장 앞 · 울산 방어진항 · 포항 구룡포 수협 옆 · 거제 지세포 터미널 앞 · 여수 구항 · 태안 안흥항 · 제주 서귀포항 · 인천 연안부두'],
      ['안내 화살표', '할 일 화살표는 그 사람이 지금 있는 곳을 가리킨다 — 다른 지역이면 「다른 지역 — 부산」, 같은 지역의 다른 구역이면 그 구역 이름'],
    ],
  },
  {
    id: 'talk_all', round: 290, hidden: false, title: '모든 이야기의 대화 · 호칭',
    lede: '의뢰를 받을 때와 끝낼 때의 대화가 모든 이야기에서 주고받는 대본이 됐다. 의뢰인이 사정을 한 번에 쏟지 않고, 주인공이 묻고 되묻는 사이에 할 일이 드러난다. 사람을 부를 때는 나이 · 성별과 상관없이 「이름 + 씨」다.',
    rows: [
      ['받는 자리', '의뢰인이 말을 꺼내면 주인공이 묻고 반응한다 — 고른 말에 따라 대화가 갈라지고, 받는 말 · 미루는 말 · (곁가지) 끝내 거절하는 말로 끝난다'],
      ['끝내는 자리', '한 일을 알리고 몇 마디 주고받은 뒤 보상을 고른다 — 품삯 · 가르침 · 사양 · 친한 사이의 청탁처럼 예전과 같은 갈래가 그대로 있다(사이가 가까워야 열리는 말은 그때만 보인다)'],
      ['미루기 · 거절', '한 번뿐이거나 때가 있는 곁가지는 미루거나 거절하는 말이 늘 있다 — 「다음에요」는 다시 오고, 끝까지 듣고 「못 하겠다」고 하면 그 편은 실패로 닫힌다'],
      ['한 번뿐인 의뢰', '한 번뿐인 의뢰를 거절하면 그 사람의 뒤 이야기도 오지 않는다 — 그 이야기는 거기서 닫힌 것으로 세어, 조행록 장은 그 지역 어획만으로 채운다'],
      ['레벨로 오는 의뢰', '레벨로 찾아오는 의뢰는 그 레벨부터 언제든 온다 — 늦게 와도 사라지지 않는다'],
      ['호칭', '주인공은 누구든 「이름 + 씨」로 부른다(「정옥선 씨」 · 「바람 씨」) — 할머니 · 아저씨 · 형님 · 언니 · 사장님 같은 나이 · 성별 · 직함 부름말을 쓰지 않는다. 사람들끼리의 사이(바람이 해녀를 「누님」이라 부르는 것)는 그대로다'],
      ['나를 부를 때', '마을 사람들이 주인공을 부를 때는 캐릭터 만들기에서 정한 이름 + 씨, 아니면 자네 · 너 · 당신 — 총각 · 아가씨 · 학생 · 젊은이처럼 성별 · 나이로 가르는 말은 쓰지 않는다'],
      ['일지 요약', '지나온 장면 · 고른 말마다 한두 문장이 일지(J) 편 상세에 1인칭으로 남는다'],
      ['영업시간 단서', '가게에서 사 와야 하는 의뢰는 대본으로 받아도 받는 순간 빨간 글로 영업시간을 일러 준다'],
    ],
  },
  {
    id: 'tide_shore_380', round: 380, hidden: false, title: '물때 물가선 — 물이 빠지면 갯벌이 드러난다',
    lede: '바닷가 물가가 실제 물때를 따라 오르내린다. 물이 빠지면 모래 · 갯벌 · 바위가 드러나 걸어 들어갈 수 있고, 물이 차오르면 다시 바다가 된다.',
    rows: [
      ['물높이', '국립해양조사원 조석 예보(만조 · 간조 시각과 높이)로 정한다 — 예보를 못 받으면 계산한 물때'],
      ['드러나는 넓이', '조차가 큰 바다일수록 넓다 — 서해는 물가에서 8칸까지, 남해 · 제주는 3칸, 동해는 1칸'],
      ['드러난 땅', '서해는 갯벌, 바위 해안은 갯바위 · 물웅덩이 — 장화를 신으면 그 앞 얕은 물까지 들어간다'],
      ['들물', '물이 차오르기 시작하면 「물이 들어온다」 말과 뭍 쪽 화살표 — 물에 잠긴 자리에 서 있으면 천천히 뭍으로 밀려난다'],
      ['바위 앞의 펄', '갯바위 앞은 물가에서 두 칸까지만 바위 — 그 바깥은 그 바다의 펄 몫만큼 갯벌이 덩어리째 깔린다(서해는 대부분 펄)'],
      ['갯벌 채집', '드러난 갯벌에서 바지락 · 낙지 · 갯지렁이를, 드러난 바위 웅덩이에서 갯것을 찾는다 — 물이 빠질수록 채집 자리가 바다 쪽으로 옮겨 간다'],
    ],
  },
  {
    id: 'forage_board_379', round: 379, hidden: false, title: '해루질 놀이판 — 밤 랜턴 빛 · 물결',
    lede: '갯것에 다가가 [F]를 누르면 열리는 손놀림 놀이판이 두 배로 커졌다. 바닥은 갯바위 · 얕은 물 · 갯벌 단면 · 바위 틈 · 물가 · 풀밭을 점 하나하나로 그렸고, 녀석과 손도 크게 보인다.',
    rows: [
      ['튀는 것들', '덮치면 모래(물속이면 거품)가 튀고, 떼면 돌 · 껍데기 부스러기, 파면 흙, 당기면 물방울, 문어가 버티면 먹물 — 잡으면 반짝이며 들어 올린다'],
      ['밤', '판이 어둡고 랜턴 밝기만큼 빛 원이 손을 따라간다 — 800lm이면 판 너비의 4분의 1쯤 · 랜턴이 없으면 달빛뿐'],
      ['물결', '그 지역 파고가 0.6m를 넘으면 물가 판에 물결이 밀려왔다 물러간다 — 파도가 높을수록 자주 · 깊이 (그림 · 소리만)'],
      ['안내', '처음 여는 판은 할 것 위에 화살표와 짧은 말 — 제목줄 「방법」으로 다시 본다'],
    ],
  },
  {
    id: 'fish_presence', round: 289, hidden: false, title: '바다 · 철 · 수온 · 풍랑 · 새 미끼',
    lede: '어떤 고기가 무는지는 미끼 · 수심 · 물때 · 밤낮에 더해 바다와 철, 물 온도가 정한다. 그 바다에 거의 없는 고기도 아주 드물게는 오고, 맡은 이야기가 찾는 고기는 그 자리에서도 아주 드물지는 않다.',
    rows: [
      ['사는 바다', '동해 · 남해 · 서해 · 제주마다 많은 고기가 다르다 — 어종 카드의 「사는 바다」(많다 · 있다 · 드물다)'],
      ['철', '제철에 가장 잘 물고, 앞뒤 한 달은 조금 덜, 그 밖은 3분의 1쯤'],
      ['수온', '관측소 실측이 있으면 그 값, 없으면 그 바다 이맘때의 평년 수온 — 좋아하는 온도에서 6℃ 벗어나면 아주 드물다'],
      ['입질 빈도', '철 · 바다 · 수온이 맞는 고기가 많을수록 입질이 잦다 — 제철 바다는 예전 그대로, 겨울 서해는 절반 아래'],
      ['에기', '가을 동해 밤은 살오징어, 여름 제주는 한치, 봄 서해는 갑오징어 · 문어, 동해 겨울은 대문어 — 바다마다 오는 두족류가 다르다'],
      ['살오징어', '새 어종 — 동해 가을 밤 방파제 불빛 아래 · 에기로 · 외투장 15cm 이하 방류 · 4~5월 금어기 · 상에 오르면 「오징어볶음」'],
      ['새 미끼', '직판장 — 미끼용 옥수수 1캔(40알 · 감성돔) · 돌돔 미끼 성게(10개) · 조개살 미끼 1팩(20개 · 쥐치 · 참복 · 감성돔) · 해루질로 캔 성게 · 홍합 · 굴 · 바지락 · 소라 · 거북손은 그대로 꿴다'],
      ['풍랑 통제', '파고 3m · 풍속 14m/s를 넘으면 방파제 · 갯바위 · 구멍치기를 던질 수 없다(해루질은 더 낮은 파도에서 막힌다)'],
      ['바닥', `미끼가 닿은 바닥은 바위 · 모래 · 진흙 — 바위가 아니면 출조 지역마다 진흙이 많고 적다(인천 · 태안은 펄, 속초는 모래, 제주 · 울릉은 거의 모래). 그 바닥을 가장 좋아하는 고기가 잘 물고, 둘째로 좋아하면 ×${core.TUNING.bottom.secondFit}, 그 바닥에 안 사는 고기는 ×${core.TUNING.bottom.otherSoftFit}`],
      ['통발', '통발도 같은 바다 · 철을 탄다 — 그 철에 안 보이는 생물은 안 들고, 동해에 드문 꽃게 · 낙지는 덜 들며, 통발 물고기도 바다 · 철 · 수온을 따른다'],
      ['돌문어', '해루질 · 통발로 잡은 돌문어도 낚은 돌문어와 같은 것 — 같은 손질 · 같은 도감 칸(갯것으로 잡은 것은 여전히 팔 수 없다)'],
    ],
  },
  {
    id: 'forage_law_size', round: 288, hidden: false, title: '해루질 규정 · 크기',
    lede: '갯것마다 재는 자리와 크기가 다르다. 잡은 크기대로 그림이 커지고 작아지며, 법정 크기 「이하」는 그 자리에서 놓아준다. 지역마다 고시가 따로 있으면 그 지역 규정이 앞선다.',
    rows: [
      ['재는 자리', '조개 · 전복은 각장, 소라는 각고, 꽃게는 두흉갑장, 성게는 껍데기 지름, 낙지 · 문어는 몸통 길이 — 법정 크기도 같은 자리로 잰다'],
      ['크기', '종마다 보통 크기가 있고 그 둘레로 흩어진다 — 바지락은 손가락 마디만 하고(보통 3.7cm), 전복은 손바닥만 하다(보통 9cm) · 무게는 크기에서 나온다'],
      ['그림 크기', '놀이 판과 가방 상세 창의 그림이 잡은 크기대로 달라진다 — 보통 크기가 기준, 작으면 0.8배까지 · 크면 1.35배까지'],
      ['법정 크기', '금지체장은 「이하」다 — 딱 그 크기도 미달이라 놓아준다(낚시로 잡은 물고기도 같다 · 금지체중도 「이하」)'],
      ['지역 규정', '제주 · 울릉 · 독도 · 경남 · 전남 · 인천 고시가 그 지역에서 국가 기준을 대신한다 — 제주 전복 10cm · 울릉 소라 7cm(6.1~7.31) · 경남 낙지 6.16~7.31 · 전남 · 인천 낙지 6.21~7.20 · 경남 · 전남 참문어 5.24~7.8'],
      ['성게 두 종', '둥근성게(동해에 많은 짙은 보랏빛 성게)와 보라성게(남해 · 제주 · 동해 남부 — 길고 검은 가시) — 둘 다 가시가 길고 날카롭다 · 국가 금지체장은 없고 강원 마을어장에서는 보호종이다'],
    ],
  },
  {
    id: 'progress_ask', round: 287, hidden: false, title: '진행 중 물음',
    lede: '맡은 일을 하는 중에 의뢰인에게 다시 말을 걸면, 그 사람은 지금 할 일 하나만 묻는다. 고르는 말은 내 답과 「나가기」 둘이다. 남은 일이 얼마인지는 일지(J)의 목표 막대가 보여 준다.',
    rows: [
      ['물음', '아직 안 끝난 일 중 첫째를 묻는다(「딸은 만나 봤나?」) — 그 일을 끝내면 다음 일을 묻는다'],
      ['내 답', '고르면 주인공 얼굴로 그 말을 한다(「…아직 만나 보지 않았습니다.」)'],
      ['조언', '답을 들은 의뢰인이 그 일을 이루는 단서 · 주의를 일러 준다 — 그 뒤엔 「나가기」만 남는다 · 가게 영업시간이 걸린 일이면 빨간 글이 뒤따른다'],
      ['바로 할 일', '그 사람 앞에서 바로 할 수 있는 단계(보고 · 장면 · 방식 고르기)가 있으면 그 행이 함께 뜨고, 그 단계만 남았으면 그 행이 곧 답이다'],
      ['도착 목표', '「○○에 간다」는 그 지역 안에서 받으면 받는 순간 채워진다'],
    ],
  },
  {
    id: 'cure_seedsave', round: 285, hidden: false, title: '갈무리 · 씨 받기 · 생기름 · 압맥',
    lede: '텃밭에 건조 걸대와 장독을 놓으면 무청을 시래기로 말리고, 옥수수수염을 차로 덖고, 깻잎 · 콩잎을 장아찌로 삭힌다. 다 익은 칸은 씨를 받아 다시 심을 수 있다. 방앗간은 생기름과 압맥도 맡고, 맡긴 일이 다 되면 알린다.',
    rows: [
      ['건조 걸대', '무청 엮어 걸기 6일(소금 데쳐 말리기 3일) → 말린 시래기 · 옥수수수염 50g → 2일 → 옥수수수염차 한 봉(10g) · 여섯 줄까지'],
      ['장독', '깻잎 다섯 묶음 + 진간장 4큰술 → 7일 → 깻잎 장아찌 10장 × 10 · 단풍콩잎 두 묶음 + 소금 3큰술 → 14일 → 콩잎 장아찌 10장 × 4 · 네 칸까지'],
      ['갈무리 창', '텃밭 창 위 설비 칩(또는 「설비」 → 「갈무리」) — 날은 실제 날짜 · 다 되면 채널 알림과 칩의 초록 점 · 한 시간 안에는 「도로 걷기」 · 그 뒤 걷으면 버린다'],
      ['나온 것', '말린 시래기 = 요리 재료 시래기 · 수염차 · 장아찌는 먹는다 · 식자재마트 · 식당이 산다'],
      ['씨 받기', '상추 아홉 갈래 · 깻잎 · 쑥갓 · 아욱 · 근대 · 차조기 · 딜 · 바질 · 동부 · 비름 · 고추 · 오이 · 토마토(21종) — 다 익은 칸에서 「씨 받기」 → 받은 씨앗 2~4봉(그 작기 수확 대신)'],
      ['씨앗으로 덜기', '콩 · 들깨 · 참깨 · 보리 낱알(g) → 한 칸 분(콩 6g · 깨 1g · 보리 16g) — 가방에서'],
      ['받은 씨앗', '심는 법은 같다 · 섬이 조금 덜 고르다(×0.92) · 산 씨가 대개 교잡종인 고추 · 오이 · 토마토는 수확 ×0.85'],
      ['딸기 런너', '한 해를 넘긴 딸기 · 6~8월 · 「런너 모종 떼기」(호미) → 모종 2~4포기'],
      ['생기름', '볶지 않고 짠다 — 350ml 한 병에 참깨 약 1kg · 들깨 약 1.1kg · 공임 1kg에 5,000원 · 90분 · 「병 따기」는 같은 1큰술'],
      ['압맥', '보리 1kg 단위로 누른다 — 압맥 한 봉 · 공임 1kg에 1,500원 · 30분'],
      ['다 됐을 때', '채널 한 줄 · 손목시계를 차면 「삐빅」 세 번 + 알림 창 · 방앗간 문 위 · 미니맵 · 전체 지도에 초록 느낌표(「찾을 것」)'],
      ['나물 볶음 이름', '주재료로 이름이 바뀐다 — 「토란대 볶음」 · 들깨가루를 넣으면 「토란대 들깨볶음」(효과 조금 크다) · 곰취나물 · 마늘종 · 고춧잎 등 13가지 × 2'],
    ],
  },
  {
    id: 'byproduct_mill', round: 284, hidden: false, title: '부산물 · 낱알 무게 · 방앗간',
    lede: '거두거나 털 때 쓸모 있는 부산물이 함께 나온다. 털어 낸 깨 · 콩 · 보리는 g으로 세고, 가게에는 봉지에 담아 판다. 깨는 방앗간에 맡겨 참기름 · 들기름(180ml · 350ml) · 들깨가루 · 깨소금으로 바꾼다.',
    rows: [
      ['먹는 부산물', '무 → 무청 한 묶음(무 하나에 하나 — 데치면 시래기) · 김장배추 → 겉잎(우거지) · 토란 → 토란대 · 들깨 순지르기 → 깻순 — 모두 요리 재료이고 식자재마트 · 식당이 산다'],
      ['밭 부산물', '깻대 · 콩대 · 보릿짚 · 옥수숫대 · 검불(키질할 때만) · 폐배지(버섯 마지막 수확) · 깻묵 — g으로 세고 가게는 안 산다'],
      ['밭에 넣기', '「퇴비 넣기」가 밭 부산물을 먼저 쓴다 — 한 칸 분 = 깻대 · 콩대 · 보릿짚 · 폐배지 1kg · 옥수숫대 1.5kg · 검불 300g · 깻묵 200g · 보릿짚 500g은 짚 덮기에 볏짚 대신'],
      ['낱알 무게', '한 칸에서 들깨 80~120g · 참깨 40~60g · 콩 180~250g · 보리 400~500g — 가방 칸에 「480g」으로 보인다'],
      ['봉지', '「봉지 담기」 = 낱알 + 곡물 봉투 1장 — 참깨 300g · 500g · 들깨 · 콩 500g · 1kg · 보리 1kg · 낱알은 가게가 사지 않고 봉지는 제값'],
      ['방앗간', '속초 설악기름방앗간 압착기 [F] — 기름은 350ml 한 병에 참깨 850g · 들깨 950g(180ml는 440g · 490g) · 공임 1kg에 4,000원 + 병값 400 · 600원 · 기름 60분 · 갈기 · 볶기 20분 · 다 되기 전에는 무르기'],
      ['기름병', '「병 따기」로 1큰술씩(350ml = 23큰술 · 180ml = 12큰술) — 따지 않은 병은 식자재마트 · 식당이 산다 · 방앗간은 병을 팔지 않는다'],
      ['나물 볶음', '팬 · 나물 한두 묶음(시래기 · 우거지 · 고구마줄기 · 토란대 · 깻순) + 기름 · 다진마늘 · 간장 · 들깨가루 · 깨소금 — 생선조림 바닥에 시래기 · 우거지 · 고구마줄기를 깔 수도 있다'],
    ],
  },
  {
    id: 'journal_rail', round: 283, hidden: false, title: '일지 초상 · 목표 진행 레일',
    lede: '일지(J)의 의뢰인 칸과 상세 초상은 대화창 · 혼잣말과 같은 그림 얼굴이다. 이야기 탭의 목표 옆에는 지나온 칸을 잇는 진행 레일이 선다.',
    rows: [
      ['초상', '의뢰인이 있는 할 일은 그 사람의 그림 얼굴 · 스스로 정한 할 일(「막차」 등)은 주인공 얼굴(만든 생김새 그대로)'],
      ['진행 레일', '지나온 목표 = 청록 선과 점 · 지금 할 일 = 금빛 고리(천천히 빛남) + 은은한 금빛 줄 바탕'],
      ['앞일', '지금 할 일 아래로는 레일이 흐려지며 끝난다 — 아직 열리지 않은 목표는 보이지 않는다'],
    ],
  },
  {
    id: 'gear_instances', round: 282, hidden: false, title: '장비 · 루어는 한 개씩',
    lede: '낚싯대 · 릴 · 옷 같은 장비와 단단한 루어는 같은 것이라도 한 개에 한 칸이다. 고장 · 쓴 횟수 · 착용이 저마다 다르다. 미끼 · 봉돌 · 바늘 · 찌 · 줄 · 웜은 한 칸에 수량으로 쌓인다.',
    rows: [
      ['한 개씩', '낚싯대 · 릴 · 뜰채 · 칼 · 물뿌리개 · 모자 · 옷 · 신발 · 장갑 · 안경 · 시계 · 가방 · 미노우 · 스푼 · 스피너 · 에기 · 메탈지그 · 타이라바'],
      ['묶음', '미끼 · 봉돌 · 바늘 · 찌 · 원줄 · 목줄 · 웜(소프트 루어) · 지그헤드 · 먹을 것 · 재료'],
      ['고장', '같은 대 둘 중 하나가 부러져도 다른 하나는 멀쩡하다 — 고장 난 중고 대를 사도 새 대와 섞이지 않는다'],
      ['착용', '모자를 쓴 채 같은 모자를 하나 더 사면 가방 칸에 따로 보인다'],
      ['칸', '같은 대 3개를 사려면 빈 칸 3개 — 모자라면 하나도 사지 않고 값도 그대로다'],
      ['채비 창', '같은 루어는 「클래식 스푼 14g (x2)」 · 「… — 부분 파손 (x1)」처럼 상태별로 한 줄 — 고르면 덜 쓴 것부터 끼운다'],
      ['예전 세이브', '불러오면 「같은 장비 n개」 칸이 n칸으로 나뉜다 — 첫 칸이 쓰던 상태(착용 · 고장 · 쓴 횟수)를 잇고 나머지는 새것 · 자리가 없으면 잠긴 칸'],
      ['거래', '받은 장비 · 루어는 내 가방 번호로 새로 붙는다 — 한 줄에 한 개'],
    ],
  },
  {
    id: 'line_wear', round: 273, hidden: false, title: '원줄 · 목줄 내구도',
    lede: '줄은 터질 때만 잃는 것이 아니라 쓸수록 약해진다. 지금 묶여 있는 한 가닥의 마모가 0에서 1까지 쌓이고, 매듭 위 몇 미터를 잘라 내고 다시 묶으면 새 줄이 된다.',
    rows: [
      ['무엇이 닳나', '스풀이 아니라 지금 채비 칸에 묶인 원줄 · 목줄 한 가닥 — 스풀을 바꾸거나 터져서 잘리면 0(새로 묶은 줄)'],
      ['세기', `호수 환산 세기 × (1 − 마모 × ${core.TUNING.lineWear.strengthLossAtWorn}) — 다 쓸린 줄은 절반 · 나일론은 물을 먹어 −${pct(core.TUNING.lineWear.nylonWetLoss)}`],
      ['파이팅 피로', `그 줄의 장력비가 ${core.TUNING.lineWear.fatigueThreshold}를 넘는 동안 (초과분)² × ${core.TUNING.lineWear.fatigueK}/초 × 재질 — 한계 근처(0.9)에서 1분 버티면 나일론 목줄 약 ${(0.16 * core.TUNING.lineWear.fatigueK * 1.1 * 60).toFixed(2)}`],
      ['랜딩 충격', `무게 ÷ 그 줄의 세기 × ${core.TUNING.lineWear.shockK} × 재질 — 목줄 ×${core.TUNING.lineWear.landingLeaderMult}(고기 몸에 쓸린다) · 원줄 ×${core.TUNING.lineWear.landingMainMult}`],
      ['밑걸림 끌어냄', `채비를 건지면 목줄 ${core.TUNING.lineWear.snagPullLeader} · 원줄 ${core.TUNING.lineWear.snagPullMain} × 재질 쓸림 — 잘려 나간 줄은 새 줄`],
      ['캐스팅', `던질 때마다 ${core.TUNING.lineWear.castK} × 재질(합사 ${core.LINE_MATERIAL_TRAITS.pe_braid.cast} · 나일론 · 카본 ${core.LINE_MATERIAL_TRAITS.nylon.cast}) · 목줄은 1/3 — 합사 원줄 100번 = ${(core.TUNING.lineWear.castK * core.LINE_MATERIAL_TRAITS.pe_braid.cast * 100).toFixed(2)}`],
      ['바닥 끌림', `여 위를 1m 끌릴 때 ${core.TUNING.lineWear.dragPerM} × 바닥 근접도(밑걸림과 같은 값) × 재질 쓸림 — 목줄 · 원줄은 ${core.TUNING.lineWear.dragMainFrac}`],
      ['세기 = 호수', `나일론 · 카본 1호 ≈ ${core.MONO_LINE_KG_PER_HO}kg(${core.lineLbFromHo(1, false)}lb) · 합사 1호 ≈ ${core.PE_LINE_KG_PER_HO}kg(${core.lineLbFromHo(1, true)}lb) — 상세 창 · 판정 · 상점 설명이 한 표(281)`],
      ['재질', ['nylon', 'fluorocarbon', 'pe_braid'].map((k) => `${core.LINE_MATERIAL_TRAITS[k].labelKo} — ${core.LINE_MATERIAL_TRAITS[k].traitKo}`).join(' / ')],
      ['단계', `새 줄(< ${core.TUNING.lineWear.stageLight}) · 쓸림 조금 · 쓸림 심함(≥ ${core.TUNING.lineWear.stageHeavy} — 채비 창 칸 배지 「심함」 · 1인칭 알림) · 끊어지기 직전(≥ ${core.TUNING.lineWear.stageCritical} — 배지 「위험」 · 던질 때마다 알림)`],
      ['다시 매기', `채비 창에서 원줄 · 목줄 칸 → 「줄 끝을 잘라 다시 매기」 — 목줄 ${core.TUNING.lineWear.retieLeaderM}m · 원줄 ${core.TUNING.lineWear.retieMainM}m를 스풀에서 잘라 내고 마모 0 · 채비 고정 중에도 된다`],
    ],
  },
  {
    id: 'rod_holder', round: 207, hidden: false, title: '원투 거치대',
    lede: '원투 봉돌이 바닥에 닿으면 낚싯대를 거치대에 걸어 두고 자리를 떠날 수 있다. 입질은 탑다운에서 초릿대 끝과 「!」로 본다.',
    rows: [
      ['사는 곳', '낚시점 「원투 거치대 (삼발이)」'],
      ['거치', '1인칭에서 봉돌이 바닥에 안착하면 [거치하기] — 서 있던 자리 앞에 거치대가 서고, 낚싯대 · 릴 · 끝채비가 가방에서 거치대로 옮겨진다'],
      ['몇 대', `가진 거치대 수만큼, 최대 ${core.TUNING.rodHolder.maxHolders}대 — 대마다 낚싯대와 릴이 한 벌씩 필요하다 · 2대부터 번호 표와 채널 [거치대 N]`],
      ['입질', `거치 순간 입질 확률 × ${core.TUNING.rodHolder.parkedBiteMult} · 초릿대가 까딱이고 「!」 · 지역 채널 한 줄 · ${core.TUNING.rodHolder.biteWindowSec}초 안에 [F]로 잡으면 1인칭에서 입질이 이어진다`],
      ['놓치면', `초릿대가 잠잠해진다 — ${Math.round(core.TUNING.rodHolder.missBaitLossChance * 100)}% 확률로 미끼를 따먹힌다`],
      ['밑걸림', '멈춘 봉돌은 걸리지 않는다 — 물살 · 파도가 봉돌을 굴려 여 위를 끌 때만 걸리고, 그러면 초릿대가 휜 채 멈춘다'],
      ['여럿이', '남이 걸어 둔 낚싯대는 보이기만 하고 잡을 수 없다'],
      ['파이팅 중', '한 대를 잡고 1인칭에 있는 동안에도 나머지 거치대는 계속 굴러간다 — 평면 판 위 칩(노랑 입질 · 빨강 걸림 · 주황 밑걸림 · 보라 엉킴)'],
      ['스스로 걸림', `놓친 입질은 원투대 ${Math.round(core.TUNING.rodHolder.selfHookSurf * 100)}% · 그 밖 ${Math.round(core.TUNING.rodHolder.selfHookOther * 100)}%(봉돌 60g 기준)로 고기가 스스로 걸린다 — 잡으면 바로 파이팅 · 평균 ${Math.round(1 / core.TUNING.rodHolder.hookedEscapePerSec)}초 뒤 빠진다`],
      ['엉킴', `파이팅 중 고기가 옆으로 ${core.TUNING.rodHolder.fightTangleLateralM}m 넘게 째면 초당 ${Math.round(core.TUNING.rodHolder.fightTanglePerSec * 100)}%로 옆 거치대 줄과 엉킨다 — 잡으면 목줄을 잘라 내고 감아 들인다`],
    ],
  },
  {
    id: 'rod_spec', round: 209, hidden: false, title: '낚싯대 · 릴 제원',
    lede: '낚싯대는 용도마다 길이 · 호수 · 받는 채비 무게 · 견디는 하중이 다르다. 채비 무게가 맞아야 멀리 나가고, 한참 무거우면 초릿대가 부러진다.',
    rows: [
      ['사는 곳', `수산물 직판장 — 낚싯대 ${core.ROD_SHOP.length}자루 · 릴 ${core.REEL_SHOP.length}개`],
      ['용도별 비거리', Object.entries(core.ROD_USE_CAST).map(([u, v]) => `${core.ROD_USE_LABEL[u].ko} ×${v.base}`).join(' · ')],
      ['길이', `그 용도의 표준 길이보다 1m 길 때마다 ×${(1 + core.TUNING.rodSpec.lengthCastK).toFixed(2)} (0.9~1.1)`],
      ['채비 무게', `적합 범위면 ×1 · 가벼우면 최소 ×${core.TUNING.rodSpec.underLoadFloor} · 무거우면 최소 ×${core.TUNING.rodSpec.overLoadFloor}`],
      ['초릿대 파손', `적합 상한 ×${core.TUNING.rodSpec.dangerRatio}를 넘는 채비를 파워 ${Math.round(core.TUNING.rodSpec.tipSnapPowerMin * 100)}% 이상으로 던지면 최대 ${Math.round(core.TUNING.rodSpec.tipSnapMax * 100)}% — 수리 가능`],
      ['릴', '베이트대 = 베이트릴 · 그 밖 = 스피닝릴(안 맞으면 던질 수 없다) · 원투 전용릴 롱캐스트 스풀 ×1.08'],
      ['하중', '대가 견디는 하중(kg)보다 1.5배 넘게 강한 줄이면 큰 고기를 걸었을 때 대가 먼저 부러질 수 있다 — 단 릴 드랙이 그보다 약하면 드랙이 먼저 미끄러져 대를 지킨다'],
      ['릴 드랙', `파이팅 드랙 = 줄 강도 × 85%(감는 중 97%)와 릴 최대 드랙 중 약한 쪽 — 릴이 약하면 줄은 안 터지지만 넘친 1kg마다 초당 ${core.TUNING.reelFight.slipMpsPerKg}m(최대 ${core.TUNING.reelFight.slipMaxMps}m) 줄이 나가고 감기는 최대 ${Math.round(core.TUNING.reelFight.slipReelCut * 100)}% 헛돈다`],
      ['기어비', `한 바퀴 감기 = 기어비 × 스풀 둘레(기준 ${core.TUNING.reelFight.refCmPerTurn}cm) — 많이 감길수록 빨리 끌어오지만 무거운 고기에는 감기 부하로 이득이 준다 · 큰 릴 · 베이트릴(×${core.TUNING.reelFight.baitWindMult})은 덜 힘들다`],
      ['구멍치기', `${core.TUNING.rodSpec.holeMaxLenM}m 넘는 대는 틈에서 들어 올리다 빠짐 ×${core.TUNING.rodSpec.holeLongSlipMult}`],
    ],
  },
  {
    id: 'snag_quest', round: 206, hidden: true, title: '처음 하는 의뢰는 덜 걸린다',
    lede: '낚아 오라는 의뢰를 처음 진행하는 동안에는 바닥에 덜 걸린다. 한 번 끝낸 의뢰를 다시 할 때는 원래대로다.',
    rows: [
      ['조건', '진행 중인 의뢰에 낚싯대로 잡기 · 놓아주기 목표가 남아 있고, 그 의뢰를 끝낸 적이 없을 때'],
      ['효과', `밑걸림 위험 ×${core.TUNING.snag.questFirstMult} — 보통 자리 평균 약 9초 → 약 30초`],
    ],
  },
];

// ─────────────────────────────────────────────
// 스킬 (197차 — 위키 「스킬」 탭). 아이콘 = SkillIconArt 16x16 → gen_wiki_images.py가 `sk:<id>`로 굽는다
// ─────────────────────────────────────────────
const PROF_ACTION_KO = {
  cast: '캐스팅', landing: '랜딩', fight: '파이트', lureAction: '루어 액션', jig: '지깅', egi: '에깅', surf: '원투',
  chum: '밑밥 투척', forage: '채집', trap: '통발', butcher: '손질', sashimi: '회 뜨기', cook: '요리', craft: '제작',
  ride: '자전거·운전', firstaid: '응급 처치', haggle: '흥정',
};
const skillName = (id) => core.getSkillById(id)?.nameKo ?? id;
const licenseName = (t) => core.getLicenseByType?.(t)?.nameKo ?? core.getLicenseByType?.(t)?.name ?? t;
const questTitle = (id) => core.getStoryQuest?.(id)?.titleKo ?? id;
const unlockKo = (u) => u.kind === 'level' ? `레벨 ${u.value} 이상`
  : u.kind === 'license' ? `자격 「${licenseName(u.value)}」 보유`
  : u.kind === 'categoryRanks' ? `${core.SKILL_CATEGORIES.find((c) => c.id === u.category)?.nameKo ?? u.category} 분야 누적 ${u.value}랭크`
  : u.kind === 'quest' ? `이야기 「${questTitle(u.value)}」 완료` : '';
const skillList = core.SKILL_DATABASE.map((d) => ({
  id: d.id, cat: d.category, name: d.nameKo, desc: d.descKo, tier: d.tier, maxRank: d.maxRank, cost: d.costPerRank,
  totalCost: d.maxRank * d.costPerRank,
  requires: d.requires.map((r) => `${skillName(r.id)} ${r.rank}랭크`),
  unlock: (d.unlock ?? []).map(unlockKo).filter(Boolean),
  wired: d.wired, hidden: !!d.hidden,
  // 222차 — 아직 없는 시스템에 걸린 스킬(배울 수 없음)
  pending: d.pendingSystem?.ko ?? '',
  prof: d.proficiency ? `${d.proficiency.actions.map((a) => PROF_ACTION_KO[a] ?? a).join(' · ')} 1회당 ${d.proficiency.xpPerAction} XP` : '',
  img: imgOf(`sk:${d.id}`),
}));
const skills = {
  groups: core.SKILL_CATEGORIES.map((c) => ({
    id: c.id, label: c.nameKo, desc: c.descKo, locked: !!c.locked, lockedNote: c.lockedNoteKo ?? '',
    count: skillList.filter((x) => x.cat === c.id).length,
  })),
  list: skillList,
  totalPt: core.SKILL_TREE_TOTAL_PT,
  prof: { levels: [...core.PROF_LEVEL_XP], scale: [...core.PROF_EFFECT_SCALE] },
};

// ─────────────────────────────────────────────
// 204차 — 공략: 타이틀(숨은 업적) 조건 · 물때 흐름 8단계
// ─────────────────────────────────────────────
const RARITY_ORDER = { common: 0, rare: 1, legend: 2 };
const guide = {
  titles: [...core.TITLE_DATABASE]
    .sort((a, b) => RARITY_ORDER[a.rarity] - RARITY_ORDER[b.rarity])
    .map((t) => ({
      id: t.id, name: t.nameKo, nameEn: t.nameEn, rarity: t.rarity, rarityKo: core.TITLE_RARITY_LABEL_KO[t.rarity],
      cond: core.titleConditionLabelKo(t), minLevel: t.minLevel ?? 0, paths: t.paths.length,
      effect: core.titleEffectLabelKo(t), story: t.storyKo,
    })),
  tide: ['flood_early', 'flood_mid', 'flood_late', 'slack_high', 'ebb_early', 'ebb_mid', 'ebb_late', 'slack_low'].map((ph) => {
    const p = core.TIDE_FLOW_PROFILE[ph];
    const when = {
      flood_early: '간조 30분 뒤 ~ 간조 2시간 뒤', flood_mid: '간조 2시간 뒤 ~ 4시간 뒤', flood_late: '간조 4시간 뒤 ~ 만조 30분 전',
      slack_high: '만조 앞뒤 30분', ebb_early: '만조 30분 뒤 ~ 만조 2시간 뒤', ebb_mid: '만조 2시간 뒤 ~ 4시간 뒤',
      ebb_late: '만조 4시간 뒤 ~ 간조 30분 전', slack_low: '간조 앞뒤 30분',
    }[ph];
    return {
      id: ph, name: core.TIDE_FLOW_LABEL_KO[ph], nameEn: core.TIDE_FLOW_LABEL_EN[ph], when, stars: p.stars,
      bite: p.biteMult, size: p.sizeBias, current: p.currentMult, note: core.TIDE_FLOW_NOTE_KO[ph], tip: core.TIDE_FLOW_TIP_KO[ph],
    };
  }),
  // 205차 — 어종 × 물때(게임 안에서는 잘 무는 물때에 잡아 봐야 알게 되는 숨은 표)
  species: core.TIDE_PHASE_PREF_GROUPS.map((g) => {
    const T = core.TUNING.tidePhase;
    return {
      id: g.id, name: g.nameKo, nameEn: g.nameEn, note: g.noteKo,
      evidence: { research: '조사 근거', community: '낚시 매체 · 커뮤니티', folk: '통설' }[g.evidence],
      members: g.members.map((id) => core.FISH_DATABASE.find((f) => f.id === id)?.nameKo ?? id),
      phases: core.TIDE_PREF_PHASE_ORDER.map((ph) => ({
        name: core.TIDE_FLOW_LABEL_KO[ph],
        south: +core.speciesTidePhaseMult(g.members[0], ph, 1, 1).toFixed(2),
        neap: +core.speciesTidePhaseMult(g.members[0], ph, 0, 1).toFixed(2),
        east: +core.speciesTidePhaseMult(g.members[0], ph, 1, T.eastSeaK).toFixed(2),
        size: g.size?.[ph] ?? 0,
      })),
    };
  }),
  // 205차 — 채비(장르) × 물때 규칙
  genre: (() => {
    const T = core.TUNING.tidePhase;
    return [
      { id: 'float', name: '찌낚시 · 밑밥', lede: '물이 약할 때(물돌이 · 끝들물 · 끝날물) 던진 밑밥은 발밑에 쌓이고, 흐름이 붙는 초물 · 중물에 띠로 풀린다.',
        rows: [['쌓이는 양', `1회 투척 +${T.chumBankPerThrow} (최대 ${T.chumBankMax})`], ['풀릴 때 동조 가산', `저장량 × ${T.chumBankSyncBonus} (동해는 ×${(0.4 + 0.6 * T.eastSeaK).toFixed(2)})`],
          ['소진', `초당 ${T.chumBankDecayPerSec}`], ['밑밥 띠', `수평 동조 폭 × (1 + 물살 × ${T.chumBandPerFlow})`]] },
      { id: 'surf', name: '원투 · 봉돌', lede: '물살이 센 중물에 봉돌이 가벼우면 바닥에서 구르며 하류로 끌린다. 무거운 봉돌이면 버틴다.',
        rows: [['구르는 조건', `물살 > ${T.surfRollFlow} 이고 봉돌 < ${T.surfSinkerMinG}g (25호 ≈ 94g)`], ['구를 때', `입질 ×${T.surfRollBite} · 밑걸림 ×${T.surfRollSnag} · 하류로 ${T.surfRollDriftMps}m/s`],
          ['초들물 · 초날물', `입질 ×${T.surfEarlyBite} (냄새 확산)`], ['동해', '물살이 약해(최대 ≈ 0.4) 봉돌이 거의 구르지 않는다']] },
      { id: 'lure', name: '루어 종류', lede: '단계 몫은 동해에서 1 쪽으로 눌린다. 물살 몫은 이미 지역 물살에 들어 있다.',
        rows: [['지그 · 미노우 · 스푼 · 스피너', '중물 ×1.10 · 물돌이 ×0.85'], ['에기', `물돌이 ×1.10 · 물살 > ${T.lureFlowHigh} 이면 ×0.85`],
          ['타이라바', '중물 ×1.15 · 물돌이 ×0.70'], ['웜 · 소프트 저크베이트', `초물 ×1.10 · 물살 > ${T.lureFlowHigh} 이면 ×0.85`]] },
      { id: 'hole', name: '구멍치기', lede: '단계보다 물높이. 만조 무렵 블록 위 물이 깊을 때 잘 물고, 간조엔 블록이 드러난다.',
        rows: [['간조 → 만조', `입질 ×${T.holeLow} → ×${T.holeHigh}`], ['동해', `×${(1 + (T.holeLow - 1) * T.eastSeaK).toFixed(2)} → ×${(1 + (T.holeHigh - 1) * T.eastSeaK).toFixed(2)}`]] },
      { id: 'forage', name: '해루질', lede: '간조 2시간 전 ~ 간조 물돌이 ~ 간조 1시간 뒤가 시간창. 그 뒤로는 물이 다시 차오른다(혼잣말 경고 — 동해 제외).',
        rows: [['시간창 안', `스팟 수 · 채집 성공 × (1 + ${T.forageWindowBonus} × 사리 × 지역)`], ['사리 계수', '조금 0.5 ~ 사리 1.0'], ['동해', `× (1 + ${(T.forageWindowBonus * T.eastSeaK).toFixed(2)}) 까지`]] },
      { id: 'trap', name: '통발', lede: '담가 둔 동안 물살이 고르게 흘렀을수록 미끼 냄새가 멀리 퍼져 많이 든다.',
        rows: [['어획 배율', `${(1 - T.trapFlowSpan / 2).toFixed(2)} ~ ${(1 + T.trapFlowSpan / 2).toFixed(2)} (평균 물살 기준)`], ['동해', `${(1 - T.trapFlowSpan / 2 * T.eastSeaK).toFixed(2)} ~ ${(1 + T.trapFlowSpan / 2 * T.eastSeaK).toFixed(2)}`]] },
      { id: 'east', name: '동해 감쇠', lede: '동해(속초·포항·울릉)는 조차가 30cm 남짓이라 물때 효과를 크게 깎는다 — 대신 새벽 · 해질녘 같은 시간대가 더 중요하다.',
        rows: [['어종 선호 · 대물 · 수위 · 해루질', `효과 × ${T.eastSeaK}`], ['물살 세기', `× ${T.eastSeaFlowK}`], ['사리 · 조금', '조금이면 어종 선호가 절반으로 눌린다']] },
    ];
  })(),
};

// ─────────────────────────────────────────────
// 240차 — 농사(텃밭): 작물 68종 · 심는 방법 · 거두기 · 손이 가는 일 · 병해 · 값 · 쓰임 · 농자재
//   사용자 지시 「wiki에 농사 반영 시, 아이템 클릭 시 해당되는 모든 상세정보 같이 나오도록」 — 다른 게임 위키(Stardew · Terraria · Mistria)의
//   항목 구조(한눈에 정보 → 얻는 법 → 쓰이는 곳 → 교차 링크)를 따른다. 숫자는 전부 core에서 읽는다.
// ─────────────────────────────────────────────
const CROP_CAT_KO = {
  leaf: '잎채소', fruit: '열매채소', root: '뿌리채소', tuber: '덩이', bulb: '마늘 · 파', grain: '곡식', legume: '콩',
  wild: '텃밭 산나물', herb: '향채', mushroom: '버섯', sprout: '시루 · 새싹',   // 314차 — 「산나물」은 농작물 탭 윗단(산자락 채집)이 쓴다
};
const CROP_RARITY_KO = { common: '흔하다', uncommon: '드물다', rare: '귀하다', very_rare: '아주 귀하다' };
const WATER_KO = { low: '적게', mid: '보통', high: '많이' };
const START_KIND_KO = { seed: '씨앗', seedling: '모종', set: '종구 · 종서 · 배지' };
const itemById = new Map(itemCatalog.map((it) => [it.id, it]));
const itemNameOf = (id) => itemById.get(id)?.name ?? id;
const itemImgOf = (id) => imgOf(itemById.get(id)?.imgKey) ?? imgOf(itemById.get(id)?.iconTexture) ?? imgOf(`px:${id}`);
const monthsKoList = (ms) => (ms?.length ? (core.monthRangeKo?.(ms) ?? ms.join('·') + '월') : '—');
const licenseKo = (t) => core.getLicenseByType?.(t)?.nameKo ?? core.getLicenseByType?.(t)?.name ?? t;
const supplyNameOf = (id) => core.getFarmSupply?.(id)?.nameKo ?? itemNameOf(id);

/**
 * 관리 작업 한 줄들 — 때(심은 날 · 달력 · 자람 · 거둔 뒤 · 철 · 병들면) · 반복 · 준비물(자재 · 도구) · 손놀림 · 효과 · 놓치면
 * 245차 — 때는 core `taskWhenKo`(작물마다 철이 다르다) · 놓친 품질은 깎이는 값(옛 표는 「+」로 잘못 찍었다)
 */
const careTaskRow = (t, plan) => {
  const when = core.taskWhenKo(plan, t);
  const rep = t.only === 'riskSeason' ? `철 동안 ${t.repeat?.everyDays ?? 10}일마다`
    : t.only === 'diseased' ? `든 동안 ${t.repeat?.everyDays ?? 3}일마다`
      : t.months ? '해마다 그 철에 한 번'
        : t.afterPick ? '거둘 때마다 한 번'
          : t.repeat ? `${t.repeat.everyDays}일마다 ${t.repeat.times}번 더 (모두 ${1 + t.repeat.times}회)` : '한 번';
  const needs = (t.needs ?? []).map((n) => `${supplyNameOf(n.itemId)} ×${n.qty}`).join(' · ');
  const tools = (t.tools ?? []).map((id) => supplyNameOf(id)).join(' · ');
  const eff = [];
  if (t.effect?.yieldMult) eff.push(`수확 ×${t.effect.yieldMult}`);
  if (t.effect?.quality) eff.push(`품질 +${Math.round(t.effect.quality * 100)}%p`);
  if (t.effect?.water) eff.push(t.id === 'mist' ? '배지가 촉촉해진다' : '흙이 흠뻑 젖는다');
  for (const pr of t.effect?.protect ?? []) eff.push(`${core.DISEASE_KO[pr.disease]} ${pr.days}일 동안 ×${pr.mult}`);
  if (t.effect?.diseaseMult) eff.push(Object.entries(t.effect.diseaseMult).map(([d, m]) => `${core.DISEASE_KO[d]} ×${m}`).join(' · '));
  if (t.only === 'diseased') eff.push(`${(t.onlyFor ?? plan.diseases).map((d) => core.DISEASE_KO[d]).join(' · ')}의 심한 정도가 준다`);
  const miss = [];
  if (t.missed?.yieldMult) miss.push(`수확 ×${t.missed.yieldMult}`);
  if (t.missed?.quality) miss.push(`품질 −${Math.round(t.missed.quality * 100)}%p`);
  if (t.missed?.lodging) miss.push('비바람에 쓰러진다');
  if (t.missed?.diseaseMult) miss.push(Object.entries(t.missed.diseaseMult).map(([d, m]) => `${core.DISEASE_KO[d]} ×${m}`).join(' · '));
  return {
    id: t.id, name: core.CARE_TASK_KO[t.id] ?? t.id, when, rep, needs, needIds: (t.needs ?? []).map((n) => n.itemId),
    tools, toolIds: [...(t.tools ?? [])],
    work: `${core.CARE_WORK_KO[t.work] ?? t.work} · 약 ${t.seconds}초 · 품 ${t.fatigue}`,
    effect: eff.join(' · '), missed: miss.join(' · '), how: t.howKo,
  };
};
const DISEASE_KIND_KO = { disease: '병', pest: '벌레', bird: '새' };
/** 245차 — 드는 병 · 벌레 · 새 한 줄(철 · 증상 · 막는 법 · 다 번지면 잃는 몫) */
const diseaseRow = (d) => {
  const def = core.DISEASE_DEFS[d];
  return {
    id: d, name: core.DISEASE_KO[d], kind: def.kind, kindLabel: DISEASE_KIND_KO[def.kind] ?? def.kind,
    season: monthsKoList([...def.season]), symptom: core.DISEASE_SYMPTOM_KO[d], control: core.DISEASE_CONTROL_KO[d],
    loss: [def.yieldLoss > 0 ? `다 번지면 수확 −${Math.round(def.yieldLoss * 100)}%` : '', def.standLoss ? '포기가 죽어 나간다' : '',
      def.indoor ? '집 안에서도 든다' : '', def.ripeOnly ? '익을 무렵에만 온다' : ''].filter(Boolean).join(' · '),
  };
};

const questsUsing = (names) => {
  const keys = names.filter((n) => n && n.length >= 2);
  const hit = [];
  for (const q of quests.quests ?? []) {
    const inObj = (q.obj ?? []).some((o) => keys.some((k) => (o.label ?? '').includes(k)));
    const inRw = ((q.rw && q.rw.items) ?? []).some((it) => keys.some((k) => (it.name ?? '').includes(k)));
    if (inObj || inRw) hit.push({ id: q.id, title: q.title, how: inRw && !inObj ? '받는다' : '쓴다' });
  }
  return hit;
};
const recipesUsing = (ingId) => (ingId ? core.FIRE_RECIPES.filter((r) => [...r.required, ...r.optional]
  .some((q) => (Array.isArray(q.ing) ? q.ing : [q.ing]).includes(ingId))).map((r) => ({ id: r.id, name: r.nameKo })) : []);
const baseName = (s) => (s ?? '').replace(/\s*\(.*?\)\s*/g, '').replace(/\s*·\s*(특|상|보통)$/, '').trim();
/** 241차 — 날로 먹기(수확물 기본 id) — 먹는다 · 나눠서 · 못 먹는다 */
const rawEatOf = (itemId) => {
  const st = core.rawEatStatus?.(itemId); if (!st) return null;
  if (st.kind === 'no') return { kind: 'no', why: st.why.whyKo };
  if (st.kind === 'pack') return { kind: 'pack', units: st.units, edible: st.edible };   // 243차 — 포장한 팩은 뜯어야
  // 243차 — 작은 낱개(딸기 · 방울토마토 · 블루베리)는 한 번에 먹는 양(bite) 기준
  const nut = core.biteNutrition ? core.biteNutrition(st.def) : { g: st.def.g, kcal: st.def.kcal, ml: st.def.ml, mlNet: st.def.mlNet };
  const n = core.restoreFromNutrition(nut);
  return { kind: st.kind, hunger: n.hungerRestore, hydration: n.hydrationRestore, g: +nut.g.toFixed(1), kcal: +nut.kcal.toFixed(1), ml: +(nut.mlNet ?? nut.ml).toFixed(1), note: st.def.noteKo,
    bite: st.def.bite ? { units: st.def.bite.units, label: st.def.bite.labelKo } : null,
    pieces: st.def.pieces ? { count: st.def.pieces.count, label: st.def.pieces.labelKo, id: core.pieceItemId(itemId) } : null };
};
/** 243차 — 낱개 n개를 사람 말로(클라이언트 `looseCountKo`와 같은 규칙) */
const looseCountKo = (nameKo, n) => {
  const m = /\((\d+)\s*(개|알|송이)/.exec(nameKo);
  const counter = m ? m[2] : /한 줌/.test(nameKo) ? '줌' : '개';
  return `${nameKo.replace(/\s*\(.*\)\s*$/, '').replace(/\s*한 (줌|팩|단|묶음)$/, '').trim()} ${n}${counter}`;
};
const CHUM_GRAIN = new Set(['crop_barley', 'crop_corn']);

/**
 * 245차 — 손 가는 정도 어림. 한 작기(여러해살이는 2년 남짓)를 「날마다 물 · 사흘에 한 번 비」로 두 번 돌려
 * 할 일을 다 했을 때와 손을 놓았을 때 거두는 양을 견준다(게임과 같은 core 규칙 · 결정적 해시라 돌릴 때마다 같다).
 */
const DAY_MS = 86400000;
const careEffort = (crop, plan) => {
  const start = crop.starts.find((s) => !s.nursery) ?? crop.starts[0];
  const run = (managed) => {
    const site = crop.site === 'indoor' || start.nursery ? 'indoor' : 'plot';
    const plot = core.newFarmPlot(site, 0);
    if (site === 'indoor') plot.facilities = ['sproutJar'];
    const cell = plot.cells[0];
    cell.tilled = true;
    let t = Date.UTC(2026, start.months[0] - 1, 10) - 9 * 3600000;
    core.plantCell(cell, crop, start, t, () => 0.5, { hasSkill: () => true, hasTray: true });
    let n = 0, secs = 0, total = 0;
    for (let d = 0; d < 700 && cell.cropId; d++) {
      t += DAY_MS;
      core.waterCell(cell);
      core.advanceCell(plot, 0, t, { rainAt: () => d % 3 === 0 });
      if (!cell.cropId) break;
      if (managed) for (const st of core.careDue(cell, crop, t)) if (core.doCare(cell, crop, st.def.id, t, 1).ok) { n++; secs += st.def.seconds; }
      if (core.cellReady(cell)) {
        const raw = (cell.careYield ?? 1) * core.diseaseYieldMult(cell) * cell.stand * (crop.harvest.qtyPerCell[0] + crop.harvest.qtyPerCell[1]) / 2;
        const h = core.harvestCell(cell, () => 0.5);
        if (h) { total += raw; if (h.seedling) break; }
        if (!h?.more) break;
      }
    }
    return { n, secs, total };
  };
  const a = run(true), b = run(false);
  return {
    kinds: plan.tasks.filter((t) => t.only !== 'diseased').length, times: a.n, secs: a.secs,
    neglectPct: a.total > 0 ? Math.round((b.total / a.total) * 100) : 100,
  };
};

const farmCrops = core.CROP_DATABASE.map((c) => {
  const plan = core.carePlanOf(c);
  const baseStart = c.starts.find((s) => s.kind === 'seedling') ?? c.starts[0];
  const gateBase = core.cropGate(c, baseStart);
  const starts = c.starts.map((st) => {
    const g = core.cropGate(c, st);
    return {
      kind: st.kind, kindLabel: START_KIND_KO[st.kind], itemId: st.itemId, itemName: itemNameOf(st.itemId), img: itemImgOf(st.itemId),
      cost: st.cost, perCell: st.perCell, establish: Math.round(st.establish * 100), days: st.days,
      months: c.site === 'indoor' ? '언제나' : monthsKoList(st.months), qtyMult: st.qtyMult ?? 1,
      nursery: st.nursery ? `집 안 육묘 트레이에 뿌려 모종 ${st.nursery.seedlings[0]}~${st.nursery.seedlings[1]}포기 (가식 한 번)` : '',
      tier: g.tier, tierLabel: core.CROP_TIER_KO[g.tier], level: g.level, license: g.license ? licenseKo(g.license) : '',
      soldAt: itemById.get(st.itemId)?.soldAt ?? [],
    };
  });
  const h = c.harvest;
  const harvestItems = [h.itemId, h.ripenTo?.itemId, c.interim?.itemId].filter(Boolean);
  const ing = c.cookIngredient ? core.getCookIngredient?.(c.cookIngredient) : null;
  const ingRed = h.ripenTo?.cookIngredient ? core.getCookIngredient?.(h.ripenTo.cookIngredient) : null;
  const ingInterim = c.interim?.cookIngredient ? core.getCookIngredient?.(c.interim.cookIngredient) : null;
  const sproutable = !!core.cropStartOfItem?.(h.itemId);
  const perPlant = baseStart?.kind === 'seedling' && core.perPlantYield ? core.perPlantYield(c, baseStart.perCell) : null;
  const needs = [];
  if (c.requires?.skill) needs.push(`스킬 「${core.getSkillById(c.requires.skill)?.nameKo ?? c.requires.skill}」`);
  if (c.requires?.facility) needs.push(core.supplyOfFacility(c.requires.facility)?.nameKo ?? c.requires.facility);
  if (c.category === 'sprout') needs.push(core.supplyOfFacility('sproutJar')?.nameKo ?? '콩나물 시루');
  if (c.requires?.license) needs.push(licenseKo(c.requires.license));
  const kamis = !!core.KAMIS_CROP_ITEMS?.[c.id];
  // 241차 — 개량종(원종 ↔ 개량종) · 날로 먹기(본 · 붉어진 것 · 중간)
  const baseCrop = core.baseCropOf?.(c);
  const variant = c.variant ? { of: c.variant.of, ofName: baseCrop?.nameKo ?? c.variant.of, after: c.variant.afterHarvests, diff: c.variant.diffKo, unlock: core.variantUnlockKo(c) } : null;
  const variants = (core.variantsOf?.(c.id) ?? []).map((v) => ({ id: v.id, name: v.nameKo, after: v.variant.afterHarvests, diff: v.variant.diffKo }));
  const rawEat = harvestItems.map((id) => ({ id, name: itemNameOf(id), ...(rawEatOf(id) ?? { kind: 'unknown' }) }));
  return {
    id: c.id, name: c.nameKo, nameEn: c.nameEn, cat: c.category, catLabel: CROP_CAT_KO[c.category] ?? c.category,
    variant, variants, rawEat,
    site: c.site === 'indoor' ? '집 안 선반' : '마당 텃밭', speed: c.speedClass === 'leafy' ? '빨리 자라는 잎채소 (설비 ×2.0까지)' : '철 작물 (설비 ×1.4까지)',
    rarity: CROP_RARITY_KO[c.rarity] ?? c.rarity, rarityId: c.rarity, inMart: c.inMart, water: WATER_KO[c.water] ?? c.water,
    growMonths: c.site === 'indoor' ? '언제나' : monthsKoList(c.growMonths), overwinter: !!c.overwinter, perennial: !!c.perennial,
    tier: gateBase.tier, tierLabel: core.CROP_TIER_KO[gateBase.tier], level: gateBase.level, license: gateBase.license ? licenseKo(gateBase.license) : '',
    care: (c.care ?? []).map((k) => core.CROP_CARE_KO[k] ?? k), needs,
    img: itemImgOf(h.itemId), note: c.noteKo ?? '',
    starts,
    harvest: {
      itemId: h.itemId, name: h.nameKo, qty: h.qtyPerCell, repeat: h.repeat ? `${h.repeat.everyDays}일마다 ${h.repeat.times}번 더` : '',
      holdDays: h.holdDays, bonus: h.bonusSteps ? `거둘 때마다 덤 0~${h.bonusSteps * 10}%` : '',
      // 243차 — 낱개로 거두고 가방에서 포장한다(팩 = 낱개 n + 포장 용기 1 · 낱개 판매는 8할)
      pack: h.pack ? { itemId: h.pack.itemId, name: h.pack.nameKo, units: h.pack.units, perPack: looseCountKo(h.nameKo, h.pack.units),
        price: Math.round(c.price.base * h.pack.units), loose: Math.round(core.FARM_TUNING.looseSellMult * 100) } : null,
      ripen: h.ripenTo ? { itemId: h.ripenTo.itemId, name: h.ripenTo.nameKo, after: h.ripenTo.afterDays, turning: h.ripenTo.turningDays ?? 0, price: h.ripenTo.price } : null,
      perPlant: perPlant ? `${perPlant[0]}~${perPlant[1]}개 (칸당 ${baseStart.perCell}포기)` : '',
      interim: c.interim ? { itemId: c.interim.itemId, name: c.interim.labelKo, window: `자람 ${Math.round(c.interim.window[0] * 100)}~${Math.round(c.interim.window[1] * 100)}%`, qty: c.interim.qtyPerCell, price: c.interim.price, mainMult: c.interim.mainYieldMult, seedOnly: !!c.interim.seedOnly, inMart: c.interim.inMart } : null,
      items: harvestItems.map((id) => ({ id, name: itemNameOf(id) })),
    },
    // 247차 — 기르는 법(물의 양 · 품 · 거름 · 도구 · 거둔 뒤 손질 · 알맞은 철 · 늘리기 · 귀한 작물 구하기 · 저절로 나는 싹)
    cultivation: {
      water: core.waterLineKo(c), labor: core.laborLineKo(c), tools: core.toolLineKo(c), process: core.processLineKo(c),
      timing: core.timingLineKo(c), propagate: core.propagateLineKo(c), note: core.cultivationOf(c).noteKo,
      rare: gateBase.tier >= 4 ? `종묘사에 늘 있지 않다 — 열흘에 한 번꼴로 들어온다(작물마다 날이 다르다)` : '',
      wild: core.WILD_SPROUTS.some((w) => w.cropId === c.id)
        ? `묵힌 칸에 저절로 날 수 있다${core.WILD_SPROUTS.find((w) => w.cropId === c.id)?.shade ? '(차광막 그늘 아래)' : ''} — 처음엔 「이름 모를 싹」, 자라면 이름이 드러난다`
        : '',
    },
    carePlan: {
      tasks: plan.tasks.map((t) => careTaskRow(t, plan)),
      diseases: plan.diseases.map(diseaseRow),
      establishDays: plan.establishDays ?? 0, frostEnds: !!plan.frostEnds,
      nursery: c.starts.some((s) => s.nursery) ? core.NURSERY_PLAN.tasks.map((t) => careTaskRow(t, core.NURSERY_PLAN)) : [],
      summary: core.hasCarePlan(c) ? core.carePlanSummaryKo(c) : '',
      effort: careEffort(c, plan),
    },
    price: {
      base: c.price.base, season: c.price.season.map((v) => +v.toFixed(2)), volatility: c.price.volatility, kamis,
      grade: core.FARM_TUNING.gradePrice, buyers: '식자재 마트 · 식당 (수산물 직판장은 사지 않는다)',
    },
    uses: {
      cook: ing ? { ing: ing.nameKo, recipes: recipesUsing(ing.id) } : null,
      cookRed: ingRed ? { ing: ingRed.nameKo, recipes: recipesUsing(ingRed.id) } : null,
      cookInterim: ingInterim ? { ing: ingInterim.nameKo, recipes: recipesUsing(ingInterim.id) } : null,
      chum: CHUM_GRAIN.has(h.itemId), sproutable,
      quests: questsUsing([c.nameKo, baseName(h.nameKo), baseName(h.ripenTo?.nameKo), baseName(c.interim?.labelKo)]),
    },
  };
});
const farmSupplies = core.FARM_SUPPLIES.map((sp) => ({
  id: sp.itemId, name: sp.nameKo, nameEn: sp.nameEn, price: sp.price,
  kind: sp.kind === 'tool' ? '도구 (닳지 않는다)' : sp.kind === 'consumable' ? '소모품 (쓰면 사라진다)' : '설비 (텃밭 · 집 안에 놓는다)',
  site: sp.site ? (sp.site === 'indoor' ? '집 안' : '마당 텃밭') : '', shop: sp.shop === 'nursery' ? '종묘사' : '생활용품점',
  skill: sp.requiresSkill ? core.getSkillById(sp.requiresSkill)?.nameKo ?? sp.requiresSkill : '', rarity: sp.rarity ?? 'common',
  desc: sp.descKo, img: itemImgOf(sp.itemId),
  usedBy: farmCrops.filter((fc) => [...fc.carePlan.tasks, ...fc.carePlan.nursery].some((t) => t.needIds.includes(sp.itemId) || t.toolIds.includes(sp.itemId)))
    .map((fc) => ({ id: fc.id, name: fc.name })),
  grows: farmCrops.filter((fc) => fc.needs.includes(sp.nameKo)).map((fc) => ({ id: fc.id, name: fc.name })),
}));
/** 아이템 id → 농사 항목(아이템 탭 상세에 「농사」 절을 붙이고 작물 카드로 잇는다) */
const farmByItem = {};
for (const fc of farmCrops) {
  for (const st of fc.starts) farmByItem[st.itemId] = { crop: fc.id, role: 'start' };
  for (const it of fc.harvest.items) {
    farmByItem[it.id] = { crop: fc.id, role: it.id === fc.harvest.interim?.itemId ? 'interim' : 'produce' };
    for (const sfx of ['_sp', '_nm']) farmByItem[it.id + sfx] = { crop: fc.id, role: it.id === fc.harvest.interim?.itemId ? 'interim' : 'produce' };
  }
}
for (const sp of farmSupplies) farmByItem[sp.id] = { supply: sp.id, role: 'supply' };
// 243차 — 포장한 팩도 작물로 잇는다
for (const fc of farmCrops) if (fc.harvest.pack) for (const sfx of ['', '_sp', '_nm']) farmByItem[fc.harvest.pack.itemId + sfx] = { crop: fc.id, role: 'pack' };
// 241차 — 조각(나눈 것)도 작물로 잇는다
for (const fc of farmCrops) for (const r of fc.rawEat) if (r.pieces) farmByItem[r.pieces.id] = { crop: fc.id, role: 'piece' };
// 314차 — 산나물(채집) ↔ 텃밭 산나물(작물) 서로 잇기: 거두는 물건이 같다(곰취 = `crop_gomchwi`)
for (const w of wildGreens) {
  const crop = w.harvestItemId ? farmCrops.find((c) => c.harvest.itemId === w.harvestItemId) : null;
  if (!crop) continue;
  w.cropId = crop.id; w.cropName = crop.name;
  crop.wildId = w.id; crop.wildName = w.name;
}
const farming = {
  // 314차 — 「농작물」 탭 윗단 「산나물」 — 산자락에서 뜯고 캐고 꺾는 것(캡처의 아홉)
  wild: {
    groups: [['leaf', '잎 뜯기'], ['root', '뿌리 캐기'], ['shoot', '새순 꺾기']]
      .map(([id, label]) => ({ id, label, count: wildGreens.filter((w) => w.how === id).length })).filter((g) => g.count > 0),
    list: wildGreens,
  },
  groups: Object.entries(CROP_CAT_KO).map(([id, label]) => ({ id, label, count: farmCrops.filter((c) => c.cat === id).length })).filter((g) => g.count > 0),
  tiers: [1, 2, 3, 4].map((t) => ({ id: String(t), label: core.CROP_TIER_KO[t], level: core.FARM_TUNING.tierLevels[t - 1], license: t >= core.FARM_TUNING.certTier ? licenseKo(core.FARM_TUNING.certLicense) : '' })),
  crops: farmCrops, supplies: farmSupplies, byItem: farmByItem,
  rules: {
    rawEat: '날로 먹을 수 있는 수확물은 가방에서 우클릭 [사용하기]로 먹는다(딸기 · 방울토마토 · 블루베리처럼 작은 낱개는 한 번에 여러 개) — 허기 · 수분은 실제 영양(열량 ÷ 2,400 · 수분 ÷ 2,000)에서 센다. 수박 한 통 · 무 한 개 · 배추 한 통 · 1kg 덩이 · 생땅콩 500g · 생강은 [나누기]로 조각을 낸 뒤 먹는다(조각은 등급이 없고 가게가 사지 않는다). 매운 것(청양고추 · 홍고추 · 생마늘 · 생강 · 고추냉이)은 수분을 조금 깎는다. 날로 못 먹는 것(생감자 · 토란 · 생콩 · 버섯 · 두릅 …)은 [사용하기]가 없다 — 익혀 먹는다.',
    pack: '딸기 · 방울토마토 · 블루베리 · 느타리 · 생목이 · 새싹채소는 낱개(한 알 · 한 송이 · 한 줌)로 거둔다. 가방에서 [포장하기]로 낱개 여러 개와 포장 용기(생활용품점 100원) 1개를 팩 하나로 담는다 — 팩은 제값, 낱개로 팔면 가게가 다시 담아야 해서 8할. 팩은 [포장 뜯기]로 낱개가 된다(용기는 버린다).',
    variant: '개량종(스테비아 토마토 · 호박고구마 · 청양고추)은 원종을 텃밭에서 세 번 거두면 종묘사에 들어온다. 씨앗 · 모종 · 수확물 상세의 「원종」 · 「개량종」 줄이 알려 준다.',
    plotCells: '한 구획 = 4×3칸 · 한 칸 = 2×2 타일(1㎡ 남짓)',
    // 247차 — 기르는 법 공통
    cultivate: '물은 조금 · 보통 · 흠뻑 세 가지로 준다(밭에서 [F]를 누르고 있는 만큼) — 흙 수분이 그 작물의 알맞은 띠 안에 있어야 잘 자라고, 넘치면 작물마다 탈이 다르다. 일구기 · 심기 · 거두기 · 털기는 피로가 쌓이고(배고픔 · 목마름도 조금) 피로가 차면 쉬어야 한다 — 낫 · 수확 가위 · 쇠스랑 · 모종삽 · 도리깨는 품을 줄인다. 깨 · 콩 · 보리는 베어 밭에서 말린 뒤 털고 키질한다(늦으면 쏟아지고, 비를 맞으면 품질이 준다). 알맞은 철 밖에 심으면 수량이 15% 준다.', plots: '마당 2구획 + 농지 이용권 5구획(빌린 구획 5,000원/30일) + 그 고장 종묘사에서 빌린 밭 4칸(주 3,000원 · 고장 6 — 300)',
    grade: Object.entries(core.FARM_TUNING.gradePrice).map(([g, m]) => `${core.GRADE_KO[g]} ×${m}`).join(' · '),
    kamis: '배추 · 무 · 양파 · 상추 같은 흔한 채소는 하루 한 번 실제 소매가(전국 평균)를 받아 「오늘 ÷ 평년」으로 값을 움직인다',
    noInput: '비료 · 약을 하나도 안 써도 거두기는 된다 — 다만 놓친 일마다 수확 · 품질이 깎이고, 병 · 벌레가 다 번지면 그 몫만큼 덜 난다. 「쉬움」 작물은 놓친 손해가 절반 · 병이 드는 확률 0.6배 · 번짐 0.7배라 손을 놓아도 대개 8할은 거둔다.',
    // 245차 — 작물마다 다른 일 · 같은 작물 여러 칸 한꺼번에
    careTier: '난이도가 오를수록 손 가는 일이 늘어난다 — 「쉬움」은 한 작기에 서너 번(솎기 · 김매기 · 웃거름), 「보통」 · 「까다로움」은 열 번 넘게(지주 · 순지르기 · 방제 · 열매 솎기). 「아주 까다로움」 산채는 일은 적지만 고추냉이 · 초피처럼 놓치면 크게 주는 것이 있다.',
    careWhen: '때는 네 가지로 센다 — 심은 날부터 며칠(대부분), 달력(마늘 짚 덮기 11~12월 · 보리밟기 2~3월 · 가지치기 겨울), 자람(배추 묶기 · 열매 솎기), 거둔 뒤(부추 · 미나리 · 공심채는 벨 때마다 웃거름). 여러해살이는 해마다 다시 센다.',
    careGroup: '같은 작물을 여러 칸에 심었으면 한 번에 한다 — 한 칸 더할 때마다 시간은 한 칸 몫의 0.45씩(모두 4칸 몫까지), 품은 0.6씩 늘어난다. 자재는 칸마다 든다.',
  },
};

// ─────────────────────────────────────────────
// 업데이트 이력 — 워크로그 색인(§3.1) 표를 그대로 읽는다
// ─────────────────────────────────────────────
const updates = fs.readFileSync(path.join(ROOT, 'docs/wiki/03-WORKLOG/README.md'), 'utf8')
  .split(/\r?\n/)
  .map((ln) => ln.match(/^\|\s*\[(\d+)\]\([^)]*\)\s*\|\s*([^|]+?)\s*\|\s*([^|]+?)\s*\|\s*(.+?)\s*\|\s*$/))
  .filter(Boolean)
  .map((m) => ({ round: Number(m[1]), date: m[2], tags: m[3], title: m[4].replace(/\*\*|`/g, '') }))
  .sort((a, b) => b.round - a.round);

const groupCount = (list, key) => {
  const m = new Map();
  for (const e of list) m.set(e[key], (m.get(e[key]) ?? 0) + 1);
  return m;
};

// ─────────────────────────────────────────────
// 262차 — 출조 지역: 전국 지도 노드 × 출조 구역(REGION_AREA_NODES) × 심리스 데이터 지역(지도 크기 · 가게 · 건물 · 등대는 public/data에서 실측) × 조행록 장
// ─────────────────────────────────────────────
const DATA_DIR = path.join(ROOT, 'packages/client-pc/public/data');
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const SEA_KO = { east: '동해', south: '남해', west: '서해' };
const SEASON_KO = { spring: '봄', summer: '여름', autumn: '가을', winter: '겨울' };
const SPEC_KIND_KO = { fish: '수산', forage: '갯것', crop: '작물', processed: '가공' };   // 294차
const dataRegionStats = (dr) => {
  const meta = readJson(path.join(DATA_DIR, dr, 'meta.json'));
  if (!meta) return null;
  const pois = readJson(path.join(DATA_DIR, dr, 'pois.json')) ?? [];
  const bld = readJson(path.join(DATA_DIR, dr, 'buildings.json')) ?? [];
  const lights = readJson(path.join(DATA_DIR, dr, 'lights.json')) ?? [];
  const km = (n) => (n * (meta.tileMeters ?? 5) / 1000).toFixed(1);
  const shops = pois.filter((q) => ['shop', 'restaurant', 'cafe', 'lodging', 'pharmacy', 'fuel', 'bank', 'market'].includes(q.type)).length;
  return { id: dr, w: meta.width, h: meta.height, km: `${km(meta.width)} × ${km(meta.height)} km`, pois: pois.length, shops, buildings: bld.length, lights: lights.length };
};
const regions = core.WORLD_NODE_DATABASE.map((n) => {
  const rid = n.regionDatabaseId;
  const areas = core.getRegionAreaNodes(rid);
  const pages = core.JOURNAL_PAGES.filter((pg) => pg.regionId === rid).map((pg) => ({
    page: pg.page, label: pg.labelKo, species: core.FISH_DATABASE.find((f) => f.id === pg.speciesId)?.nameKo ?? pg.speciesId,
    seasons: pg.seasons.map((x) => SEASON_KO[x] ?? x).join(' · '), how: pg.howKo,
    cond: [pg.minCm ? `${pg.minCm}cm 이상` : '', pg.count ? `${pg.count}마리` : '', pg.releaseAfter ? '계측 뒤 방류' : ''].filter(Boolean).join(' · '),
  }));
  const seaKey = core.seaZoneOf ? core.seaZoneOf(rid) : null;
  const drs = [];
  for (const a of areas) {
    const def = core.seamlessRegionOf(rid, a.fieldMapId);
    if (def && !drs.some((d) => d.id === def.dataRegion)) { const st = dataRegionStats(def.dataRegion); if (st) drs.push({ ...st, name: def.name }); }
  }
  return {
    id: rid, name: n.name, nameEn: n.nameEn, short: n.shortName, sido: n.region, sea: rid === 'jeju' ? '제주' : ['ulleungdo', 'dokdo'].includes(rid) ? '동해 먼바다' : (SEA_KO[seaKey] ?? ''),   // 294차 — 울릉 · 독도는 「동해 먼바다」
    // 294차 — 지역 특산(core `REGIONAL_SPECIALTIES` — 그 지역에서 얻은 것만 · 제철 배율)
    specialties: (core.specialtiesOfRegion ? core.specialtiesOfRegion(rid) : []).map((d) => ({
      name: d.nameKo, kind: SPEC_KIND_KO[d.kind] ?? d.kind, months: d.months && d.months.length ? d.months.join('·') + '월' : '연중', mult: d.priceMult,
      note: d.noteKo, gi: d.gi ?? '', fest: d.festivalKo ?? '',
    })),
    // 298차 — 지역 축제(core `FESTIVALS` — 축제 달 + 절정 주)
    festivals: (core.festivalsOfRegion ? core.festivalsOfRegion(rid) : []).map((f) => ({
      name: f.nameKo, month: f.month, period: core.festivalPeriodLabel(f), place: f.placeKo, note: f.noteKo,
      specs: f.specialtyIds.map((id) => core.REGIONAL_SPECIALTIES.find((d) => d.id === id)?.nameKo ?? id).join(' · '),
    })),
    open: areas.length > 0, boat: ['ulleungdo', 'dokdo'].includes(rid), chapter: core.chapterOfRegion ? (core.chapterOfRegion(rid) ?? null) : null,   // 263차 — 이 지역을 여는 장
    areas: areas.map((a) => {
      const def = core.seamlessRegionOf(rid, a.fieldMapId);
      return {
        id: a.id, name: a.name, nameEn: a.nameEn ?? '', desc: a.desc, details: a.details ?? [], depth: a.depthRangeM ? `${a.depthRangeM[0]}~${a.depthRangeM[1]}m` : '',
        snag: a.snagRisk ? core.SNAG_RISK_LABEL[a.snagRisk] : '', enterable: a.enterable !== false, dataRegion: def?.dataRegion ?? null, mapName: def?.name ?? '',
        ownSpawn: !!a.spawnLatLon,
      };
    }),
    maps: drs, pages,
  };
});


// ─────────────────────────────────────────────
// 264차 — 지도 탭: 데이터 지역(심리스 13 + 홈타운)마다 캡처 시트(`tools/capture_wiki_maps.cjs` 규격 — 타일당 8px · 4,096 시트 · 축소판 2px)
//   × 가게 · 장소(미니맵 핀) · 등대 · 어장 · 이야기 인물 자리 · 현장 지점 · 장소 · 출조 구역 내리는 자리 · 홈타운 설치물.
//   클라이언트 표는 `tools/dump_wiki_map_data.mjs` 산출(`tools/wiki_map_data.json`)에서 읽는다.
// ─────────────────────────────────────────────
const MAP_PX = 8, MAP_SHEET = 4096, MAP_OV_PX = 2;
const mapData = readJson(path.join(ROOT, 'tools/wiki_map_data.json'))
  ?? { placements: [], places: [], triggers: [], buildingLabel: {}, buildingGoods: {}, buildingHours: {}, poiLabel: {}, hometown: null, poiKinds: {} };
// 311차 — 낚시용품점 · 방앗간 · 가공장(빠져 있었다) · 철물점 — 게임 미니맵(`RegionFieldScene.MINI_SHOP_ICON`)과 같은 아이콘
const MM_ICON = { convenience: 'mm_conv', mart: 'mm_mart', market: 'mm_market', restaurant: 'mm_food', cafe: 'mm_cafe', pub: 'mm_pub', pharmacy: 'mm_pharm', daily: 'mm_daily', nursery: 'mm_nursery', tackle: 'mm_tackle', mill: 'mm_mill', processor: 'mm_mill', hardware: 'mm_hardware', clothes: 'mm_clothes', brand: 'mm_clothes' };
const HOURS_KO = (h) => (!h ? '' : h === 'always' ? '24시간' : `${h.open}~${h.close}시`);
const NPC_BEHAVIOR_KO = { stall: '좌판을 지킨다', patrol: '오가며 둘러본다', fishing: '낚시한다', wander: '서성인다' };
const FACING_KO = { down: '정면', left: '왼쪽', right: '오른쪽', up: '뒤' };
const HOME_OBJ_KO = { door: '집 문', busStop: '버스 정류장', well: '우물', clinic: '보건소', pier: '선착장', tidalRock: '갯바위', tree: '나무', rock: '바위', stump: '그루터기', farmPlot: '텃밭', workbench: '작업대', fence: '울타리' };
const POI_TYPE_KO = { restaurant: '음식점', cafe: '카페', shop: '가게', lodging: '숙소', bank: '은행', fuel: '주유소', viewpoint: '전망 포인트', info: '관광안내소', toilet: '공중화장실',
  pharmacy: '약국', police: '파출소', lighthouse: '등대', ferry_terminal: '여객터미널', market: '시장', hospital: '병원', fishing_spot: '낚시터' };
const SHIFT_KO = (r) => (!r || !r.shifts?.length ? '24시간 밖' : r.shifts.map((s) => `${Math.floor(s.fromMin / 60)}~${Math.floor(s.toMin / 60)}시`).join(' · ') + (r.offDays?.length ? ' · 일요일 쉼' : ''));
const questBrief = (q) => ({ id: q.id, title: q.titleKo, kind: q.kind, chapter: q.chapter });
const mapNpc = (p) => {
  const d = core.getStoryNpc(p.npcId);
  const routine = core.routineOfNpc ? core.routineOfNpc(p.npcId) : null;
  const gives = core.STORY_QUESTS.filter((q) => q.giver === p.npcId).map(questBrief);
  const related = core.STORY_QUESTS.filter((q) => q.giver !== p.npcId && (q.objectives ?? []).some((o) => o.npcId === p.npcId)).map(questBrief);
  // 268차 — 그림 얼굴 초상(`tools/gemini_face_art.cjs --install`이 `tools/wiki_img/face_<id>.png`로 복사) — 있으면 핀 상세 · 조행록 의뢰인 칸에
  const face = fs.existsSync(path.join(IMG_DIR, `face_${p.npcId}.png`)) ? `face_${p.npcId}.png` : '';
  return {
    id: p.npcId, name: d?.nameKo ?? p.npcId, nameEn: d?.nameEn ?? '', role: d?.roleKo ?? '', tx: p.tx, ty: p.ty, img: face,
    behavior: p.behavior ?? 'wander', behaviorKo: NPC_BEHAVIOR_KO[p.behavior ?? 'wander'] ?? p.behavior, facing: FACING_KO[p.facing ?? 'down'],
    home: p.home ? { tx: p.home.tx, ty: p.home.ty, label: p.home.labelKo } : null,
    routine: routine ? `${SHIFT_KO(routine)}${p.home ? '' : ' (집 없음)'}` : '',
    arc: core.arcOfNpc ? (core.arcOfNpc(p.npcId)?.titleKo ?? '') : '',
    gives, related,
  };
};
const areaSpawnTile = (meta, a) => {
  const ll = a.spawnLatLon;
  if (meta?.bbox && ll) {
    const [s, w, n, e] = meta.bbox;
    const tx = Math.floor((ll[1] - w) / (e - w) * meta.width), ty = Math.floor((n - ll[0]) / (n - s) * meta.height);
    if (tx >= 0 && ty >= 0 && tx < meta.width && ty < meta.height) return { tx, ty, own: true };
  }
  return meta?.spawn ? { tx: meta.spawn[0], ty: meta.spawn[1], own: false } : null;
};
const sheetsOf = (W, H, dr) => {
  const out = [];
  for (let sr = 0; sr < Math.ceil(H / MAP_SHEET); sr++) for (let sc = 0; sc < Math.ceil(W / MAP_SHEET); sc++) {
    out.push({ f: `maps/${dr}/s_${sc}_${sr}.webp`, x: sc * MAP_SHEET, y: sr * MAP_SHEET, w: Math.min(MAP_SHEET, W - sc * MAP_SHEET), h: Math.min(MAP_SHEET, H - sr * MAP_SHEET) });
  }
  return out;
};
const inRegion = (x, regionId, dr, onlyDr) => x.regionId === regionId && (x.dataRegion ? x.dataRegion === dr : !onlyDr);
// 데이터 지역 → 전국 지도 노드 · 구역(한 지역에 데이터 지역이 여럿이면 각 구역이 제 데이터 지역에 붙는다)
const drIndex = new Map();
for (const n of core.WORLD_NODE_DATABASE) {
  const rid = n.regionDatabaseId;
  for (const a of core.getRegionAreaNodes(rid)) {
    const def = core.seamlessRegionOf(rid, a.fieldMapId);
    if (!def) continue;
    let e = drIndex.get(def.dataRegion);
    if (!e) { e = { regionId: rid, regionName: n.name, short: n.shortName, name: def.name, nameEn: def.nameEn ?? '', areas: [], multi: false }; drIndex.set(def.dataRegion, e); }
    e.areas.push(a);
  }
}
for (const e of drIndex.values()) e.multi = [...drIndex.values()].filter((x) => x.regionId === e.regionId).length > 1;
const mapList = [];
for (const [dr, e] of drIndex) {
  const meta = readJson(path.join(DATA_DIR, dr, 'meta.json'));
  if (!meta) continue;
  const pois = readJson(path.join(DATA_DIR, dr, 'pois.json')) ?? [];
  const kinds = mapData.poiKinds[dr] ?? [];
  const lights = readJson(path.join(DATA_DIR, dr, 'lights.json')) ?? [];
  const farms = (readJson(path.join(DATA_DIR, dr, 'fishfarms.json'))?.farms ?? []).map((f) => ({
    name: f.name ?? '', kind: f.kindKo ?? f.kind ?? '', method: f.method ?? '', desc: f.farmDesc ?? '', areaHa: f.areaHa ?? null, admin: f.admin ?? '',
    rings: (f.rings ?? []).map((r) => r.map(([x, y]) => [Math.round(x * 10) / 10, Math.round(y * 10) / 10])),
  }));
  const bld = readJson(path.join(DATA_DIR, dr, 'buildings.json')) ?? [];
  const W = meta.width * MAP_PX, H = meta.height * MAP_PX;
  const chapter = core.chapterOfRegion ? (core.chapterOfRegion(e.regionId) ?? null) : null;
  mapList.push({
    id: dr, name: e.name, nameEn: e.nameEn, regionId: e.regionId, regionName: e.regionName, short: e.short, chapter, legacy: false,
    cols: meta.width, rows: meta.height, tileM: meta.tileMeters ?? 5, km: `${(meta.width * (meta.tileMeters ?? 5) / 1000).toFixed(1)} × ${(meta.height * (meta.tileMeters ?? 5) / 1000).toFixed(1)} km`,
    px: MAP_PX, width: W, height: H, sheets: sheetsOf(W, H, dr),
    overview: { f: `maps/${dr}/overview.webp`, w: Math.round(W * MAP_OV_PX / MAP_PX), h: Math.round(H * MAP_OV_PX / MAP_PX), px: MAP_OV_PX },
    spawn: meta.spawn ? { tx: meta.spawn[0], ty: meta.spawn[1], name: meta.spawnName ?? '' } : null,
    areas: e.areas.map((a) => ({ id: a.id, name: a.name, nameEn: a.nameEn ?? '', mapId: a.fieldMapId, enterable: a.enterable !== false, ...(areaSpawnTile(meta, a) ?? {}) , depth: a.depthRangeM ? `${a.depthRangeM[0]}~${a.depthRangeM[1]}m` : '', snag: a.snagRisk ? core.SNAG_RISK_LABEL[a.snagRisk] : '' })),
    pois: pois.map((p, i) => {
      const k = kinds[i] ?? { kind: null, stall: false, auction: false, place: null };
      return {
        i, tx: p.tx, ty: p.ty, name: p.name ?? '', nameEn: p.nameEn ?? '', type: p.type, typeKo: POI_TYPE_KO[p.type] ?? p.type, shopKind: p.shopKind ?? '',
        kind: k.kind, kindKo: k.kind ? (k.auction ? '위판장' : k.stall ? '좌판' : mapData.buildingLabel[k.kind] ?? k.kind) : '',
        goods: k.kind ? (mapData.buildingGoods[k.kind] ?? '') : '', hours: k.kind ? HOURS_KO(mapData.buildingHours[k.kind]) : '',
        icon: k.kind ? MM_ICON[k.kind] : (k.place !== null ? 'mm_poi' : null), placeKo: k.place ?? '', capture: p.src === 'capture',
      };
    }),
    lights: lights.map((l) => ({ tx: l.tx, ty: l.ty, name: l.name ?? '', kind: l.kind ?? '', colour: l.colour ?? '', major: !!l.major })),
    farms, buildings: bld.length,
    npcs: mapData.placements.filter((p) => p.tx !== undefined && inRegion(p, e.regionId, dr, false)).map(mapNpc),
    places: mapData.places.filter((p) => inRegion(p, e.regionId, dr, false)).map((p) => ({
      key: p.key, tx: p.tx, ty: p.ty, r: p.radiusTiles, label: p.labelKo,
      quests: core.STORY_QUESTS.filter((q) => (q.objectives ?? []).some((o) => o.placeKey === p.key)).map(questBrief),
    })),
    triggers: mapData.triggers.filter((t) => inRegion(t, e.regionId, dr, false)).map((t) => {
      const q = core.STORY_QUESTS.find((x) => x.id === t.questId);
      return { id: t.id, tx: t.tx, ty: t.ty, label: t.labelKo, questId: t.questId, questTitle: q?.titleKo ?? t.questId, chapter: q?.chapter ?? null,
        objective: q?.objectives?.[t.objectiveIndex]?.labelKo ?? '', phase: t.phase + 1, actor: t.actor?.nameKo ?? '', viaNpc: t.viaNpc ?? '', give: t.give ?? '', take: t.take ?? '' };
    }),
    home: [],
  });
}
// 홈타운(레거시 · 타일 20px · 시트 한 장)
if (mapData.hometown) {
  const hm = readJson(path.join(DATA_DIR, 'hometown', 'hometown_home.json'));
  if (hm) {
    const W = hm.cols * 20, H = hm.rows * 20;
    const objs = mapData.hometown.objects;
    mapList.push({
      id: 'hometown', name: '홈타운 (집)', nameEn: 'Hometown (Home)', regionId: 'hometown', regionName: '홈타운', short: '홈타운', chapter: null, legacy: true,
      cols: hm.cols, rows: hm.rows, tileM: null, km: '', px: 20, width: W, height: H,
      sheets: [{ f: 'maps/hometown/s_0_0.webp', x: 0, y: 0, w: W, h: H }], overview: { f: 'maps/hometown/overview.webp', w: W, h: H, px: 20 },
      spawn: { tx: mapData.hometown.spawn.col, ty: mapData.hometown.spawn.row, name: '집 문 앞' }, areas: [], pois: [], lights: [], farms: [], buildings: 0,
      npcs: mapData.placements.filter((p) => p.tx !== undefined && p.regionId === 'hometown').map(mapNpc),
      places: mapData.places.filter((p) => p.regionId === 'hometown').map((p) => ({ key: p.key, tx: p.tx, ty: p.ty, r: p.radiusTiles, label: p.labelKo, quests: [] })),
      triggers: [],
      home: objs.filter((o) => o.type !== 'tree' && o.type !== 'rock').map((o) => ({ id: o.id, type: o.type, label: HOME_OBJ_KO[o.type] ?? o.type, tx: o.tx, ty: o.ty, fw: o.fw, fh: o.fh })),
      homeCounts: { tree: objs.filter((o) => o.type === 'tree').length, rock: objs.filter((o) => o.type === 'rock').length },
    });
  }
}
// 265차 — 구 맵(레거시 · 속초 7 · 부산 8 · 타일 20px). 심리스(100 · 262)로 바뀐 뒤 게임에서는 안 열린다 —
//   「지금 구현한 모든 지역맵」을 보려고 찍어 둔다(캡처 = 씬 `legacy` 플래그). 가게는 손그림 POI(kind만 · 이름 없음) · 이웃 맵 = 그래프 links
const EDGE_KO = { N: '북', S: '남', E: '동', W: '서' };
const LEGACY_POI_KO = { food: '먹거리 가게' };
const LEGACY_POI_ICON = { food: 'mm_food' };
for (const regionId of ['gangwon_sokcho', 'busan']) {
  const graph = core.REGION_MAP_GRAPHS[regionId];
  const wn = core.WORLD_NODE_DATABASE.find((n) => n.regionDatabaseId === regionId);
  const regionName = `${wn?.name ?? regionId} (구 맵)`;
  for (const nd of graph?.nodes ?? []) {
    const j = readJson(path.join(DATA_DIR, graph.dataDir.replace(/^data\//, ''), `${nd.id}.json`));
    if (!j) continue;
    const W = j.cols * 20, H = j.rows * 20;
    mapList.push({
      id: nd.id, name: nd.name, nameEn: nd.nameEn ?? '', regionId, regionName, short: wn?.shortName ?? regionName, chapter: null, legacy: true, old: true,
      cols: j.cols, rows: j.rows, tileM: null, km: '', px: 20, width: W, height: H,
      sheets: sheetsOf(W, H, nd.id), overview: { f: `maps/${nd.id}/overview.webp`, w: Math.round(W / 2), h: Math.round(H / 2), px: 10 },
      spawn: null, areas: [], lights: [], farms: [], buildings: 0, npcs: [], places: [], triggers: [], home: [],
      pois: (j.pois ?? []).map((p, i) => ({
        i, tx: p.col, ty: p.row, name: '', nameEn: '', type: 'legacy', typeKo: '구 맵 가게(손그림)', shopKind: '', kind: p.kind ?? null,
        kindKo: mapData.buildingLabel[p.kind] ?? LEGACY_POI_KO[p.kind] ?? p.kind ?? '', goods: mapData.buildingGoods[p.kind] ?? '', hours: HOURS_KO(mapData.buildingHours[p.kind]),
        icon: MM_ICON[p.kind] ?? LEGACY_POI_ICON[p.kind] ?? 'mm_poi', placeKo: '', capture: false, old: true,
      })),
      links: Object.entries(nd.links ?? {}).map(([dir, id]) => ({ dir, dirKo: EDGE_KO[dir] ?? dir, id, name: graph.nodes.find((x) => x.id === id)?.name ?? id })),
    });
  }
}
// 조행록 탭 연결 색인 — 인물 · 장소 · 현장 · 지역
const npcAt = {}, placeAt = {}, triggersByQuest = {}, regionMaps = {};
for (const m of mapList) {
  if (!m.old) (regionMaps[m.regionId] ??= []).push(m.id);   // 구 맵은 조행록 · 지역 카드 링크에서 뺀다(지도 탭 목록에만)
  for (const n of m.npcs) npcAt[n.id] ??= { map: m.id, tx: n.tx, ty: n.ty };
  for (const p of m.places) placeAt[p.key] ??= { map: m.id, tx: p.tx, ty: p.ty };
  for (const t of m.triggers) (triggersByQuest[t.questId] ??= []).push({ map: m.id, id: t.id, label: t.label, tx: t.tx, ty: t.ty, phase: t.phase });
}
const maps = {
  px: MAP_PX, sheet: MAP_SHEET,
  icons: ['mm_conv', 'mm_mart', 'mm_market', 'mm_food', 'mm_cafe', 'mm_pub', 'mm_pharm', 'mm_daily', 'mm_nursery', 'mm_tackle', 'mm_mill', 'mm_hardware', 'mm_clothes', 'mm_poi', 'mm_npc', 'mm_quest', 'mm_ready']
    .map((id) => ({ id, img: imgOf(`px:${id}`) })).filter((x) => x.img),
  legend: [['mm_market', '직판장 · 위판장 · 좌판'], ['mm_tackle', '낚시용품점'], ['mm_mart', '식자재마트'], ['mm_daily', '생활용품점'], ['mm_hardware', '철물점'], ['mm_clothes', '옷가게 · 브랜드 매장'], ['mm_nursery', '종묘사'], ['mm_mill', '방앗간 · 가공장'], ['mm_conv', '편의점'], ['mm_pharm', '약국'],
    ['mm_food', '음식점'], ['mm_cafe', '카페'], ['mm_pub', '주점'], ['mm_poi', '장소(거래 없음)'], ['mm_npc', '이야기 인물']],
  list: mapList, npcAt, placeAt, triggersByQuest, regionMaps,
};

// 315차 — 「어종 손질」 탭(사용자 「방어류 / 작은 생선류 / 돔류 / 광어류 / 오징어류 … 손질 공정 과정을 한 눈에 · 어종 이름 → 어종 도감」).
//  어종 갈래는 core 손질 표(어종군 · 공정 갈래 · 체형)에서 · 공정 그림은 `tools/capture_butchery_wiki.cjs`가 게임 손질 창에서 찍은 시트.
const bkMan = fs.existsSync(path.join(IMG_DIR, 'butchery/manifest.json'))
  ? JSON.parse(fs.readFileSync(path.join(IMG_DIR, 'butchery/manifest.json'), 'utf8')) : {};
const fishName = (id) => core.FISH_DATABASE.find((f) => f.id === id)?.nameKo ?? id;
const bkProf = (id) => core.BUTCHERY_PROFILES[id];
// 322차 — 공정이 배선된 어종 전부로 갈래를 가르고, 그림 대기(`BUTCHERY_ART_PENDING_SPECIES`)는 「그림 준비 중」 줄로 따로 보인다
const finfish = [...(core.BUTCHERY_WIRED_SPECIES ?? core.BUTCHERY_IMPLEMENTED_SPECIES)];
const bkPending = (id) => !!core.BUTCHERY_ART_PENDING_SPECIES?.has(id);
const BK_CATS = [
  { id: 'amberjack', label: '방어류', flows: ['amberjack', 'jack'],
    pick: finfish.filter((id) => core.butcheryArtFamily(id) === 'amberjack' && !bkProf(id)?.tree),
    note: '방추형 몸통 — 시메 · 방혈 → 머리 · 지느러미 · 비늘 → 배따기 · 내장 → 핏줄 → 꼬리 칼집 → 삼장뜨기(등 · 배) → 갈빗대 → 지아이뼈 → 박피. 그림은 잿방어이고 어종마다 제 그림 위에서 같은 순서로 한다. 방어 70 · 부시리 80 · 잿방어 100cm부터는 「참치 · 대방어 해체」로 간다. 전갱이류는 밑손질에 모비늘 제거(옆줄의 딱딱한 비늘 줄을 칼을 눕혀 저며 낸다)가 하나 더 있다 — 아래 둘째 그림.' },
  { id: 'small', label: '작은 생선류', flows: ['small'],
    pick: finfish.filter((id) => bkProf(id)?.tree === 'small'),
    note: '시메 · 방혈 · 박피가 없는 짧은 공정 — 비늘 → 머리 · 내장 → 검은 막 · 혈합육 → 삼장뜨기 → 갈비뼈 · 잔뼈(핀셋). 그림은 꽁치.' },
  { id: 'bream', label: '돔류', flows: ['bream'],
    pick: finfish.filter((id) => core.butcheryArtFamily(id) === 'bream' && !bkProf(id)?.tree && bkProf(id)?.bodyShape !== 'flat'),
    note: '체고가 높은 몸통 — 방어류와 같은 삼장뜨기 순서에 비늘이 단단하다. 그림은 감성돔.' },
  { id: 'halibut', label: '광어류', flows: ['halibut'],
    pick: finfish.filter((id) => bkProf(id)?.bodyShape === 'flat'),
    note: '납작한 몸 — 다섯장뜨기. 머리 S자 절단(내장 함께) → 꼬리 칼집 → 배쪽 · 등쪽 중앙선 → 위 · 아래 포 뜨기(세로로 세워 꼬리 → 머리) → 엔가와 → 박피. 그림은 광어. 도다리와 문치가자미는 머리가 오른쪽이라 좌우가 반대다.' },
  { id: 'squid', label: '오징어류', flows: ['squid'],
    pick: ['squid', 'swordtip_squid', 'flying_squid', 'cuttlefish'].filter((id) => core.isCephalopodButcherable(id)),
    note: '몸통을 갈라 내장 · 연골을 빼고 껍질을 두 번 뜯는다. 갑오징어도 같은 공정(갑을 들어낸다). 그림은 무늬오징어.' },
  { id: 'octopus', label: '문어류', flows: ['octopus'],
    pick: ['octopus', 'giant_octopus'].filter((id) => core.isCephalopodButcherable(id)),
    note: '머리(몸통)를 뒤집어 내장 · 먹물을 떼고 굵은소금으로 치대 점액을 빼 삶는다. 그림은 참문어.' },
  // 317차 — 4덩어리 해체(사용자 「참다랑어 · 대방어급 4덩어리 해체 진행해줘」)
  { id: 'loin', label: '참치 · 대방어 해체', flows: ['loin'],
    pick: ['bluefin_tuna', ...Object.keys(core.LOIN_BREAKDOWN_MIN_CM)],
    note: `큰 생선은 필렛 둘이 아니라 덩어리 넷(등살 2 · 뱃살 2 + 중골)으로 해체한다. 참다랑어는 늘, ${Object.entries(core.LOIN_BREAKDOWN_MIN_CM).map(([id, cm]) => `${fishName(id)} ${cm}cm`).join(' · ')}부터. 앞은 방어류와 같고(머리를 뗀 다음 가마살 덩이 둘을 떼어 낸다 — 큰 바리류는 머리만) → 옆줄 칼집 → 등살 · 뱃살 떼기(양면) → 중골 살 긁기 → 덩어리마다 혈합육 · 껍질 · 사쿠 나누기 → 가마살 덩이에서 가슴지느러미 아래 뱃살 도려내기(횟감 가마살 — 한쪽 두세 점). 껍질 붙은 덩어리 · 가마살 덩이는 도마에 다시 올려 다듬기부터 이어 하고, 사쿠 · 횟감 가마살은 회썰기로 간다. 그림은 참다랑어.` },
  { id: 'eel', label: '장어류', flows: ['eel_conger', 'eel_pike', 'eel_hag'],
    pick: finfish.filter((id) => bkProf(id)?.tree === 'eel'),
    note: '송곳으로 머리를 도마에 박은 채 한 자리에서 — 뒤집기가 없다. 붕장어는 등을, 갯장어 · 먹장어는 배를 가른다. 갯장어는 마지막에 뼈끊기, 먹장어는 껍질을 통째로 벗긴다(단단한 뼈가 없다).' },
];
const butchery = {
  cats: BK_CATS.map((c) => ({
    id: c.id, label: c.label, note: c.note,
    species: c.pick.filter((id) => !bkPending(id)).map((id) => ({ id, name: fishName(id), inWiki: speciesList.some((s) => s.id === id) })),
    pending: c.pick.filter(bkPending).map((id) => ({ id, name: fishName(id), inWiki: speciesList.some((s) => s.id === id) })),
    flows: c.flows.map((fid) => {
      const m = bkMan[fid];
      return m ? { id: fid, sp: m.sp, title: `${fishName(m.sp)} — ${m.steps.length}단계`, img: m.file, tileW: m.tileW, tileH: m.tileH, steps: m.steps }
        : { id: fid, sp: '', title: '그림 준비 중', img: null, tileW: 300, tileH: 170, steps: [] };
    }),
    // 316차 — 어종별 필렛 그림(Gemini) 시트: 한 줄 = 어종 하나 · 칸 = 순수 · 껍질 붙은 · 갈빗대 붙은(`gemini_fillet_art.cjs --wiki-sheets`)
    fillets: bkMan.fillets?.[c.id] ? {
      img: bkMan.fillets[c.id].file, tileW: bkMan.fillets[c.id].tileW, tileH: bkMan.fillets[c.id].tileH, kinds: bkMan.fillets[c.id].kinds, note: bkMan.fillets[c.id].note,
      rows: bkMan.fillets[c.id].rows.map((id) => ({ id, name: fishName(id), inWiki: speciesList.some((s) => s.id === id) })),
    } : null,
  })),
};

const out = {
  generatedFrom: '@tra/core dist + client wiki catalog + docs/wiki/02-SYSTEMS',
  generatedAt: new Date().toISOString(),
  counts: {
    quests: quests.counts.quests, recipes: recipes.length, ingredients: ingredients.length,
    species: speciesList.length, crafting: core.CRAFT_BLUEPRINTS.length,
    items: items.length, images: Object.keys(manifest).length,
    rules: rules.length, updates: updates.length, skills: skillList.length, titles: guide.titles.length,
    crops: farmCrops.length, supplies: farmSupplies.length,
    regions: regions.filter((r) => r.open).length, areas: regions.reduce((n, r) => n + r.areas.length, 0),
    maps: mapList.length, mapNpcs: mapList.reduce((n, m) => n + m.npcs.length, 0), mapPois: mapList.reduce((n, m) => n + m.pois.length, 0),
  },
  quests,
  cooking: {
    groups: Object.entries(core.RECIPE_FAMILY_KO ?? {}).map(([id, label]) => ({
      id, label, count: recipes.filter((r) => r.family === id).length,
    })).filter((g) => g.count > 0),
    recipes,
  },
  ingredients,
  species: {
    groups: SPECIES_GROUPS.map((g) => ({ ...g, count: speciesList.filter((s) => s.group === g.id).length })),
    list: speciesList,
  },
  items: {
    groups: Object.entries(ITEM_CATEGORY_KO).map(([id, label]) => ({
      id, label, count: items.filter((i) => i.group === id).length,
    })).filter((g) => g.count > 0),
    subs: [...groupCount(items, 'sub').entries()].map(([id, count]) => ({ id, count })),
    // 255차 — 선반 탭(낚시 장비 · 먹을거리 · 생활 · 도구 · 설치 · 가구). 농사 물건(`shelf: 'farm'`)은 농사 탭이 맡는다
    shelves: ITEM_SHELVES.map((sh) => ({
      id: sh.id, label: sh.label, note: sh.note,
      groups: sh.groups.map((g) => ({ id: g.id, label: g.label, count: items.filter((i) => i.shelf === sh.id && i.shelfGroup === g.id).length }))
        .filter((g) => g.count > 0),
    })),
    list: items,
  },
  // 222차 — 위치 · 1개 시간 · 레벨 · 재료까지(제작 시간제)
  blueprints: core.CRAFT_BLUEPRINTS.map((b) => ({
    id: b.id, name: b.nameKo, group: core.CRAFT_GROUP_LABEL[b.group]?.ko ?? b.group,
    station: b.station, stationLabel: core.CRAFT_STATION_LABEL[b.station]?.ko ?? b.station, desc: b.descKo ?? '',
    timeSec: b.timeSec ?? core.CRAFT_DEFAULT_TIME_SEC[b.station], minLevel: b.minLevel ?? 1,
    materials: b.materials.map((m) => `${m.nameKo} ×${m.qty}`), outQty: b.outputQty,
    success: Math.round(b.baseSuccess * 100),
    // 223차 — 얻는 길(없으면 처음부터 앎)
    learn: !b.learn ? '처음부터' : b.learn.via === 'shop' ? `도면 종이 ${b.learn.priceWon.toLocaleString('ko-KR')}원` : '분해하다 깨침',
  })),
  systems: readSystemPages(),
  rules,
  updates,
  skills,
  guide,
  farming,
  regions,
  maps,
  butchery,
};

// 발행용 — 카드·상세가 실제로 참조하는 그림만 추려 둔다(아티팩트 파일 수 절약)
const used = new Set();
for (const r of recipes) { if (r.img) used.add(r.img); for (const v of r.variants) if (v.img) used.add(v.img); }
for (const s of [...speciesList, ...wildGreens]) { if (s.img) used.add(s.img); for (const v of s.imgs ?? []) if (v.src) used.add(v.src); }   // 314차 — 산나물 그림도
for (const i of items) if (i.img) used.add(i.img);
for (const k of skillList) if (k.img) used.add(k.img);
for (const c of farmCrops) { if (c.img) used.add(c.img); for (const st of c.starts) if (st.img) used.add(st.img); }
for (const sp of farmSupplies) if (sp.img) used.add(sp.img);
for (const c of butchery.cats) for (const f of c.flows) if (f.img) used.add(f.img);   // 315차 — 어종 손질 공정 시트
for (const c of butchery.cats) if (c.fillets?.img) used.add(c.fillets.img);   // 316차 — 어종별 필렛 그림 시트
for (const ic of maps.icons) used.add(ic.img);   // 264차 — 지도 탭 핀 아이콘(16px — 전부 HTML 안)
for (const m of maps.list) for (const n of m.npcs ?? []) if (n.img) used.add(n.img);   // 268차 — 인물 얼굴(192px · 20KB 아래면 HTML 안)
// 249차 — 아티팩트 한 판에는 파일이 511개까지만 들어간다(위키가 쓰는 그림 512장 + index.html — 그 전까지 코드 그림 141장이 빠진 채였다).
//   작은 그림(INLINE_MAX 이하 — 16px 아이콘 · 스킬 아이콘 · 코드 그림 섬네일)은 HTML 안에 data URI로 넣고, 나머지만 img/ 파일로 둔다.
// 264차 — 지도 시트(maps/ — 15지도 99파일)가 들어오면서 파일 상한(511)에 걸려 8KB → 20KB로 올렸다(213장이 HTML 안으로 · 페이지 약 +4.5MB).
const INLINE_MAX = 20480;
// 264차 — 같은 그림이 카드 · 상세 · 재료 줄에 여러 번 나와 data URI를 자리마다 넣으면 페이지가 3배로 불었다(20KB 상한에서 13MB).
//   그림은 `out.inl[파일명]`에 **한 번만** 넣고, 값은 파일명 그대로 둔다 — 템플릿 `img()`가 `G.inl`에서 찾아 쓴다.
const inlined = new Set();
out.inl = {};
const inlineSmall = (v) => {
  if (!v || typeof v !== 'object') return;
  for (const [k, x] of Object.entries(v)) {
    if ((k === 'img' || k === 'src') && typeof x === 'string' && x.endsWith('.png') && used.has(x)) {
      if (inlined.has(x)) continue;
      const p = path.join(IMG_DIR, x);
      if (fs.existsSync(p) && fs.statSync(p).size <= INLINE_MAX) { out.inl[x] = `data:image/png;base64,${fs.readFileSync(p).toString('base64')}`; inlined.add(x); }
    } else if (x && typeof x === 'object') inlineSmall(x);
  }
};
if (Object.keys(manifest).length) {
  inlineSmall(out);
  fs.writeFileSync(path.join(IMG_DIR, 'used.txt'), [...used].filter((f) => !inlined.has(f)).sort().join('\n') + '\n');
  fs.writeFileSync(path.join(IMG_DIR, 'inlined.txt'), [...inlined].sort().join('\n') + '\n');
  process.stderr.write(`위키 그림: 파일 ${used.size - inlined.size}장(img/) · HTML 안 ${inlined.size}장(≤ ${INLINE_MAX}B)\n`);
}

const json = JSON.stringify(out);
if (process.argv.includes('--html')) {
  const tpl = fs.readFileSync(path.join(ROOT, 'tools/game_wiki_template.html'), 'utf8');
  // 300차 — 템플릿 안 스크립트의 문법 검사(298차에 「특산」 절 줄 끝 `,`가 들어가 95~99판이 본문을 못 그렸다 — 발행 전에 여기서 막는다)
  const vm = await import('node:vm');
  const scriptRe = /<script([^>]*)>([\s\S]*?)<\/script>/g;
  for (let m; (m = scriptRe.exec(tpl));) {
    if (/application\/json/.test(m[1]) || /\bsrc=/.test(m[1])) continue;
    try { new vm.Script(m[2], { filename: 'game_wiki_template.html(inline script)' }); }
    catch (e) { console.error('[위키] 템플릿 스크립트 문법 오류 — 발행하지 말 것:', e.message, (e.stack || '').split('\n')[0]); process.exit(2); }
  }
  // 300차 — 바꿔 넣는 글에 `$`가 있으면 String.replace가 치환 패턴으로 읽는다 — 함수 치환으로 그대로 넣는다
  process.stdout.write(tpl.replace('__DATA__', () => json.replace(/<\//g, '<\\/')));
} else {
  process.stdout.write(json);
}
