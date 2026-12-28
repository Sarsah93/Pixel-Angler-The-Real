/**
 * @file TownNewsLines.ts
 * @description 413 — 소식을 들은 사람의 말. 말투는 `.agents/STORY_SPEC_v4.md` §8-4 인물 표를 따른다.
 *
 * 414 — 사용자 「그 누구도 이런 화법을 쓰지 않음」으로 전부 다시 썼다. 기준: 실제로 입에서 나오는 말인가 — 소식은 「잡았다며? · 잡았다지?」로 꺼내고,
 * 뒤에는 걱정 · 잔소리 · 부러움 한마디만 잇는다. 「고기가 커졌다 · 기록이 올랐다 · 고기를 만났다」처럼 글로만 되는 말은 쓰지 않는다.
 *
 * 빈칸: {fish} 어종 · {size} 「7짜」 · {cm} 「72cm」 · {from} 옛 기록 · {place} 「방파제」 · {when} 「어제」.
 * 조사는 빈칸에 붙여 쓴다 — `{fish:을/를}`(앞 = 받침 있을 때). 영어의 a {size}는 「a 72 cm · an 84 cm」.
 */

export type NewsKind = 'first' | 'big' | 'record';
/** 어떤 고기에는 맞지 않는 줄 — 그때는 같은 묶음의 다른 줄을 쓴다 */
export interface NewsLineLimit {
  /** 이보다 작은 고기에는 과장이 되는 말 */
  minCm?: number;
  /** 먹는 이야기 — 복어에는 쓰지 않는다 */
  food?: true;
}
export interface NewsLine extends NewsLineLimit { ko: string; en: string }
type NewsLineSet = Readonly<Record<NewsKind, readonly NewsLine[]>>;

export interface NewsVoice {
  /** 귀 기울이는 것 — 여러 소식 중 이것부터 꺼낸다 */
  ear: NewsKind;
  lines: NewsLineSet;
  /** 정체가 밝혀지기 전의 말(강두철 — `veil`이 걷히기 전에는 이것만 쓴다) */
  veiled?: NewsLineSet;
  /** 호의 이상이면 뒤에 잇는 한 구절 */
  warm: NewsLine;
}

const l = (ko: string, en: string, limit: NewsLineLimit = {}): NewsLine => ({ ko, en, ...limit });
const HEFTY: NewsLineLimit = { minCm: 40 }, FOOD: NewsLineLimit = { food: true };

