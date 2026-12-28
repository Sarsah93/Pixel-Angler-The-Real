/**
 * @file en_livewell.ts
 * @description 410차 — 살림통(바칸) · 망태기 살림망 · 통발에 맡기기 영문. 창 · 가방 메뉴 · 가게 · 떠오르는 말 · 도움말.
 */

type Tr = (s: string) => string;
type Rule = [RegExp, (m: RegExpExecArray, tr: Tr) => string];

export const EN_LIVEWELL: Record<string, string> = {
  '살림통': 'Live well', '살림망': 'Keep net', '물 채우기': 'Fill', '물 갈기': 'New water', '기포기': 'Aerator', '뚜껑': 'Lid', '물 버리기': 'Pour out',
  '들어 올리기': 'Lift', '물에 내리기': 'Lower', '줄 내리기': 'Let out rope', '거두기': 'Pack up',
  '가방으로': 'To bag', '쿨러로': 'To cooler', '살림통으로': 'To live well', '살림망으로': 'To keep net', '자세히': 'Details', '버리기': 'Discard', '도로 넣기': 'Put back',
  '살림통에 넣기': 'Into the live well', '살림망에 넣기': 'Into the keep net', '쿨러에 넣기': 'Into the cooler', '살림통 열기': 'Open live well', '물에 담그기': 'Lower into the water', '살림망 보기': 'Look in the keep net', '[F] 살림망 보기': '[F] Look in the keep net',
  '살림통에 넣었다': 'Put in the live well', '살림망에 넣었다': 'Put in the keep net', '쿨러에 넣었다': 'Put in the cooler',
  '두레박이 없다': 'No bucket', '물가에서 뜬다': 'Only by the sea', '빠져나갔다': 'It slipped away', '먹물을 뿜었다': 'It inked', '바다에 버렸다': 'Thrown into the sea', '그림을 그릴 수 없다': 'Cannot draw the view',
  '안에 든 것부터 꺼낸다': 'Take the catch out first', '가방이 가득 찼다': 'Bag is full', '쿨러가 가득 찼다': 'Cooler is full', '쿨러가 없다': 'No cooler', '밑밥 통이 없다': 'No chum tub',
  '물부터 채워야 한다': 'Fill it with water first', '더 들어갈 자리가 없다': 'No more room', '너무 길어 들어가지 않는다': 'Too long to fit', '들어가지 않는다': 'It does not fit', '너무 무겁다': 'Too heavy', '살아 있는 것만 넣는다': 'Live catch only',
  '살림통 고기가 물낯에서 헐떡인다': 'Fish are gasping at the surface of the live well',
  '이미 담가 둔 살림망이 있다': 'A keep net is already out', '물가에 바짝 서야 한다': 'Stand right at the water', '물에 담가 둔 살림망부터 거둔다': 'Pack up the keep net first',
  '미끼 없이': 'No bait', '얼음 없음 — 상온과 똑같이 상한다': 'No ice — spoils as at room temperature', '비울 얼음이 없습니다': 'No ice to empty', '통에 담긴 것이 있습니다 — 먼저 비우세요': 'Something is still inside — empty it first',
  '비늘': 'Scales', '그물에 많이 벗겨졌다': 'Badly scraped by the net', '그물에 쓸렸다': 'Scraped by the net', '상온 · 쿨러 얼음은 늦추고 살림통은 산 채로': 'Room temp · ice slows it, a live well keeps it alive',
  // 가이드
  '물부터 채우기': 'Water first', '숨쉴 산소\n바닥나면 물 갈기': 'Oxygen to breathe\nRunning out? New water', '물 온도\n볕에 두면 데워진다': 'Water temperature\nWarms up in the sun', '고기마다 남은 기운': 'How lively each one is', '눌러서 집기': 'Click to pick up',
  '파도가 치면\n그물에 쓸린다': 'In waves\nthe net scrapes them', '떠나기 전에 거두기': 'Pack up before leaving', '얼음\n차갑게 둔다': 'Ice\nkeeps it cold',
  // 가게
  '망태기 살림망': 'Keep Net', '뜸 달린 살림망': 'Floating Keep Net',
  '윗테의 뜸이 물낯에 떠서 물이 들고 빠져도 늘 같은 깊이로 잠긴다. 대신 파도를 그대로 타고, 망태기보다 조금 덜 들어간다.': 'Floats on its rim hold it at the surface, so it stays at the same depth whatever the tide does. It rides every wave, though, and holds a little less than the plain keep net.',
  '매단 통발': 'Hung trap', '통발로': 'To trap', '통발에 넣기': 'Into the trap', '통발에 넣었다': 'Put in the trap', '발치에 매달기': 'Hang at your feet', '[F] 매단 통발 보기': '[F] Look in the hung trap',
  '물이 빠져 살림망이 드러났다': 'The tide has dropped and the keep net is showing', '입구를 졸라매\n새 나가지 않는다': 'Mouths tied shut\nnothing slips out', '휴대용 기포기': 'Portable Aerator',
  '물에 담가 잡은 것을 산 채로 둔다. 한 자리에서 낚시하는 동안 쓴다. 파도가 높으면 그물에 쓸린다.': 'Hangs in the water and keeps your catch alive while you fish one spot. High waves scrape the fish against the mesh.',
  '살림통 물에 공기를 넣는다. 켜 두면 고기가 오래 버틴다.': 'Pushes air into the live well. Fish last much longer with it on.',
  '바닷물을 채우면 잡은 것이 산다. 20리터라 1킬로쯤이 알맞다. 밑밥을 개는 통으로도 쓴다.': 'Fill it with seawater and your catch stays alive. It holds 20 litres, right for about a kilo. Also a tub for mixing chum.',
  '물가에서 바닷물을 떠 살림통을 채우고 간다.': 'Scoops seawater at the shore to fill and refresh the live well.',
  '잡은 것을 아홉 마리까지 얼음에 재워 둔다. 밑밥도 여기서 갠다.': 'Keeps up to nine catches on ice. You can mix chum in it too.',
  // 도움말
  '얼음이 시계를 늦춘다': 'Ice slows the clock', '쿨러 — ① 얼음 · 남은 시간 ② 어창 아홉 칸 ③ 얼음 넣기 · 비우기': 'Cooler — ① Ice · time left ② Nine slots ③ Add Ice · Empty',
  '쿨러(B)는 9마리까지 담습니다. 비어 있으면 가방처럼 상온으로 상합니다. 대용량 각얼음 1개를 넣으면 1시간은 활어로, 그 뒤로는 「신선」에서 멈췄다가 2시간이 지나면 모두 「해동」이 됩니다. 산 채로 오래 두려면 살림통을 씁니다.':
    'The Cooler (B) holds up to 9 fish. Without ice they spoil at room temperature just as in the bag. One Bulk Ice Cubes keeps them Live for 1 hour, then holds them at "Fresh"; after 2 hours everything becomes "Thawed". To keep fish alive longer, use the live well.',
  '녹은 얼음은 [비우기]로 버리고 새로 넣습니다. 우클릭하면 상세보기 · 가방이나 살림통으로 넣기 · 방생하기가 뜨고, 창 밖으로 끌면 가방으로 옮겨집니다. 담긴 것이 있는 쿨러는 버릴 수 없습니다.':
    'Tip out melted ice with [Empty] and add new. Right-click for Details · move to the bag or live well · Release, or drag a fish out of the window to move it to the bag. A Cooler with anything in it cannot be discarded.',
  '살림통 — 바닷물에 산 채로': 'Live well — alive in seawater', '숨쉴 산소': 'Oxygen to breathe', '살림통 — ① 산소 · 물 온도 ② 물속 ③ 고기마다 남은 기운 ④ 물 갈기 · 기포기 · 뚜껑': 'Live well — ① Oxygen · water temperature ② In the water ③ How lively each one is ④ New water · Aerator · Lid',
  '살림 바칸을 가졌으면 B(쿨러가 있으면 한 번 더), 1인칭에서는 V로 엽니다. 물가에서 두레박으로 물을 채우면 잡은 것을 아홉 마리, 4kg까지 산 채로 둡니다. 채운 물은 짐 무게에 10kg으로 칩니다.':
    'With a live bucket, press B (once more if you also carry a cooler), or V in first person. Fill it with your bucket at the shore and it keeps up to nine catches, 4 kg in all, alive. The water counts as 10 kg of load.',
  '고기는 물에 녹은 산소를 씁니다. 기포기 없이 1kg을 넣으면 30분쯤 뒤 숨이 가빠져 물낯에서 헐떡이니 그때 물을 갈거나 휴대용 기포기를 켭니다. 전갱이 · 고등어처럼 쉬지 않고 헤엄치는 고기가 먼저 쓰러집니다.':
    'Fish use the oxygen in the water. Without an aerator, 1 kg of fish is gasping at the surface in about 30 minutes — change the water or switch on a Portable Aerator. Restless swimmers such as horse mackerel and mackerel go down first.',
  '볕에 두면 물이 데워집니다. 뚜껑을 덮으면 덜 데워지고 문어도 못 나옵니다. 문어는 게를 잡아먹고, 오징어는 놀라면 먹물을 뿜어 물을 흐립니다. 게임을 꺼 둔 동안은 시간이 흐르지 않습니다.':
    'Water warms up in the sun. The lid slows that and keeps an octopus from climbing out. An octopus eats crabs, and a frightened squid clouds the water with ink. No time passes while the game is closed.',
  '기운이 많이 빠진 것은 꺼내면 활어가 아니라 「신선」이 됩니다. 죽은 것을 그대로 두면 물이 상합니다.': 'A badly weakened fish comes out "Fresh" instead of Live. Leaving dead fish in fouls the water.',
  '살림망과 통발 살림': 'Keep net and keeping fish in a trap',
  '망태기 살림망은 물가에서 가방 우클릭 [물에 담그기]로 담급니다. 열두 마리까지 들어가고 바닷물이 드나들어 산소 걱정이 없습니다. 파도가 높으면 그물에 쓸려 비늘이 벗겨지고, 많이 벗겨진 고기는 값이 내립니다. 안벽이나 갯바위에 묶으면 벽에 부딪혀 더 쓸리고, 물이 빠진 만큼 위가 드러나니 [줄 내리기]로 다시 맞춥니다. 부잔교에 묶으면 덜 쓸리고 깊이도 그대로입니다. 하나만 담글 수 있고, 다른 지역으로 떠나기 전에 거둡니다.':
    'Hang the Keep Net at the shore with [Lower into the water] in the bag\'s right-click menu. It takes up to twelve, and seawater flows through, so oxygen is no worry. In high waves the mesh scrapes off scales, and badly scraped fish sell for less. Tied to a quay wall or rocks it knocks against them and scrapes more, and the top is left dry as the tide drops, so reset it with [Let out rope]. Tied to a floating pontoon it scrapes less and stays at the same depth. You can put out only one, and you pack it up before leaving the region.',
  '뜸 달린 살림망은 물낯에 떠 있어 물때와 상관없이 같은 깊이로 잠깁니다. 파도를 그대로 타서 망태기보다 더 쓸리고, 열 마리까지 들어갑니다. 어류 그물 통발에도 산 것을 맡길 수 있습니다. 통발 놓기 창에서 「미끼 없이」를 고르고 살림통이나 살림망의 고기를 고르면, 두 입구를 끈으로 졸라매 발치에 매답니다. 곁에서는 [F]로 언제든 속을 보고 꺼낼 수 있고, 자리를 떠나도 그대로 남습니다.':
    'The Floating Keep Net rides at the surface, so it stays at the same depth whatever the tide. It takes every wave, scrapes more than the plain net, and holds up to ten. A fish net trap can keep live catch too. Choose "No bait" in the Set Trap window and pick fish from the live well or keep net, and both mouths are tied shut and the trap is hung at your feet. Nearby, press [F] to look in or take fish out. It stays there when you leave.',
  '쿨러 칸': 'Cooler slot', '허리 벨트 — 어창 3×3 (상세 / 가방으로 / 놓아주기 / 여러 마리 고르기)': 'On the belt — fish box 3×3 (details / to bag / release / select several)', '살림통 — 바닷물에 산 채로 둔 고기 (살림 바칸을 가졌을 때)': 'Live well — fish kept alive in seawater (when you carry a live bucket)',
  '기록지 — 살림통에 넣기 · 쿨러에 넣기 · 가방에 넣기 · 놓아주기 · 집으로 보내기(할 수 있는 것만)': 'Record card — live well · cooler · bag · release · send home (whatever is possible)',
  '사진 오른쪽에서 쿨러에 넣기 · 가방에 넣기 · 놓아주기(살림통에 물이 있으면 살림통에 넣기, 큰 고기는 집으로 보내기도)를 숫자 키나 클릭으로 고릅니다. 고르면 그 자리에 결과가 적히고 SPACE로 필드로 돌아갑니다.':
    'To the right of the photo, choose with a number key or a click: into the cooler, into the bag or release (also the live well when it holds water, and send home for big fish). The result is written there, and SPACE returns you to the field.',
  // ── 412 활어 수조 ──
  // 414 — 칸막이 · 자유 시점 · 지붕 뒤 설치
  '칸막이 빼기': 'Remove divider', '칸막이 끼우기': 'Insert divider', '칸막이를 빼야 들어간다': 'Fits only without the divider',
  '칸막이에 걸리는 긴 고기가 있다': 'A long fish is in the way', '함께 두면 다치는 사이가 있다': 'Some of them would hurt each other', '큰 고기는\n칸막이를 빼고': 'For big fish,\nremove the divider',
  '끌어서 둘러보기': 'Drag to look around', '방향키로 다가가기': 'Arrow keys to move closer', '지붕에 가려 보이지 않는 자리다': 'The roof would hide it there',
  '활어 수조': 'Live Fish Tank', '산 고기': 'Live fish', '가진 것 가운데 산 고기가 없다': 'You have no live fish', '건너편으로': 'Other side', '전기료 내기': 'Pay power bill', '불이 들어왔다': 'The light is back on',
  '전기가 끊겨 새로 넣을 수 없다': 'No power — nothing new can go in', '너무 지쳐 옮기면 죽는다': 'Too weak to move', '자리가 없다': 'No room', '무게가 넘친다': 'Over the weight limit', '함께 두면 다치는 사이다': 'These two would hurt each other', '첫 밤에 죽을 수 있다': 'May die on the first night',
  '남의 집 수조다': 'Someone else\'s tank', '안에 든 고기부터 꺼낸다': 'Take the fish out first', '전기가 끊겨 수조가 멈췄다': 'The tank stopped — no power',
  '눌러서 넣기': 'Click to put in', '잠을 자면\n여기도 하루가 간다': 'When you sleep\na day passes here too', '잠을 자면 하루': 'A day per sleep',
  '활어 수조 전기료': 'Live fish tank electricity',
  '집 마당에 놓는 횟집 수조. 여과기와 냉각기가 물을 14℃로 맞춰 산 고기를 오래 살려 둔다. 칸막이 양쪽에 여섯 마리씩 들어가고 전기료가 든다.': 'A sashimi-house tank for your yard. A filter and chiller hold the water at 14℃ and keep live fish going for a long time. Six fish on each side of the divider. Uses electricity.',
  '활어 수조 — 산 고기를 오래': 'Live Fish Tank — keep fish alive for long', '활어 수조 — ① 물속 ② 양쪽 여섯 칸 · 남은 기운 ③ 넣을 수 있는 산 고기': 'Live Fish Tank — ① In the water ② Six slots a side · how lively ③ Live fish you can put in',
  '활어 수조는 수산물 직판장에서 240,000원에 팝니다. 가방 우클릭 [설치하기]로 집 마당에 놓고 [F]로 엽니다. 한 집에 두 대까지 놓을 수 있고, 속이 비어야 [Shift+F]로 걷습니다.':
    'The Live Fish Tank costs 240,000 won at the seafood market. Right-click it in the bag, choose [Place], set it in your yard and open it with [F]. You can have two per home, and it must be empty before you pack it up with [Shift+F].',
  '[칸막이 빼기]를 누르면 한 통이 되어 90cm까지 들어갑니다. 대신 서로 다치는 사이는 함께 못 둡니다. 다시 끼우면 고기는 헤엄치던 쪽에 남습니다. 60cm가 넘는 고기가 있으면 끼울 수 없습니다.':
    'Press [Remove divider] to make it one tank that takes fish up to 90 cm. Fish that would hurt each other can no longer share it. Put the divider back and each fish stays on the side it was swimming in. You cannot put it back while a fish over 60 cm is inside.',
  '오른쪽 위 카메라 단추를 누르면 자유 시점이 됩니다. 끌어서 둘러보고, 방향키로 다가가고, 물속까지 들어갈 수 있습니다. 살림통과 살림망 창에도 있습니다.':
    'The camera button at the top right switches to a free view. Drag to look around, use the arrow keys to move closer, and go right into the water. The live well and keep net windows have it too.',
  '여과기와 냉각기가 물을 14℃로 맞춥니다. 칸막이 양쪽에 여섯 마리씩, 모두 20kg까지, 몸길이 60cm까지 들어갑니다. 잡아먹거나 쪼는 사이는 저절로 건너편에 넣고, 양쪽 다 안 되면 이빨 그림이 뜹니다.':
    'A filter and chiller keep the water at 14℃. Six fish go on each side of the divider, 20 kg in all, up to 60 cm long. Species that eat or nip each other are put on opposite sides, and if neither side works a teeth icon appears.',
  '시간은 잠을 잘 때만 갑니다. 많이 지친 고기는 첫 밤에 죽을 수 있어 달 그림이 붙습니다. 첫 밤을 넘기면 날마다 기운을 차립니다. 나흘째부터는 굶어서 살이 조금씩 빠집니다. 죽은 고기도 「신선」으로 꺼내 쓸 수 있습니다.':
    'Time passes only when you sleep. A badly tired fish may die on the first night, and is marked with a moon. After that it recovers day by day. From the fourth day it slowly loses weight without food. A dead fish can still be taken out as "Fresh".',
  '전기료는 한 대에 24,000원이고 잠 30번마다 냅니다. 수경 재배기가 있으면 한 고지서로 나옵니다. 밀리면 불이 꺼져 새로 넣지 못하고 고기가 날마다 지칩니다. 수조 창이나 면허 창(L)에서 내면 바로 불이 들어옵니다.':
    'Electricity is 24,000 won per tank every 30 sleeps, on the same bill as your hydroponic units. If it is overdue the light goes out, nothing new can go in and the fish weaken every day. Pay in the tank window or the License window (L) and the power is back at once.',
  '낚싯대 그림은 내가 먹거나 두고 볼 고기, 가격표 그림은 팔 수 있는 고기입니다. 넣을 때 잡은 방법으로 정해집니다.':
    'A rod icon marks fish to eat or keep, a price tag marks fish you may sell. It is decided by how the fish was caught when you put it in.',
  '거둔 살림망을 집으로 보냈다': 'Keep net sent home', '가방이 가득해 거둔 살림망을 집 우편함으로 보냈다. 집 앞 우편함에서 받아 간다.': 'Your bag was full, so the keep net was sent to the mailbox at home.',
};

