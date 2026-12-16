/**
 * 390차 — 일감 짧은 연출: 대화창에서 끝나는 일감은 모두 장면이 있고, 장면은 있는 일감만 가리킨다.
 */
import { describe, expect, it } from 'vitest';
import { DAY_JOBS } from './DayJobs.js';
import { DAY_JOB_SCENES } from './DayJobScenes.js';

describe('일감 짧은 연출', () => {
  const plain = DAY_JOBS.filter((j) => !j.delivery && !j.play);
  it('대화창에서 끝나는 일감은 모두 장면이 있다', () => {
    expect(plain.length).toBe(28);
    for (const j of plain) expect(DAY_JOB_SCENES[j.id], j.id).toBeTruthy();
  });
  it('장면은 그런 일감만 가리킨다 · 빈 말 · 가운뎃점 나열 · 토막 괄호 없음', () => {
    const ids = new Set(plain.map((j) => j.id));
    for (const [id, s] of Object.entries(DAY_JOB_SCENES)) {
      expect(ids.has(id), id).toBe(true);
      for (const line of [s.startKo, s.endKo]) {
        expect(line.trim().length, id).toBeGreaterThan(4);
        expect(line.includes(' · '), id).toBe(false);
        expect(/^\(.*\)$/.test(line.trim()), id).toBe(false);
      }
      expect(s.startEn.length && s.endEn.length, id).toBeTruthy();
    }
  });
});
