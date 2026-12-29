import { describe, expect, it } from 'vitest';
import { STREET_NEWS_LINES, TOWN_NEWS_VOICES, type NewsLine } from '../db-schema/TownNewsLines.js';
import { getStoryNpc } from '../db-schema/StoryArcs.js';
import { ORACLE_FISH_DB } from '../simulation/FishSpawningOracle.js';
import { catchMark, catchRankRow, catchStampOf, sizeWordKo } from './CatchRank.js';
import { playerAddressIssues } from './PlayerAddress.js';
import { addNews, enterTown, fillNewsLine, newTownNewsBook, newsOf, newsToTell, readTownNewsBook, streetNews, tellNews, type FishNews, type TownNewsBook } from './TownNews.js';

const R = 'gangwon_sokcho';
const SIX = ['okseon', 'hyeonsu', 'kang_ducheol', 'tak_mansu', 'bae_nuri', 'baram'];
const mark = (id: string, cm: number, prev?: number, count = prev === undefined ? 0 : 5) => catchMark(id, cm, R, prev, count)!;
const put = (b: TownNewsBook, id: string, cm: number, day: number, prev?: number, out = SIX) => addNews(b, R, newsOf(mark(id, cm, prev), 'breakwater', day, out));
const fishOf = (b: TownNewsBook): FishNews[] => b.towns[R].news.filter((n): n is FishNews => 'speciesId' in n);
const say = (b: TownNewsBook, npcId: string, today: number, o: { veiled?: boolean; warm?: boolean } = {}) =>
  tellNews(b, { regionId: R, npcId, today, veiled: !!o.veiled, warm: !!o.warm });
const DEEDS = ['handwork', 'blank', 'longtime'];
const flat = (who: string, set: Readonly<Record<string, readonly NewsLine[]>>) => Object.entries(set).flatMap(([k, ls]) => ls.map((line) => ({ who, line, deed: DEEDS.includes(k) })));
const allLines = (): { who: string; line: NewsLine; deed: boolean }[] => [
  ...Object.entries(TOWN_NEWS_VOICES).flatMap(([who, v]) => [...flat(who, v.lines), ...flat(who, v.veiled ?? {}), { who, line: v.warm, deed: false }]),
  ...flat('street', STREET_NEWS_LINES),
];

describe('413 크기 기준 · 도장', () => {
  it('모든 낚시 어종에 표가 있고 기준은 차례로 커진다', () => {
    for (const f of ORACLE_FISH_DB) {
      const r = catchRankRow(f.speciesId, R)!;
      expect(r, f.speciesId).toBeTruthy();
      expect([...r].sort((a, b) => a - b), f.speciesId).toEqual([...r]);
    }
  });
  it('바다마다 다른 참다랑어 — 100cm는 제주에서 크고 속초에서는 작다', () => {
    expect(catchMark('bluefin_tuna', 110, 'jeju', 90, 5)?.big).toBe(1);
    expect(catchMark('bluefin_tuna', 110, R, 90, 5)).toBeNull();
  });
  it('도장은 하나 — 처음 > 큰 고기 > 기록, 두 번째 마리는 축하하지 않는다', () => {
    expect(catchStampOf(mark('flatfish', 90))).toBe('first');
    expect(catchStampOf(mark('flatfish', 90, 60))).toBe('big');
    expect(catchStampOf(mark('flatfish', 60, 58))).toBe('record');
    expect(catchMark('flatfish', 60, R, 58, 1)).toBeNull();
    expect(catchMark('flatfish', 45, R, 40, 5)).toBeNull();   // 보통 크기를 못 넘은 기록
  });
  it('놓아줘야 하는 크기는 처음 잡았어도 없다', () => {
    const f = ORACLE_FISH_DB.find((x) => x.speciesId === 'flatfish')!;
    expect(catchMark('flatfish', f.legalMinCm!, R, undefined, 0)).toBeNull();
  });
  it('부르는 크기', () => {
    expect([sizeWordKo('flatfish', 72.4), sizeWordKo('blue_rockfish', 24.3), sizeWordKo('bluefin_tuna', 213), sizeWordKo('giant_octopus', 88)]).toEqual(['7짜', '24cm', '2미터 10짜리', '88cm']);
  });
});

