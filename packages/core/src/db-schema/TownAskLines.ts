/**
 * @file TownAskLines.ts
 * @description 413(2) — 소식을 듣고 부탁을 꺼내는 두 사람의 말. 말투는 `.agents/STORY_SPEC_v4.md` §8-4 표를 따른다.
 *
 * 도현수는 크기로 내기를 걸고(「-야 · -해 · -지」), 오세찬은 재고 놓아 달라고 부탁한다(짧은 해요체).
 * 빈칸: {fish} 어종 · {goal} 「63cm」 · {best} 지금까지 가장 큰 것 · {left} 「사흘」 · {n} 「두 마리」 · {phase} 물때 · {ground} 바닥 · {layer} 물층 · {bait} 미끼.
 */

import type { FishNewsKind } from './TownNewsLines.js';

export interface TownLine { ko: string; en: string }
const l = (ko: string, en: string): TownLine => ({ ko, en });

export type TownAskKind = 'bet' | 'survey';
export type FishTipKind = 'tide' | 'ground' | 'bait';

interface AskerBase {
  /** 이 소식을 들으면 부탁을 떠올린다 */
  ears: readonly FishNewsKind[];
  /** 메뉴 한 줄 — 말을 꺼내게 하는 물음 · 지금 맡은 부탁 · 다 했다 */
  rows: { offer: TownLine; hint: TownLine; open: TownLine; done: TownLine };
  /** 하겠다 · 다음에 · 하다가 그만두기 */
  answers: { yes: TownLine; no: TownLine; quit: TownLine };
  accepted: TownLine;
  declined: TownLine;
  /** 다 했을 때 */
  thanks: readonly TownLine[];
  /** 기한을 넘겼거나 그만두었을 때 */
  over: TownLine;
}
export interface BetAsker extends AskerBase {
  kind: 'bet';
  /** 처음 · 지난번에 그가 졌을 때 · 지난번에 그가 이겼을 때 */
  offer: { fresh: TownLine; afterLoss: TownLine; afterWin: TownLine };
  stake: TownLine;
  remind: TownLine;
  /** 지금까지 가장 큰 것을 들었을 때 */
  short: TownLine;
  overClose: TownLine;
}
export interface SurveyAsker extends AskerBase {
  kind: 'survey';
  offer: readonly TownLine[];
  remind: TownLine;
  remindNone: TownLine;
}