const WHY: Record<string, string> = { '숨이 막혀 죽었다': 'suffocated', '더운 물에 죽었다': 'died in the warm water', '찬물에 죽었다': 'died in the cold water', '비좁아 죽었다': 'died from crowding', '먹물에 죽었다': 'died in the ink', '상처로 죽었다': 'died of its wounds', '죽었다': 'died' };
export const EN_LIVEWELL_RULES: Rule[] = [
  [/^통발의 (.+?)(?:이|가) ((?:숨이 막혀|더운 물에|찬물에|비좁아|먹물에|상처로)? ?죽었다)$/, (m, tr) => `${tr(m[1]!)} in the trap ${WHY[m[2]!.trim()] ?? 'died'}`],
  [/^살림(통|망)의 (.+?)(?:이|가) ((?:숨이 막혀|더운 물에|찬물에|비좁아|먹물에|상처로)? ?죽었다)$/, (m, tr) => `${tr(m[2]!)} in the ${m[1] === '통' ? 'live well' : 'keep net'} ${WHY[m[3]!.trim()] ?? 'died'}`],
  [/^(.+?)(?:이|가) 살림통을 넘어 달아났다$/, (m, tr) => `${tr(m[1]!)} climbed out of the live well`],
  [/^(.+?)(?:이|가) (.+?)(?:을|를) 잡아먹었다$/, (m, tr) => `${tr(m[1]!)} ate the ${tr(m[2]!)}`],
  [/^(.+?)(?:을|를) 놓아주었다$/, (m, tr) => `Released the ${tr(m[1]!)}`],
  [/^(살림통|살림망|통발|쿨러)에 (\d+)마리 넣었다$/, (m, tr) => `Put ${m[2]} in the ${tr(m[1]!).toLowerCase()}`],
  [/^(\d+) \/ (\d+)마리$/, (m) => `${m[1]} / ${m[2]} fish`],
  [/^활어 수조 전기료 \((\d+)대\)$/, (m) => `Live fish tank electricity (${m[1]} units)`],
  [/^전기료 \(수경 재배기 (\d+)대, 활어 수조 (\d+)대\)$/, (m) => `Electricity (hydroponic units: ${m[1]}, live tanks: ${m[2]})`],
  [/^활어 수조는 (\d+)대까지 놓을 수 있다$/, (m) => `You can place up to ${m[1]} live fish tanks`],
  [/^수조의 (\d+)마리가 잘 지냈다$/, (m) => `${m[1]} in the tank doing well`],
  [/^수조의 (.+?)(?: 외 (\d+)마리)?(?:이|가) (죽었다|기운을 차렸다)$/, (m, tr) => `Tank: ${tr(m[1]!)}${m[2] ? ` +${m[2]}` : ''} ${m[3] === '죽었다' ? 'died' : 'recovered'}`],
  [/^맡긴 (.+?)(?:이|가) 죽어 있었다$/, (m, tr) => `The ${tr(m[1]!)} you left in the trap was dead`],
];