export const TOWN_NEWS_VOICES: Readonly<Record<string, NewsVoice>> = {
  okseon: {
    ear: 'big',
    lines: {
      first: [
        l('{fish:을/를} 처음 잡았다며? 신기하다고 들여다만 보지 말고 얼음부터 채워 둬.', "Your first {fish}, I hear? Don't just stand there gawking at it, get some ice in there."),
        l('{fish:은/는} 처음 잡아 봤다며? 어떻게 먹는지 모르겠거든 나한테 물어보러 와.', "First time catching a {fish}, they say? If you don't know how to eat it, come and ask me.", FOOD),
      ],
      big: [
        l('{place}에서 {size} {fish:을/를} 잡았다며? 그거 끌어올리느라 애 좀 썼겠구먼. 밥은 잘 챙겨 먹고 다니냐.', 'I hear you landed a {size} {fish} from {place}. Must have been a job hauling that in. You eating properly?', HEFTY),
        l('{size} {fish:을/를} 잡았다며? 그만한 놈은 잡자마자 피부터 빼야 비린내가 안 난다.', "A {size} {fish}, I hear? One that big, you bleed it right away or it'll smell."),
      ],
      record: [
        l('저번보다 더 큰 {fish:을/를} 잡았다며? 어디 다친 데는 없고?', "A bigger {fish} than last time, I hear? You didn't get hurt, did you?"),
        l('이번엔 더 큰 {fish:을/를} 잡았다고 시장 사람들이 다 그러더라. 큰 놈 쫓다가 물에 빠지지나 마라.', "Everyone at the market says you got an even bigger {fish}. Just don't fall in chasing the next one."),
      ],
    },
    warm: l('…배고프면 들렀다 가.', '...Stop by if you get hungry.'),
  },
  hyeonsu: {
    ear: 'record',
    lines: {
      first: [
        l('{fish:은/는} 처음이라며? 한 마리 잡았다고 다 아는 것처럼 굴지 마. 세 마리는 잡아 봐야 알아.', "Your first {fish}, huh? Don't act like you know them after one. Takes three, at least."),
        l('{fish} 잡았다는 얘기 들었어. …뭐, 나도 처음 잡았을 땐 좀 들떴으니까.', 'Heard you caught a {fish}. ...Well, I got a little excited over my first one, too.'),
      ],
      big: [
        l('{fish} {cm}라며? …제대로 잰 거 맞지?', '{cm}, that {fish}? ...You did measure it properly, right?'),
        l('{place}에서 {size} {fish:을/를} 잡았다며? …나도 그때 나갈 걸 그랬어.', 'You caught a {size} {fish} from {place}? ...I should have been out there too.'),
      ],
      record: [
        l('{fish} 기록 또 깼다며? 어디서 잡았는지는 말하지 마. 내가 알아서 찾을 거야.', "Broke your {fish} record again? Don't tell me where. I'll find it myself."),
        l('{fish}, 저번엔 {from}였는데 이번엔 {cm}라며? …운만 좋은 건 아닌가 보네.', "Your last {fish} was {from}, and now {cm}? ...Guess it isn't just luck."),
      ],
    },
    warm: l('다음에 갈 땐 나도 불러.', 'Call me next time you go.'),
  },
  kang_ducheol: {
    ear: 'big',
    veiled: {
      first: [
        l('{fish:을/를} 처음 잡았다지? 부럽구먼. 이 늙은이는 아직 고기 이름도 헷갈린다네.', 'Your first {fish}, was it? I envy you. This old man still mixes up the names.'),
        l('여기서 {fish:이/가} 잡히는 줄은 몰랐구먼. 나는 여태 구경도 못 해 봤네.', "I didn't know you could catch {fish} around here. I haven't so much as seen one."),
      ],
      big: [
        l('허허, 자네가 {size:을/를} 잡았다고? 나는 여태 매듭 하나도 제대로 못 묶는다네.', "Heh, you caught a {size} fish? And here I am, still can't tie one knot properly."),
        l('{size} {fish:을/를} 잡았다고 다들 그러더구먼. 나 같으면 손이 떨려서 대를 놓쳤을 걸세.', "Everyone's talking about your {size} {fish}. If it were me, my hands would have shaken so badly I'd have dropped the rod.", HEFTY),
      ],
      record: [
        l('저번보다 더 큰 {fish:을/를} 잡았다고? 나는 아직 한 마리도 못 잡아서 깰 기록도 없다네, 허허.', "A bigger {fish} than last time? I haven't caught a single one, so I've no record to break, heh."),
        l('{fish:을/를} 잡을 때마다 더 큰 놈이 나오는구먼. 비결이 있으면 나도 좀 알려 주게.', "Every {fish} you catch is bigger than the last. If there's a trick to it, let me in on it."),
      ],
    },
    lines: {
      first: [
        l('{fish:은/는} 처음 잡았다지? 축하하네. 잊기 전에 물때도 적어 두게.', 'Your first {fish}, I hear? Congratulations. Write down the tide before you forget.'),
        l('{fish:을/를} 처음 잡았다고 들었네. 그 손맛, 잘 기억해 두게.', 'I heard you caught your first {fish}. Remember how it felt on the line.'),
      ],
      big: [
        l('{place}에서 {size} {fish:이/가} 나왔다더구먼. 아직 그만한 놈이 들어오는 걸 보니 다행일세.', 'They say a {size} {fish} came out of {place}. Good to know fish like that still come in.'),
        l('{size} {fish:을/를} 잡았다지? 그만한 놈은 서두르면 놓치는데, 잘 참았구먼.', 'A {size} {fish}, I hear? Rush one like that and you lose it. You did well to be patient.'),
      ],
      record: [
        l('{fish} 기록을 또 깼다지? 크기도 크기지만, 잡은 자리를 잘 기억해 두게.', 'You broke your {fish} record again? Never mind the size, remember the spot.'),
        l('{fish:이/가} 저번엔 {from}였는데 이번엔 {cm}라고 들었네. 솜씨가 많이 늘었구먼.', "Your last {fish} was {from}, and this one {cm}, I hear. You've come a long way."),
      ],
    },
    warm: l('…나중에 그 얘기 좀 자세히 들려주게.', '...Tell me all about it sometime.'),
  },
  tak_mansu: {
    ear: 'big',
    lines: {
      first: [
        l('{fish:은/는} 처음 잡아 봤다며. 어떻게 당기던지 손이 기억할 거다. 잊어버리지 마라.', "First time catching a {fish}, they say. Your hands will remember how it pulled. Don't forget it."),
        l('{fish:을/를} 처음 잡았다며. 고기마다 힘쓰는 게 다 다르지. 자꾸 잡아 봐야 손에 익는다.', 'Your first {fish}, I hear. Every fish fights its own way. Keep at it and your hands will learn.'),
      ],
      big: [
        l('{size} {fish:을/를} 잡았다며. 대는 멀쩡하냐? 어디 상한 데 없나 한번 보자.', "A {size} {fish}, I hear. Is the rod all right? Let me see if anything's damaged.", HEFTY),
        l('{size} {fish:을/를} 잡았다지. 대를 잘 세웠나 보구나. 바닷물 묻은 대는 꼭 닦아 둬라.', 'A {size} {fish}, I hear. You must have held the rod up well. Always wipe the salt water off it.'),
      ],
      record: [
        l('저번보다 더 큰 {fish:을/를} 잡았다며. 이제 버틸 줄도 아는구나.', "A bigger {fish} than last time, I hear. So you've learned to hold on."),
        l('{cm}짜리 {fish:을/를} 잡았다지. 전에는 {from}였잖냐. 대는 그대론데 솜씨가 늘었구나.', "A {cm} {fish}, I hear. Wasn't the last one {from}? Same rod, better hands."),
      ],
    },
    warm: l('…이제 제법 낚시꾼 같다.', "...You're starting to look like a real angler."),
  },
  bae_nuri: {
    ear: 'first',
    lines: {
      first: [
        l('{fish} 처음 잡으셨다면서요? 낚으면 먹는다! 저녁에 드시는 거죠?', "You caught your first {fish}? Catch it, eat it! That's dinner, right?", FOOD),
        l('{fish:은/는} 저희 부원들도 아직 못 잡아 봤어요! 어떻게 먹는 게 제일 맛있어요?', "Nobody in our club has caught a {fish} yet! What's the best way to eat one?", FOOD),
        l('{fish} 잡으셨다면서요? 저희 부 노트에도 적어 둘게요! 부원들이 엄청 부러워해요.', "You caught a {fish}? I'm writing it in our club notebook! Everyone's so jealous."),
      ],
      big: [
        l('{size} {fish} 잡으셨다면서요! 사진 찍어 두셨어요? 부원들이 안 믿어요!', "You caught a {size} {fish}! Did you take a photo? The club won't believe me!"),
        l('{place}에서 {size} {fish:이/가} 나왔다고 학교에도 소문났어요! 그거 구워 드셨어요, 회로 드셨어요?', 'Even school heard about the {size} {fish} from {place}! Did you grill it or have it raw?', FOOD),
      ],
      record: [
        l('{fish} 신기록 세우셨다면서요! 이런 날은 맛있는 거 먹어야죠!', 'A new {fish} record! Days like this call for something good to eat!'),
        l('{fish} 기록 또 깨셨다면서요? 저희도 이제 {cm}가 목표예요!', "You broke your {fish} record again? {cm} is our club's goal now!"),
      ],
    },
    warm: l('다음엔 저희 부원들한테도 얘기해 주세요!', 'Tell the whole club about it next time!'),
  },
  baram: {
    ear: 'first',
    lines: {
      first: [
        l('{fish:을/를} 처음 잡았다지? 고기도 사람하고 같아서, 처음 본 날이 제일 오래 남는다네.', "Your first {fish}, I hear? Fish are like people. It's the first meeting that stays with you."),
        l('오는 길에 자네가 {fish:을/를} 잡았다는 얘기를 들었네. 바다가 자네를 반긴 모양일세.', 'I heard about your {fish} on the way here. The sea must be glad to have you.'),
      ],
      big: [
        l('{size} {fish:을/를} 잡았다고 들었네. 큰 놈은 꼭 바람이 바뀔 때 오더구먼.', 'I hear you caught a {size} {fish}. The big ones always seem to come when the wind turns.'),
        l('{place}에서 {size} {fish:을/를} 잡았다지? 다음 항구에 가면 자네 얘기부터 해야겠네.', "A {size} {fish} from {place}, I hear? You'll be the first thing I talk about at the next harbor."),
      ],
      record: [
        l('저번보다 더 큰 {fish:을/를} 잡았다지? 기다리다 보면 더 큰 놈이 오는 법이네.', 'A bigger {fish} than last time, I hear? Wait long enough and a bigger one comes along.'),
        l('{fish:이/가} 저번엔 {from}, 이번엔 {cm}라지? 자네 솜씨가 는 건지 바다가 후한 건지 모르겠구먼.', "Your {fish} went from {from} to {cm}? I can't tell if you got better or the sea got generous."),
      ],
    },
    warm: l('…자네 얘기를 듣고 있으면 먼 길도 금방이네.', '...With your stories, even a long road goes by quickly.'),
  },
};

