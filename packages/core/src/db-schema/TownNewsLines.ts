/**
 * @file TownNewsLines.ts
 * @description 413 — 소식을 들은 사람의 말. 말투는 `.agents/STORY_SPEC_v4.md` §8-4 인물 표를 따른다.
 *
 * 414 — 사용자 「그 누구도 이런 화법을 쓰지 않음」으로 전부 다시 썼다. 기준: 실제로 입에서 나오는 말인가 — 소식은 「잡았다며? · 잡았다지?」로 꺼내고,
 * 뒤에는 걱정 · 잔소리 · 부러움 한마디만 잇는다. 「고기가 커졌다 · 기록이 올랐다 · 고기를 만났다」처럼 글로만 되는 말은 쓰지 않는다.
 *
 * 빈칸: {fish} 어종 · {size} 「7짜」 · {cm} 「72cm」 · {from} 옛 기록 · {place} 「방파제」 · {when} 「어제」.
 * 조사는 빈칸에 붙여 쓴다 — `{fish:을/를}`(앞 = 받침 있을 때). 영어의 a {size}는 「a 72 cm · an 84 cm」.
 *
 * 413(2) — 고기 소식에 놓아준 큰 고기를, 고기 없는 소식 셋(공동작업 · 꽝 친 날 · 오랜만에 온 날)을 더했다. 고기 없는 소식은 {when}만 쓴다.
 * 오세찬은 처음 잡은 어종을 듣고 부탁을 꺼내는 사람이라 일곱째 목소리로 들어온다.
 */

