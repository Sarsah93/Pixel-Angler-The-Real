/**
 * @file TownNewsLines.ts
 * @description 413 — 소식을 들은 사람의 말. 말투는 `.agents/STORY_SPEC_v4.md` §8-4 인물 표를 따른다.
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
        l('{fish:을/를} 처음 낚았다고? 신기하다고 들여다보지만 말고 얼음부터 채워 둬.', 'Your first {fish}, I hear? Stop gawking at it and get some ice in there.'),
        l('처음 보는 {fish:을/를} 낚았다며. 어떻게 먹는지 모르면 그냥 굽지 말고 물어보러 와.', "So you landed a {fish} for the first time. If you don't know how to eat it, don't just grill it. Come and ask.", FOOD),
      ],
      big: [
        l('{place}에서 {size} {fish:을/를} 올렸다며. 그거 끌어 올리느라 밥은 챙겨 먹었냐.', 'I hear you hauled up a {size} {fish} from {place}. Did you even eat, dragging that thing in?', HEFTY),
        l('{size} {fish:이/가} 어디 쉽게 올라온다더냐. 큰 놈일수록 피부터 빼야 살이 안 상한다.', "A {size} {fish} doesn't come up easy. The bigger they are, the sooner you bleed them, or the meat spoils."),
      ],
      record: [
        l('지난번보다 더 큰 {fish:을/를} 낚았다며. 자랑은 됐고, 손 안 다쳤으면 됐다.', 'A bigger {fish} than last time, they say. Never mind the bragging. As long as your hands are in one piece.'),
        l('네 {fish:이/가} 또 커졌다고 좌판마다 얘기하더라. 큰 놈 쫓다가 물에 빠지지나 마라.', "Every stall's talking about your {fish} getting bigger. Just don't fall in chasing the next one."),
      ],
    },
    warm: l('…배고프면 들렀다 가.', '...Stop by if you get hungry.'),
  },
  hyeonsu: {
    ear: 'record',
    lines: {
      first: [
        l('{fish:은/는} 처음이라며. 한 마리 낚고 안다고 하지 마, 세 마리는 낚아 봐야 알지.', "Your first {fish}, huh. Don't act like you know them after one. Takes three, at least."),
        l('{fish} 하나 낚았다고 소문이 여기까지 왔어. …나도 첫 마리 땐 좀 들떴지만.', "One {fish} and the whole harbor hears about it. ...I got a little excited over my first, too."),
      ],
      big: [
        l('{fish} {cm}라며. …줄자로 제대로 잰 거 맞지?', "{cm}, that {fish}. ...You did measure it properly, right?"),
        l('{place}에서 {size} {fish:을/를} 걸었다며. …그 물때에 나도 나갈 걸 그랬어.', 'You hooked a {size} {fish} from {place}. ...I should have been out on that tide.'),
      ],
      record: [
        l('{fish} 기록이 또 올랐다며. 어디서 낚았는지는 말하지 마. 내가 찾을 거야.', "Your {fish} record went up again. Don't tell me where. I'll find it myself."),
        l('그 {fish}, {from}에서 {cm}로 늘었다며. …운만은 아닌가 보네.', 'That {fish} of yours went from {from} to {cm}. ...Guess it isn\'t just luck.'),
      ],
    },
    warm: l('다음에 갈 땐 나도 불러.', 'Call me next time you go.'),
  },
  kang_ducheol: {
    ear: 'big',
    veiled: {
      first: [
        l('{fish:을/를} 처음 낚았다지? 부럽구먼. 이 늙은이는 이름도 다 못 외웠는데 말일세.', "Your first {fish}, was it? I envy you. This old man hasn't even got the names straight."),
        l('{fish:이라는/라는} 고기가 여기서도 나오나? 나는 낚는 건 고사하고 구경도 못 해 봤네.', "They have {fish} around here? Never mind catching one, I haven't so much as seen one."),
      ],
      big: [
        l('허허, 자네가 {size:을/를} 걸었다고? 나는 아직 이 매듭 하나를 못 묶고 있는데 말일세.', "Heh, you hooked a {size} fish? And here I am, still beaten by this one knot."),
        l('{size} {fish:이/가} 나왔다고 다들 그러더구먼. 그런 놈을 걸면 나는 손이 떨려서 대를 놓치고 말 걸세.', "Everyone's talking about a {size} {fish}. If I hooked one like that, my hands would shake so badly I'd drop the rod.", HEFTY),
      ],
      record: [
        l('지난번보다 큰 {fish:을/를} 낚았다고? 나는 넘을 기록이 없어서 편하구먼, 허허.', "A bigger {fish} than last time? I've no record to beat. Makes life easy, heh."),
        l('자네 {fish:은/는} 갈수록 크는구먼. 내 찌는 갈수록 가라앉기만 하는데 말일세.', 'Your {fish} keep getting bigger. My float just keeps getting lower.'),
      ],
    },
    lines: {
      first: [
        l('{fish:은/는} 처음이었다지? 첫 마리는 오래 남는 법일세. 물때를 적어 두게.', 'Your first {fish}, I hear. The first one stays with you. Write down the tide.'),
        l('{fish:을/를} 만났다고 들었네. 처음 보는 고기는 늘 하나씩 가르쳐 주고 가지.', 'So you met a {fish}. A fish you have never seen always teaches you one thing before it goes.'),
      ],
      big: [
        l('{place}에서 {size} {fish:이/가} 나왔다고 들었네. 그만한 놈이 붙는 걸 보니 바다가 아직 괜찮은 게지.', "I heard a {size} {fish} came up from {place}. If fish like that still come in, the sea is doing all right."),
        l('{size} {fish:을/를} 걸고도 서두르지 않았다지. 그게 제일 어려운 걸세.', "They say you hooked a {size} {fish} and didn't rush it. That is the hardest part."),
      ],
      record: [
        l('자네 {fish} 기록을 또 넘었다지. 크기보다 그 자리를 기억해 두게.', 'You beat your {fish} record again. Remember the spot, not the size.'),
        l('{from}에서 {cm}라. 서두르지 않고 오른 게 보기 좋구먼.', '{from} to {cm}. You got there without hurrying. I like that.'),
      ],
    },
    warm: l('…나중에 그 얘기 좀 천천히 들려주게.', '...Tell me the whole story sometime, slowly.'),
  },
  tak_mansu: {
    ear: 'big',
    lines: {
      first: [
        l('{fish:은/는} 처음 걸어 봤다며. 당기는 버릇은 손이 먼저 알어. 잊지 마라.', "First time you hooked a {fish}, they say. Your hands learn how it pulls before you do. Don't forget it."),
        l('새 고기를 걸었다며, {fish:이라고/라고}. 고기마다 대 세우는 게 다르다. 손으로 익혀라.', 'A new one for you, a {fish}. You hold the rod differently for every fish. Learn it with your hands.'),
      ],
      big: [
        l('{size} {fish:이라며/라며}. 그만한 놈을 걸고 대가 버텼으면 손이 는 거지. 대 좀 이리 줘 봐라.', 'A {size} {fish}, I hear. If the rod held through that, your hands have improved. Give me a look at it.', HEFTY),
        l('{size} {fish:이/가} 올라왔다지. 대를 제때 세웠으니 올라온 거다. 쓰고 나면 꼭 닦아 둬라.', 'A {size} {fish} came up, I hear. It came up because you raised the rod in time. Wipe it down when you are done.'),
      ],
      record: [
        l('{fish:이/가} 지난번보다 커졌다며. 고기가 큰 게 아니라 네가 버틴 거지.', "A bigger {fish} than last time. It isn't that the fish was big. You held on."),
        l('{cm}짜리 {fish:을/를} 걸었다지. 전에는 {from}였고. 대는 그대로인데 손이 늘었구나.', 'A {fish} of {cm}, and {from} before that. Same rod. Better hands.'),
      ],
    },
    warm: l('…줄 잡는 손이 이제 좀 볼 만하다.', '...The way you hold a line is almost worth watching now.'),
  },
  bae_nuri: {
    ear: 'first',
    lines: {
      first: [
        l('{fish} 처음 낚으셨다면서요? 낚으면 먹는다! 저녁은 그걸로 정해졌네요.', 'You caught your first {fish}? Catch it, eat it! Dinner is decided, then.', FOOD),
        l('{fish:은/는} 저희 부원들도 아직 못 낚아 봤어요! 어떻게 먹는 게 제일 맛있어요?', "Nobody in our club has caught a {fish} yet! What's the best way to eat one?", FOOD),
        l('{fish:을/를} 처음 낚으셨다면서요? 저희 부 노트에 적어 둘게요! 방파제에서 나온 고기가 하나 더 늘었어요.', "Your first {fish}? I'm writing it in our club notebook! One more fish on the breakwater list."),
      ],
      big: [
        l('{size} {fish:을/를} 낚으셨다면서요! 사진 찍어 두셨어요? 부원들이 안 믿어요!', "You caught a {size} {fish}! Did you take a photo? The club won't believe me!"),
        l('{place}에서 {size} {fish:이/가} 나왔다고 학교까지 소문났어요! 구워 먹어요, 회로 먹어요?', "Even school heard about a {size} {fish} from {place}! Grilled or raw?", FOOD),
      ],
      record: [
        l('{fish} 신기록이라면서요! {from}에서 {cm}면, 축하하는 의미로 먹는다!', 'A new {fish} record! From {from} to {cm}? We celebrate by eating!', FOOD),
        l('{fish} 기록을 또 넘으셨다면서요? 저희 부 목표가 방금 {cm}로 바뀌었어요!', 'You beat your {fish} record again? Our club goal just changed to {cm}!'),
      ],
    },
    warm: l('다음엔 저희 부원들한테도 얘기해 주세요!', 'Tell the whole club about it next time!'),
  },
  baram: {
    ear: 'first',
    lines: {
      first: [
        l('{fish:을/를} 처음 만났다지. 고기도 사람처럼, 처음 본 날이 제일 또렷한 법이네.', "You met your first {fish}. Fish are like people. The first day is the one you see clearest."),
        l('길에서 자네 {fish} 얘기를 먼저 들었네. 반가운 손님을 만났구먼.', 'I heard about your {fish} on the road before I got here. A welcome guest, that one.'),
      ],
      big: [
        l('{size} {fish:이/가} 자네한테 왔다고 들었네. 큰 놈은 바람이 바뀔 때 오지.', 'I hear a {size} {fish} came to you. The big ones come when the wind turns.'),
        l('{place}에서 {size} {fish:을/를} 보았다지. 다음 항구에 가면 내가 먼저 얘기하게 되겠네.', "You saw a {size} {fish} from {place}. I'll be the one telling it at the next harbor."),
      ],
      record: [
        l('{fish:이/가} 지난번보다 컸다지. 물은 같은 자리로 안 돌아와도 고기는 더 커서 온다네.', "A bigger {fish} than the last. The same water never comes back, but the fish come back larger."),
        l('{from}에서 {cm}라. 자네가 는 건지 바다가 후해진 건지, 둘 다겠지.', '{from} to {cm}. Did you improve, or did the sea grow generous? Both, I suppose.'),
      ],
    },
    warm: l('…자네 얘기를 들으면 길이 좀 짧아지네.', '...Your stories make the road a little shorter.'),
  },
};

/** 지나가는 사람의 말 — 머리 위 한 줄이라 짧게 */
export const STREET_NEWS_LINES: NewsLineSet = {
  first: [
    l('{place}에서 {fish:이/가} 나왔대.', 'Someone got a {fish} from {place}.'),
    l('여기서 {fish:을/를} 낚은 사람이 있대.', 'Somebody caught a {fish} here.'),
    l('{fish} 낚는 거 봤어? 나는 처음 들었어.', "Did you see that {fish}? First I've heard of one."),
    l('{when} {fish:이/가} 올라왔다던데.', 'They say a {fish} came up {when}.'),
  ],
  big: [
    l('{place}에서 {size} {fish:이/가} 나왔대.', 'A {size} {fish} came up from {place}.'),
    l('{size} {fish:이래/래}. 들어 올리는 걸 누가 봤다던데.', 'A {size} {fish}. Someone watched it come up.'),
    l('{when} {size} {fish:이/가} 올라왔다며?', 'A {size} {fish} {when}, did you hear?'),
    l('요즘 {place}에 큰 {fish:이/가} 붙는대.', 'Big {fish} are coming in by {place}.'),
  ],
  record: [
    l('저 사람, {fish} 기록을 또 깼대.', 'That one there broke their {fish} record again.'),
    l('{fish} 낚던 그 사람, 이번엔 {cm}래.', "That {fish} angler? {cm} this time."),
    l('{when} {fish} 기록이 바뀌었대.', 'A {fish} record fell {when}.'),
    l('{fish} 얘기 들었어? 지난번보다 더 크대.', 'Heard about the {fish}? Bigger than the last.'),
  ],
};
