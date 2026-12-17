/**
 * @file Talk400.test.ts
 * @description 400차 — 가까워진 뒤의 말(`nearKo`) · 배누리 입부 전 부름말(성별 짝) · 조행록 12장 자리.
 */
import { describe, expect, it } from 'vitest';
import { talksNear } from './Affinity.js';
import { STORY_TALKS } from '../db-schema/StoryTalks.js';
import { allTalkLines } from './StoryTalk.js';
import { JOURNAL_PAGES } from '../db-schema/JournalPages.js';
import type { TalkLineBeat } from '../types/Story.js';

const lines = (): { talk: string; b: TalkLineBeat }[] =>
  STORY_TALKS.flatMap((t) => Object.values(t.nodes).flatMap((n) => (n.beats ?? [])
    .filter((b): b is TalkLineBeat => b.kind === 'line').map((b) => ({ talk: t.id, b }))));

describe('400 가까워진 뒤의 말', () => {
  it('우호도 「따뜻함」(0.2)부터 잇는다', () => {
    expect(talksNear(0.19)).toBe(false);
    expect(talksNear(0.2)).toBe(true);
    expect(talksNear(0.9)).toBe(true);
    expect(talksNear(-0.5)).toBe(false);
  });

  it('덧붙임은 인물의 말에만 · 한 · 영 짝 · 사전에 실림', () => {
    const near = lines().filter((x) => x.b.nearKo);
    expect(near.length).toBeGreaterThanOrEqual(15);
    const dict = new Set(allTalkLines().map(([ko]) => ko));
    for (const { b } of near) {
      expect(b.who === '' || b.who === 'player').toBe(false);
      expect(b.nearEn).toBeTruthy();
      expect(dict.has(b.nearKo!)).toBe(true);
    }
    const who = new Set(near.map((x) => x.b.who));
    for (const id of ['tak_mansu', 'okseon', 'go_manseok', 'namgung_hyeon', 'mo_jinju', 'yeon_taeo', 'oh_sechan']) expect(who.has(id)).toBe(true);
  });
});

describe('400 배누리 입부 전 부름말', () => {
  it('「아저씨」는 언제나 여자 짝 「언니」와 함께', () => {
    const nuri = lines().filter((x) => x.b.who === 'bae_nuri' && x.b.ko.includes('아저씨'));
    expect(nuri.length).toBe(3);
    for (const { b } of nuri) expect(b.koF).toContain('언니');
  });
});

describe('400 조행록 12장', () => {
  it('서귀포항(오세린이 서는 곳)', () => {
    const p = JOURNAL_PAGES.find((x) => x.page === 12)!;
    expect(p.areaKey).toBe('jeju_area_seogwipo');
    expect(p.labelKo).toBe('제주 서귀포항');
  });
});