export const TOWN_ASKERS: Readonly<Record<string, BetAsker | SurveyAsker>> = {
  hyeonsu: {
    kind: 'bet',
    ears: ['big', 'record', 'released'],
    rows: {
      offer: l('할 말 있어요?', 'Something on your mind?'), hint: l('내기', 'A bet'),
      open: l('내기한 거 말인데요.', 'About that bet.'), done: l('내기한 {fish}, 잡았어요.', 'I caught that {fish}.'),
    },
    offer: {
      fresh: l('요즘 큰 거 좀 잡더라? 나랑 내기하자. {left} 안에 여기서 {goal} 넘는 {fish:을/를} 잡아 와 봐.', "You've been landing some big ones. Let's make a bet. Bring me a {fish} over {goal} from around here, within {left}."),
      afterLoss: l('저번엔 내가 졌잖아. 한 번 더 해. 이번엔 {left} 안에 여기서 {goal} 넘는 {fish:이야/야}.', 'I lost last time. One more round. This time, a {fish} over {goal} from around here, within {left}.'),
      afterWin: l('저번에 못 잡은 거 신경 쓰였지? 이번엔 좀 봐줄게. {left} 안에 여기서 {goal} 넘는 {fish:이면/면} 돼.', "Last time's been bugging you, right? I'll go easy on you. A {fish} over {goal} from around here, within {left}."),
    },
    stake: l('네가 이기면 {fish} 잘 잡는 법 하나 알려 줄게. 져도 뭐 달라는 건 아니야.', "If you win, I'll tell you something about catching {fish}. If you lose, you don't owe me a thing."),
    answers: { yes: l('좋아요, 해 봐요.', "All right, you're on."), no: l('지금은 좀 바빠요.', "I'm a bit busy right now."), quit: l('이번엔 어렵겠어요.', "I don't think I can this time.") },
    accepted: l('말은 쉽지. 크기는 제대로 재서 와.', 'Easy to say. Just make sure you measure it properly.'),
    declined: l('그래? …자신 없으면 됐고.', 'Yeah? ...Fine, if you\'re not up to it.'),
    remind: l('{left} 안에 {goal} 넘는 {fish:을/를} 잡아 오기로 했잖아. 벌써 잊었어?', "You said you'd bring me a {fish} over {goal} within {left}. Forgotten already?"),
    short: l('제일 큰 게 {best}라고? {goal:은/는} 넘어야지.', 'Your biggest is {best}? It has to be over {goal}.'),
    thanks: [
      l('{best}라고? 잠깐만, 다시 재 봐. …맞네. 이번엔 내가 졌어.', "{best}? Hold on, measure it again. ...It's right. I lost this one."),
      l('진짜 {best:을/를} 잡았어? …하, 그래. 내가 졌어.', 'You really caught one that\'s {best}? ...Hah. Fine. I lost.'),
    ],
    over: l('시간 다 됐어. {fish:이/가} 원래 그렇게 쉽게 나오는 고기가 아니야. 다음에 또 하자.', "Time's up. {fish} don't come that easily. Let's go again sometime."),
    overClose: l('시간 다 됐어. {best}까지는 잡았다며? 조금 모자랐네. 다음에 또 하자.', "Time's up. You got one up to {best}, didn't you? Just short. Let's go again sometime."),
  },
  oh_sechan: {
    kind: 'survey',
    ears: ['first'],
    rows: {
      offer: l('뭐 적고 계세요?', 'What are you writing down?'), hint: l('부탁', 'A favor'),
      open: l('부탁하신 거 말인데요.', 'About that favor.'), done: l('다 재고 놓아줬어요.', 'I measured them all and let them go.'),
    },
    offer: [
      l('여기 {fish:이/가} 얼마나 있는지 세고 있어요. 마침 잡으셨다길래, 부탁 하나 드려도 될까요?', "I'm counting how many {fish} there are around here. I heard you caught one, so could I ask you a favor?"),
      l('세 마리만 크기를 재고 바로 놓아주세요. {left} 안이면 돼요.', 'Just measure three of them and let them go right away. Any time within {left} is fine.'),
    ],
    answers: { yes: l('네, 재고 놓아줄게요.', "Sure, I'll measure them and let them go."), no: l('이번엔 어렵겠어요.', "I don't think I can this time."), quit: l('이번엔 어렵겠어요.', "I don't think I can this time.") },
    accepted: l('고마워요. 재기만 하시면 돼요. 적는 건 제가 할게요.', "Thank you. You just do the measuring. I'll do the writing."),
    declined: l('괜찮아요. 규정에 있는 일도 아니니까요.', "That's all right. It's not as if the rules require it."),
    remind: l('{fish} 세 마리 재 주시기로 했어요. 지금까지 {n} 재셨고요.', "You're measuring three {fish} for me. You've done {n} so far."),
    remindNone: l('{fish} 세 마리 재 주시기로 했어요. 급한 건 아니니까 {left} 안에만 해 주세요.', 'Three {fish}. No rush, any time within {left}.'),
    thanks: [
      l('고마워요. 세 마리 다 적었어요. 이런 게 모여야 뭐가 줄고 느는지 알아요.', "Thank you. I've written down all three. It takes a lot of these to know what's growing and what's shrinking."),
      l('세 마리 다요? …고마워요. 혼자 세면 며칠은 걸렸을 거예요.', 'All three? ...Thank you. That would have taken me days on my own.'),
    ],
    over: l('며칠 지났네요. 괜찮아요. 다음에 또 부탁드릴게요.', "It's been a few days. That's all right. I'll ask you again sometime."),
  },
};

/** 끝나고 알려 주는 것 — 게임 안에서 실제로 맞는 말만 한다. null = 더 알려 줄 것이 없다 */
export const FISH_TIP_LINES: Readonly<Record<TownAskKind, { tips: Partial<Record<FishTipKind, TownLine>>; none: TownLine }>> = {
  bet: {
    tips: {
      tide: l('{fish:은/는} {phase}에 제일 잘 물어. 딴 데 가서 말하지 마.', '{fish} bite best at {phase}. Keep that to yourself.'),
      ground: l('{fish:은/는} {ground}에 많아. 미끼를 {layer} 봐.', 'You find {fish} {ground}. Try {layer}.'),
      bait: l('{fish} 잡을 땐 {bait:이/가} 제일 나아. 나도 그것만 써.', "{bait} works best for {fish}. It's all I use."),
    },
    none: l('…이제 {fish:은/는} 나보다 네가 더 잘 알겠네.', "...By now you probably know {fish} better than I do."),
  },
  survey: {
    tips: { tide: l('적어 둔 걸 보면 {fish:은/는} {phase}에 많이 올라와요. 참고하세요.', "Going by my notes, {fish} come up most at {phase}. For what it's worth.") },
    none: l('적어 둔 걸 봐도 {fish:은/는} 물때를 별로 안 타요. 참고하세요.', "Going by my notes, the tide doesn't matter much for {fish}. For what it's worth."),
  },
};