describe('413 소식 장부', () => {
  it('큰 고기 하나를 여섯 사람이 저마다 다른 말로 한 번씩만 알아본다 — 저장하고 불러와도', () => {
    let b = newTownNewsBook();
    put(b, 'flatfish', 75, 10, 60);
    const said = SIX.map((id) => say(b, id, 10)!.ko);
    expect(new Set(said).size).toBe(6);
    b = readTownNewsBook(JSON.parse(JSON.stringify(b)) as TownNewsBook);
    for (const id of SIX) expect(say(b, id, 11)).toBeNull();
  });
  it('낚은 날에는 그때 나와 있던 사람만, 한 잠 뒤에는 모두 안다', () => {
    const b = newTownNewsBook();
    put(b, 'flatfish', 75, 10, 60, ['hyeonsu']);
    expect(newsToTell(b, R, 'okseon', 10)).toBeNull();
    expect(newsToTell(b, R, 'hyeonsu', 10)).not.toBeNull();
    expect(newsToTell(b, R, 'okseon', 11)).not.toBeNull();
  });
  it('같은 날 두 번 들어서도 결과가 같다', () => {
    const b = newTownNewsBook();
    put(b, 'flatfish', 75, 10, 60); put(b, 'chub_mackerel', 36, 10);
    enterTown(b, R, 30);
    const once = JSON.stringify(b);
    enterTown(b, R, 30);
    expect(JSON.stringify(b)).toBe(once);
    expect(fishOf(b).map((n) => n.speciesId)).toEqual(['flatfish']);   // 오래 비우면 가장 센 한 장
    expect(say(b, 'okseon', 30)).not.toBeNull();
    enterTown(b, R, 35);
    expect(b.towns[R].news).toEqual([]);
  });
  it('머무는 동안에는 다섯 잠이면 식는다', () => {
    const b = newTownNewsBook();
    put(b, 'flatfish', 75, 10, 60);
    for (let d = 11; d <= 14; d++) { enterTown(b, R, d); expect(newsToTell(b, R, 'okseon', d)).not.toBeNull(); }
    expect(newsToTell(b, R, 'okseon', 15)).toBeNull();
    enterTown(b, R, 15);
    expect(b.towns[R].news).toEqual([]);
  });
  it('석 장까지 — 약한 것부터 지우고, 같은 어종은 더 큰 것으로 바꾼다', () => {
    const b = newTownNewsBook();
    put(b, 'flatfish', 60, 10, 58); put(b, 'chub_mackerel', 34, 10); put(b, 'black_seabream', 55, 10, 40); put(b, 'flounder', 47, 10, 40);
    expect(fishOf(b).map((n) => n.speciesId)).toEqual(['flounder', 'black_seabream', 'chub_mackerel']);
    say(b, 'okseon', 10);
    put(b, 'flounder', 48, 11, 47);
    expect(fishOf(b).filter((n) => n.speciesId === 'flounder').map((n) => n.lengthCm)).toEqual([48]);
    expect(b.towns[R].news[0].told).toEqual([]);
    put(b, 'flounder', 44, 11, 30);
    expect(fishOf(b)[0].lengthCm).toBe(48);
  });
  it('대사 틀은 다른 것을 다 쓴 뒤에야 다시 쓴다', () => {
    const b = newTownNewsBook(), said: string[] = [];
    [75, 76, 77].forEach((cm, i) => { put(b, 'flatfish', cm, 10 + i, 60); said.push(say(b, 'okseon', 10 + i)!.ko); });
    expect(said[0]).not.toBe(said[1]);
    expect(said[2]).toBe(said[0]);
  });
  it('덧붙이는 한 구절은 호의 이상일 때만', () => {
    const b = newTownNewsBook();
    put(b, 'flatfish', 75, 10, 60);
    expect(say(b, 'hyeonsu', 10, { warm: true })!.ko.endsWith(TOWN_NEWS_VOICES.hyeonsu.warm.ko)).toBe(true);
  });
  it('지나가는 말은 소식이 있을 때만', () => {
    const b = newTownNewsBook();
    expect(streetNews(b, R, 10)).toBeNull();
    put(b, 'flatfish', 75, 10, 60);
    expect(streetNews(b, R, 10)!.ko).toBe('방파제에서 7짜 광어가 나왔대.');
  });
  it('옛 저장 · 깨진 저장은 빈 장부로 시작한다', () => {
    expect(readTownNewsBook(undefined)).toEqual(newTownNewsBook());
    expect(readTownNewsBook({ towns: { [R]: { seen: 3, news: [{ speciesId: 'gone' }] } } } as unknown as TownNewsBook).towns[R].news).toEqual([]);
  });
});

describe('413 대사', () => {
  it('강두철은 밝혀지기 전에 정체를 흘리지 않는다', () => {
    const v = TOWN_NEWS_VOICES.kang_ducheol;
    for (const line of [...Object.values(v.veiled!).flat(), v.warm]) expect(line.ko + line.en).not.toMatch(/조합|수협|위판|선생|co-?op|president/i);
    const b = newTownNewsBook(), veiledKo = Object.values(v.veiled!).flat().map((x) => x.ko.slice(-12));
    for (const [id, cm, prev] of [['flatfish', 75, 60], ['chub_mackerel', 34, undefined], ['black_seabream', 45, 41]] as const) {
      put(b, id, cm, 10, prev);
      const said = say(b, 'kang_ducheol', 10, { veiled: true })!.ko;
      expect(veiledKo.some((t) => said.endsWith(t)), said).toBe(true);
    }
  });
  it('가려진 사람에게는 가린 말이 따로 있다', () => {
    for (const [id, v] of Object.entries(TOWN_NEWS_VOICES)) expect(!!v.veiled, id).toBe(!!getStoryNpc(id)?.veil);
  });
  it('모든 줄에 한국어와 영어가 있고, 어떤 고기를 넣어도 빈칸이 남지 않는다', () => {
    for (const { who, line, deed } of allLines()) {
      expect(line.ko && line.en, who).toBeTruthy();
      expect(line.ko).not.toMatch(/ · /);
      expect(playerAddressIssues(line.ko), line.ko).toEqual([]);
      if (deed) { expect(line.ko).not.toMatch(/\{(?!when\})/); continue; }
      for (const [id, cm, prev] of [['flatfish', 84, 72.1], ['blue_rockfish', 24, 23.8], ['bluefin_tuna', 213, 180]] as const) {
        const out = fillNewsLine(line, newsOf(mark(id, cm, prev), 'shore', 10, []), 12);
        expect(out.ko + out.en, line.ko).not.toMatch(/[{}()]|undefined|\b[Aa] (8\d |[aeio])|\b[Aa]n 7/);
      }
    }
  });
  it('작은 고기 · 복어에도 쓸 줄이 있고, 복어를 먹자고 하지 않는다', () => {
    expect(ORACLE_FISH_DB.filter((f) => f.nameKo.includes('복')).map((f) => f.speciesId).every((id) => id.endsWith('puffer'))).toBe(true);
    for (const v of Object.values(TOWN_NEWS_VOICES)) for (const set of [v.lines, v.veiled]) for (const ls of Object.values(set ?? {})) expect(ls.some((x) => !x.minCm && !x.food)).toBe(true);
  });
});