export type FishNewsKind = 'first' | 'big' | 'record' | 'released';
export type DeedNewsKind = 'handwork' | 'blank' | 'longtime';
export type NewsKind = FishNewsKind | DeedNewsKind;
/** 지나가는 사람도 아는 소식 — 꽝 친 날 · 오랜만은 아는 사람끼리만 하는 말이다 */
export type StreetNewsKind = Exclude<NewsKind, 'blank' | 'longtime'>;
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
  ear: readonly NewsKind[];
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
    ear: ['big'],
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
      released: [
        l('그 큰 {fish:을/를} 놓아줬다며? 아이고, 아까워라. …그래도 잘했다.', 'You let that big {fish} go? What a waste. ...Still, you did right.'),
        l('{size} {fish:을/를} 그냥 보내 줬다며? 너도 참. 저녁거리는 따로 있는 거냐.', "You let a {size} {fish} go, just like that? Honestly. You do have something else for dinner, don't you?"),
      ],
      handwork: [
        l('공동작업에서 일을 그렇게 잘했다며? 계장이 칭찬을 다 하더라.', 'You did that well at the community work? Even the chief had something nice to say.'),
        l('너 일하는 손이 야무지다고들 하더라. 허리는 괜찮냐.', "Everyone says you're good with your hands. How's your back holding up?"),
      ],
      blank: [
        l('{when} 한 마리도 못 잡았다며? 그런 날도 있는 거지. 밥은 먹었냐.', 'Not a single fish {when}? Happens to everyone. Have you eaten?'),
        l('{when} 빈손으로 왔다며? 괜찮다. 바다가 맨날 내주는 데냐, 어디.', "Came back with nothing {when}? That's all right. The sea doesn't hand it out every day."),
      ],
      longtime: [
        l('이게 누구여. 하도 안 보여서 어디 아픈가 했다.', "Well, look who it is. You were gone so long I thought you'd fallen ill."),
        l('얼굴 잊어버리겠다. 그동안 어디서 뭘 하고 다녔냐.', 'I was about to forget your face. Where have you been all this time?'),
      ],
    },
    warm: l('…배고프면 들렀다 가.', '...Stop by if you get hungry.'),
  },
  hyeonsu: {
    ear: ['record'],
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
      released: [
        l('{cm}짜리 {fish:을/를} 놓아줬다며? …나 같으면 사진이라도 찍어 뒀을 거야.', "You let a {cm} {fish} go? ...I'd have taken a photo, at least."),
        l('{size} {fish:을/를} 그냥 보냈다고? 너도 참 별나.', "You just let a {size} {fish} go? You're a strange one."),
      ],
      handwork: [
        l('공동작업 잘했다며? 우리 할아버지가 웬일로 남 칭찬을 다 하시던데.', 'Heard you did well at the community work. My grandfather actually praised someone, for once.'),
        l('너 일 잘한다고 들었어. …낚시는 내가 더 잘하지만.', "Heard you're a good worker. ...I'm still the better angler, though."),
      ],
      blank: [
        l('{when} 한 마리도 못 잡았다며? …나도 그런 날 많아. 말을 안 할 뿐이지.', "Didn't catch a thing {when}? ...I get plenty of days like that. I just don't mention them."),
        l('{when} 꽝 쳤다며? 놀리려는 거 아니야. 그런 날은 누가 가도 안 나와.', "Got skunked {when}? I'm not teasing. Some days nobody gets anything."),
      ],
      longtime: [
        l('오랜만이네. 낚시 그만둔 줄 알았어.', "Long time. I thought you'd quit fishing."),
        l('어, 왔어? 안 보이길래 딴 데서 잡고 있나 했지.', "Oh, you're back? I figured you were off fishing somewhere else."),
      ],
    },
    warm: l('다음에 갈 땐 나도 불러.', 'Call me next time you go.'),
  },
  kang_ducheol: {
    ear: ['big'],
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
      released: [
        l('그 큰 {fish:을/를} 도로 놓아줬다고? 나는 한 마리만 잡혀도 동네방네 자랑할 걸세, 허허.', "You put that big {fish} back? If I caught even one, I'd tell the whole town, heh."),
        l('{size:을/를} 잡고도 놓아줬다지? 그거 아무나 못 하는 일일세.', 'You caught a {size} fish and still let it go? Not everyone can do that.'),
      ],
      handwork: [
        l('공동작업에서 일을 참 잘했다더구먼. 이 늙은이는 장갑 끼는 데만 한참 걸린다네.', 'They say you did fine work out there. It takes this old man forever just to get his gloves on.'),
        l('자네 일 잘한다는 얘기가 여기까지 들리더구먼. 젊어서 좋겠네.', 'I heard what a good worker you are, even over here. Must be nice to be young.'),
      ],
      blank: [
        l('{when} 한 마리도 못 잡았다고? 반갑구먼. 나는 매일 그렇다네, 허허.', "Not a single fish {when}? Welcome to the club. That's every day for me, heh."),
        l('{when} 빈손이었다지? 너무 상심 말게. 나는 여태 빈손일세.', "Empty-handed {when}? Don't take it too hard. I've been empty-handed all along."),
      ],
      longtime: [
        l('오랜만일세. 자네가 안 보여서 매듭 물어볼 사람이 없었네.', "It's been a while. With you gone, I had nobody to ask about knots."),
        l('이게 얼마 만인가. 나는 아직도 여기서 이러고 있다네, 허허.', "How long has it been? As you can see, I'm still here doing the same thing, heh."),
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
      released: [
        l('{size} {fish:을/를} 놓아줬다고 들었네. 고맙네. 그런 놈이 알을 낳아야 내년에도 잡을 게 있네.', "I heard you let a {size} {fish} go. Thank you. Fish like that have to spawn if there's to be a next year."),
        l('그 큰 {fish:을/를} 보내 줬다지? 쉽지 않은 일인데 잘했네.', 'You let that big {fish} go, I hear? Not an easy thing. Well done.'),
      ],
      handwork: [
        l('공동작업 얘기 들었네. 계장이 사람 하나 잘 들였다고 하더구먼.', 'I heard about the community work. The chief says he took on a good one.'),
        l('자네 일 잘한다는 얘기가 조합까지 들리더구먼. 몸도 챙겨 가면서 하게.', 'Word of your work has reached the co-op. Look after yourself, too.'),
      ],
      blank: [
        l('{when} 한 마리도 못 잡았다지? 평생 낚시한 사람도 그런 날이 있네.', "Not a single fish {when}? Even people who've fished all their lives have days like that."),
        l('{when} 빈손이었다고 들었네. 오늘은 좀 쉬었다 하게.', 'I heard you came back with nothing {when}. Take it easy today.'),
      ],
      longtime: [
        l('오랜만일세. 안 보여서 걱정했네.', "It's been a while. I was starting to worry."),
        l('이게 얼마 만인가. 그동안 별일 없었나?', 'How long has it been? Everything all right with you?'),
      ],
    },
    warm: l('…나중에 그 얘기 좀 자세히 들려주게.', '...Tell me all about it sometime.'),
  },
  tak_mansu: {
    ear: ['big'],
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
      released: [
        l('그 큰 {fish:을/를} 놓아줬다며. 손맛 봤으면 됐지. 잘했다.', "You let that big {fish} go, I hear. You felt it on the line, and that's enough. Good."),
        l('{size} {fish:을/를} 도로 보냈다지. 욕심 안 부리는 것도 솜씨다.', 'Sent a {size} {fish} back, did you. Not being greedy is a skill, too.'),
      ],
      handwork: [
        l('공동작업에서 일 잘했다며. 손이 야무지니 뭘 시켜도 하겠구나.', 'Did well at the community work, I hear. With hands like yours, you could do anything.'),
        l('일 잘했다는 소리 들었다. 손 안 다치게 장갑은 꼭 껴라.', "I heard you did good work. Always wear gloves, so you don't hurt your hands."),
      ],
      blank: [
        l('{when} 한 마리도 못 잡았다며. 괜찮다. 대만 안 부러졌으면 됐다.', "Nothing {when}, I hear. That's fine. As long as the rod isn't broken."),
        l('{when} 꽝 쳤다며. 나도 젊을 때 숱하게 그랬다.', 'Got skunked {when}, I hear. Happened to me plenty when I was young.'),
      ],
      longtime: [
        l('오랜만이구나. 대는 어디 처박아 두진 않았지?', "It's been a while. You haven't shoved that rod in a corner somewhere, have you?"),
        l('한참 안 보이더니 왔구나. 어디 아팠던 건 아니지?', "Haven't seen you in ages. You weren't ill, were you?"),
      ],
    },
    warm: l('…이제 제법 낚시꾼 같다.', "...You're starting to look like a real angler."),
  },
  bae_nuri: {
    ear: ['first'],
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
      released: [
        l('{size} {fish} 놓아주셨다면서요? 저 같으면 벌써 구웠어요!', "You let a {size} {fish} go? I'd have had it on the grill already!", FOOD),
        l('그 큰 {fish:을/를} 놓아주셨다면서요? 부원들이 멋있대요!', "You let that big {fish} go? The whole club thinks that's so cool!"),
      ],
      handwork: [
        l('공동작업 엄청 잘하셨다면서요? 저희 부실 청소할 때도 와 주시면 안 돼요?', 'You were amazing at the community work? Could you come when we clean our clubroom, too?'),
        l('일 잘하신다고 소문났어요! 끝나고 맛있는 거 드셨어요?', "Everyone's saying what a great worker you are! Did you get something good to eat after?"),
      ],
      blank: [
        l('{when} 한 마리도 못 잡으셨어요? 괜찮아요, 저희는 일주일 내내 못 잡은 적도 있어요!', "Nothing at all {when}? It's okay, our club once went a whole week without a fish!"),
        l('{when} 꽝이셨다면서요? 저희 부는 그런 날 라면 먹어요!', "You got skunked {when}? In our club, that means it's ramyeon night!"),
      ],
      longtime: [
        l('우와, 오랜만이에요! 어디 다녀오셨어요?', "Wow, it's been so long! Where have you been?"),
        l('한참 안 보이셔서 이사 가신 줄 알았어요!', "You were gone so long I thought you'd moved away!"),
      ],
    },
    warm: l('다음엔 저희 부원들한테도 얘기해 주세요!', 'Tell the whole club about it next time!'),
  },
  baram: {
    ear: ['released', 'first'],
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
      released: [
        l('그 큰 놈을 도로 보내 줬다고 들었네. 더 커서 돌아오면 그때 또 만나면 되지.', 'I hear you sent that big one back. If it returns even bigger, you can meet again then.'),
        l('{size} {fish:을/를} 놓아줬다지? 잡은 얘기보다 놓아준 얘기가 더 멀리 가더구먼.', 'You let a {size} {fish} go, I hear? Those stories travel farther than the ones about catching.'),
      ],
      handwork: [
        l('공동작업에서 일을 잘했다지? 어느 항구를 가도 일손 좋은 사람은 반긴다네.', 'Did good work out there, I hear? Every harbor welcomes a good pair of hands.'),
        l('다들 자네 일 잘한다고 칭찬하더구먼. 어디 가서 굶지는 않겠네.', "Everyone's praising your work. You'll never go hungry, wherever you end up."),
      ],
      blank: [
        l('{when} 한 마리도 못 잡았다지? 나도 그런 날엔 바람이나 쐬다 온다네.', 'Nothing {when}, I hear? On days like that I just enjoy the breeze and head back.'),
        l('{when} 빈손이었다고 들었네. 안 잡히는 날도 있어야 또 나가고 싶어지는 법이네.', "I hear you came back with nothing {when}. It's the empty days that make you want to go out again."),
      ],
      longtime: [
        l('오랜만일세. 그동안 어느 바다에 있었나?', "It's been a while. What sea have you been on?"),
        l('이게 얼마 만인가. 자네나 나나 떠돌아다니기는 매한가지구먼.', "How long has it been? You're as much of a wanderer as I am."),
      ],
    },
    warm: l('…자네 얘기를 듣고 있으면 먼 길도 금방이네.', '...With your stories, even a long road goes by quickly.'),
  },
  oh_sechan: {
    ear: ['first', 'released'],
    lines: {
      first: [
        l('{fish} 처음 잡으셨다면서요? 어디서 잡혔는지 저도 적어 둘게요.', "Your first {fish}, I hear? I'll make a note of where it was caught."),
        l('{fish:을/를} 잡으셨다고 들었어요. 크기는 재 두셨어요?', 'I heard you caught a {fish}. Did you measure it?'),
      ],
      big: [
        l('{cm}짜리 {fish:이/가} 나왔다면서요? 제 기록지에도 적어 둘게요.', "A {cm} {fish}, I hear? I'll put that on my sheet, too."),
        l('{size} {fish:을/를} 잡으셨다고 들었어요. 재는 건 제대로 하셨죠?', 'I heard you caught a {size} {fish}. You measured it properly, right?'),
      ],
      record: [
        l('저번보다 더 큰 {fish:을/를} 잡으셨다면서요? 크기를 적어 두는 분이 드문데, 고마워요.', 'A bigger {fish} than last time, I hear? Hardly anyone writes the size down. Thank you.'),
        l('{fish:이/가} 저번엔 {from}, 이번엔 {cm}라면서요? 둘 다 적어 둘게요.', "Your {fish} went from {from} to {cm}? I'll write both down."),
      ],
      released: [
        l('{size} {fish:을/를} 놓아주셨다면서요? 큰 놈일수록 알을 많이 낳아요. 잘하셨어요.', 'You let a {size} {fish} go? The bigger they are, the more eggs they lay. Well done.'),
        l('그 큰 {fish:을/를} 놓아주셨다고 들었어요. 그런 분 많지 않아요.', 'I heard you let that big {fish} go. Not many people do that.'),
      ],
      handwork: [
        l('공동작업 잘하셨다면서요? 장갑은 두 겹으로 끼세요.', 'You did well at the community work? Wear two layers of gloves.'),
        l('일 잘하신다고 들었어요. 이쪽도 일손이 늘 모자라요.', "I heard you're a good worker. We're always short of hands over here, too."),
      ],
      blank: [
        l('{when} 한 마리도 못 잡으셨어요? 저는 그런 날도 적어 둬요. 그것도 기록이거든요.', 'Nothing {when}? I write those days down, too. They count as data.'),
        l('{when} 빈손이셨다면서요? 저도 종일 세러 다녔는데 적을 게 없는 날이 있어요.', "Empty-handed {when}, I hear? Some days I'm out counting till dark and have nothing to write."),
      ],
      longtime: [
        l('오랜만이네요. 그동안 여긴 별일 없었어요.', "It's been a while. Nothing much has happened here."),
        l('한참 안 보이셨네요. 잘 지내셨죠?', "I haven't seen you in a long time. You've been well, I hope?"),
      ],
    },
    warm: l('…다음에 또 알려 주세요.', '...Let me know next time, too.'),
  },
};

/** 지나가는 사람의 말 — 머리 위 한 줄이라 짧게 */
export const STREET_NEWS_LINES: Readonly<Record<StreetNewsKind, readonly NewsLine[]>> = {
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
  released: [
    l('{size} {fish:을/를} 놓아준 사람이 있대.', 'Somebody let a {size} {fish} go.'),
    l('그 큰 {fish:을/를} 그냥 보내 줬다며?', 'They just let that big {fish} go?'),
    l('{place}에서 {size} {fish:을/를} 잡고도 놓아줬대.', 'Caught a {size} {fish} from {place} and let it go.'),
  ],
  handwork: [
    l('저 사람이 공동작업을 그렇게 잘한대.', "They say that one's great at the community work."),
    l('어촌계에 일 잘하는 사람이 왔대.', 'The co-op got a good worker, I hear.'),
  ],
};
