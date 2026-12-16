/** 391차 — 몸짓 괄호는 따옴표 밖, 말만 따옴표 */
import { describe, it, expect } from 'vitest';
import { quoteSpeech, paceSentences } from './DialoguePacing.js';

describe('quoteSpeech', () => {
  it('통째로 괄호(속말 · 지문)는 그대로', () => {
    expect(quoteSpeech('(…상자가 다 제각각이다.)')).toBe('(…상자가 다 제각각이다.)');
  });
  it('말만 있으면 따옴표 하나', () => {
    expect(quoteSpeech('표는 표야.')).toBe('"표는 표야."');
  });
  it('앞 몸짓 · 뒤 몸짓 · 사이 몸짓은 밖으로', () => {
    expect(quoteSpeech('(봉투를 내민다.) 격려금이다.')).toBe('(봉투를 내민다.) "격려금이다."');
    expect(quoteSpeech('표는 표야. (주머니에 손을 넣는다.)')).toBe('"표는 표야." (주머니에 손을 넣는다.)');
    expect(quoteSpeech('적는 사람은 안 잊는다. (내 쪽을 본다.) 바다 일은 기억으로 하면 틀린다.'))
      .toBe('"적는 사람은 안 잊는다." (내 쪽을 본다.) "바다 일은 기억으로 하면 틀린다."');
  });
  it('문장 안 괄호는 말의 일부', () => {
    expect(quoteSpeech('감성돔 40cm(전장) 넘는 거 올려 봐.')).toBe('"감성돔 40cm(전장) 넘는 거 올려 봐."');
  });
  it('문장으로 가르면 몸짓과 말이 각자 줄에 선다', () => {
    const p = paceSentences(quoteSpeech('(돌아본다.) 근데 그것 때문은 아니야. 그건 진짜야.')).text;
    expect(p.split('\n\n')).toEqual(['(돌아본다.)', '"근데 그것 때문은 아니야.', '그건 진짜야."']);
  });
});