/** 지나가는 사람의 말 — 머리 위 한 줄이라 짧게 */
export const STREET_NEWS_LINES: NewsLineSet = {
  first: [
    l('{place}에서 {fish:이/가} 나왔대.', 'Someone got a {fish} from {place}.'),
    l('여기서 {fish:을/를} 잡은 사람이 있대.', 'Somebody caught a {fish} here.'),
    l('여기서 {fish:이/가} 잡힌다고? 난 처음 들었어.', "You can catch {fish} here? First I've heard of it."),
    l('{when} 누가 {fish:을/를} 잡았다던데.', 'They say someone caught a {fish} {when}.'),
  ],
  big: [
    l('{place}에서 {size} {fish:이/가} 나왔대.', 'A {size} {fish} came up from {place}.'),
    l('{size} {fish:이래/래}. 들고 가는 걸 누가 봤다던데.', 'A {size} {fish}. Someone saw it being carried off.'),
    l('{when} {size} {fish:이/가} 나왔다며?', 'A {size} {fish} {when}, did you hear?'),
    l('요즘 {place}에 큰 {fish:이/가} 들어온대.', 'Big {fish} are coming in by {place}.'),
  ],
  record: [
    l('저 사람이 {fish} 기록 또 깼대.', 'That one there broke their {fish} record again.'),
    l('{fish} 잡던 그 사람 있잖아, 이번엔 {cm}래.', 'You know that {fish} angler? {cm} this time.'),
    l('{when} {fish} 기록이 또 바뀌었대.', 'The {fish} record fell again {when}.'),
    l('{fish} 얘기 들었어? 저번보다 더 큰 놈이래.', 'Heard about the {fish}? Bigger than the last one.'),
  ],
};
