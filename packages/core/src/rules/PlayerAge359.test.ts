/**
 * @file PlayerAge359.test.ts
 * @description 359 — 주인공 나이 자리 표시(캐릭터 만들기 20 ~ 40세)가 이야기 글에 맞게 채워지는가
 */
import { describe, expect, it } from 'vitest';
import { ageWords, fillPlayerAge, fillPlayerName } from './PlayerAddress.js';

describe('359 주인공 나이 자리 표시', () => {
  it('셈 낱말 · 꾸밈꼴 · 영어', () => {
    expect(ageWords(22)).toEqual(['스물둘', '스물두', 'twenty-two']);
    expect(ageWords(20)).toEqual(['스물', '스무', 'twenty']);
    expect(ageWords(31)).toEqual(['서른하나', '서른한', 'thirty-one']);
    expect(ageWords(40)).toEqual(['마흔', '마흔', 'forty']);
  });
  it('받침에 맞춘 이음말', () => {
    expect(fillPlayerAge('저 {ageKo}이에요', 22)).toBe('저 스물둘이에요');
    expect(fillPlayerAge('저 {ageKo}이에요', 21)).toBe('저 스물하나예요');
    expect(fillPlayerAge('내가 {ageKo}이라는 게', 31)).toBe('내가 서른하나라는 게');
    expect(fillPlayerAge('{ageKoN} 살이라니', 20)).toBe('스무 살이라니');
  });
  it('햇수 · 영어 · 문장 머리', () => {
    expect(fillPlayerAge('{age4}년 전 · {age}년 전', 30)).toBe('26년 전 · 30년 전');
    expect(fillPlayerAge('{Age4En} years ago. {AgeEn} years ago, {ageEn}-year-old', 22)).toBe('Eighteen years ago. Twenty-two years ago, twenty-two-year-old');
  });
  it('22세면 옛 글과 같다 · 이름과 함께', () => {
    expect(fillPlayerName('{player} 씨, {ageKo}이에요?', '한여름', 22)).toBe('한여름 씨, 스물둘이에요?');
  });
});
