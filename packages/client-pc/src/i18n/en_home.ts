/**
 * @file en_home.ts
 * @description 189차 집 실내 — 가구 배치 · 앉기/휴식 · 화분 · 옷장/수납 선반 · 현관 매트 영문
 */

export const EN_HOME: Record<string, string> = {
  // ── 가구 이름 ──
  '냉장고': 'Fridge', '개수대': 'Sink', '가스레인지': 'Gas stove', '침대': 'Bed', '협탁': 'Nightstand',
  '식탁': 'Table', '의자': 'Chair', '소파': 'Sofa', '러그': 'Rug', '옷장': 'Wardrobe', '수납 선반': 'Storage shelf',
  '화분': 'Potted plant', '낚시 상자': 'Tackle box',
  '콩나물 시루': 'Sprouting jar', '수경 재배기': 'Hydroponic rack',   // 275차 — 「…앞으로 돌아가자」 문장 속 이름

  // ── 머리 위 [F] ──
  '[F] 앉기': '[F] Sit', '[F] 옷장 열기': '[F] Open wardrobe', '[F] 선반 열기': '[F] Open shelf', '[F] 물 주기': '[F] Water',

  // ── 확장 패널 ──
  '휴식하기': 'Rest', '일어나기': 'Stand up', '저장하고 쉬기': 'Save & rest', '그냥 쉬기': 'Just rest', '그만두기': 'Never mind',
  '지금은 그다지 피곤하지 않다.': "I'm not that tired right now.",
  '화분에 물을 줬다.': 'I watered the plant.',
  '화분에 물을 줬다. 처졌던 잎이 다시 고개를 든다.': 'I watered the plant. The drooping leaves lift their heads again.',

  // ── 첫 입장 혼잣말 (189차 개정분) ──
  '현관 매트. 매트를 밟고 아래로 걸어 나가면 바로 밖이다.': 'The doormat. Step on it and walk out downward, and I am outside.',
  '화분 하나가 아직 살아 있다. 누가 물을 주고 있었던 모양이다.\n물뿌리개를 손에 들고 화분 앞에 서면 물을 줄 수 있다.':
    'One potted plant is still alive. Someone must have been watering it.\nWith a watering can in hand, I can water it by standing in front of it.',
  '낡은 2인용 소파. 아버지는 여기서 라디오 물때 방송을 켜 놓고 졸곤 했다.\n소파 앞에서 [F]를 누르면 앉는다. 앉아서 잠깐 쉴 수도 있다.':
    'The old two-seater sofa. Dad used to doze off here with the tide report on the radio.\nPress [F] in front of it to sit. I can rest there for a bit, too.',
  '수납 선반. 낚시 잡지 몇 권과 쓰다 만 채비 상자가 그대로 올려져 있다.\n[F]로 열어 낚시용품이나 자잘한 물건을 올려 둘 수 있다.':
    'A storage shelf. A few fishing magazines and a half-used tackle box, right where he left them.\nOpen it with [F] to keep tackle and odds and ends.',
  '식탁. 둘이 앉으면 딱 맞는 크기다. 밥은 늘 여기서 먹었다.\n식탁에 붙은 의자는 등받이 뒤에서 [F]를 누르면 빼서 앉는다.':
    'The table. Just the right size for two. We always ate here.\nFor a chair tucked under it, press [F] behind the backrest to pull it out and sit.',
  '머리맡 협탁. 스탠드가 아직 켜진다. 안경을 늘 두던 자리에 먼지만 앉았다.':
    'The bedside table. The lamp still turns on. Only dust where he always kept his glasses.',
  '옷장. 아버지 옷가지가 아직 걸려 있다.\n[F]로 열어 장비를 걸어 둘 수 있다. 가방이 한결 가벼워진다.':
    "The wardrobe. Dad's clothes are still hanging in it.\nOpen it with [F] to hang up gear. My bag gets a lot lighter.",
  '대충 다 둘러봤다. 쓸 수 있는 가구 앞에 서면 머리 위에 [F]가 뜬다. 가구 자리는 오른쪽 위 [가구 배치]에서 바꾼다.':
    "That's about everything. Standing by something I can use shows [F] over my head. I can rearrange furniture with [Arrange] at the top right.",

  // ── 첫 걸음 가이드 (189차 개정분) ──
  '쓸 수 있는 가구 앞에 서면 머리 위에 [F]가 뜬다. 소파 앞으로 가서 [F]로 앉아 보자.':
    'Stand by something you can use and [F] appears over your head. Go to the sofa and press [F] to sit.',
  '앉아 있으면 옆에 고를 거리가 뜬다. 쉬어 갈 수도 있다. 이번에는 [일어나기]를 골라 일어서자.':
    'While seated, choices appear beside you. You can rest here. This time, pick [Stand up].',

  // ── 가구 배치 ──
  '가구 배치': 'Arrange', '넣어 둔 가구': 'Stored furniture', '완료': 'Done',
  '방 밖에는 둘 수 없다': "Can't place it outside the room",
  '현관 매트 위에는 둘 수 없다': "Can't place it on the doormat",
  '다른 가구와 겹친다': 'It overlaps other furniture',
  '내가 서 있는 자리다': "That's where I'm standing",
  '나갈 길이 막힌다': 'It blocks my way out',
  '침대는 넣어 둘 수 없다 — 잠잘 곳은 있어야 한다': "The bed can't be stored — I need somewhere to sleep",
  '가구 배치 중에는 방이 어두워지고 바닥에 칸이 보인다. 손 아래 가구만 밝아진다. 옮길 가구를 눌러 들어 올려 보자.':
    'While arranging, the room dims and the floor shows a grid; only the furniture under your cursor stays lit. Click a piece of furniture to pick it up.',
  '들어 올린 가구는 손을 따라온다. 밝게 테를 두른 곳이 이 가구를 놓을 수 있는 자리다. 초록 칸이면 놓을 수 있고, 빨간 칸이면 그 까닭이 아래에 뜬다. 빈자리를 눌러 내려놓자.':
    "The furniture follows your cursor. The lit, outlined area is everywhere this piece can go. Green squares mean it fits; red squares show the reason below. Click an empty spot to put it down.",
  '들어 올린 가구는 손을 따라온다. 밝게 테를 두른 곳이 이 가구를 놓을 수 있는 자리다. 파란 칸이면 놓을 수 있고, 빨간 칸이면 그 까닭이 아래에 뜬다. 빈자리를 눌러 내려놓자.':
    "The furniture follows your cursor. The lit, outlined area is everywhere this piece can go. Blue squares mean it fits; red squares show the reason below. Click an empty spot to put it down.",
  '가구는 바라보는 쪽에서만 쓴다. 가리키거나 든 가구 앞에 뜨는 노란 꺾쇠 칸이 그 자리다. 가구 위에서 우클릭하면 누른 칸을 축으로 한 방향씩 돈다. 앞이 막히는 방향은 건너뛴다. 한 번 돌려 보자.':
    'Furniture is used only from the side it faces — the yellow chevron squares in front of the piece you point at or hold mark that spot. Right-click a piece and it turns one step around the square you clicked. Directions whose front would be blocked are skipped. Try turning one.',
  '오른쪽은 넣어 둔 가구 자리다. 가구를 들어 이 칸에 내려놓으면 방에서 치워 둔다. 하나 넣어 보자.':
    'The panel on the right holds stored furniture. Pick something up and drop it here to clear it from the room. Store one.',
  '넣어 둔 가구를 누르면 다시 든다. 방에 다시 놓아 보자.':
    'Click stored furniture to pick it up again. Put it back in the room.',
  '다 옮겼으면 [완료]를 누른다. 배치는 침대에서 저장할 때 함께 기록된다.':
    'When you are done, press [Done]. The layout is saved along with the game at the bed.',

  // ── 옷장 · 수납 선반 ──
  '가방': 'Bag',
  '가방에 넣어 둘 장비가 없다': 'No gear in the bag to hang up',
  '가방에 올려 둘 물건이 없다': 'Nothing in the bag to put on the shelf',
  '가방에 빈 칸이 없다': 'No free space in the bag',
  '옷장이 가득 찼다': 'The wardrobe is full',
  '수납 선반이 가득 찼다': 'The shelf is full',
  '옷장이다. 장비는 여기 걸어 둘 수 있다. 입고 있는 것은 벗어야 들어간다.':
    "This is the wardrobe. Gear can be hung up here. Anything you're wearing has to come off first.",
  '수납 선반이다. 낚시용품 · 소모품 · 자잘한 물건을 올려 둔다. 음식은 냉장고로 간다.':
    'This is the storage shelf. Tackle, consumables and odds and ends go here. Food goes in the fridge.',
  '오른쪽은 가방이다. 넣을 수 있는 물건만 뜬다. 하나를 눌러 넣어 보자.':
    'On the right is your bag. Only things that fit here are listed. Click one to put it away.',
  '넣어 둔 것을 누르면 다시 가방으로 꺼낸다. 꺼내 보자.':
    'Click something stored to take it back into your bag. Take one out.',

  // ── 냉장고 가이드 (189차) ──
  '위는 냉동고, 아래는 냉장고다. 넣어 둔 동안은 상하지 않는다. 머리줄을 누르면 그쪽에 넣는다.':
    "The top is the freezer, the bottom the fridge. Nothing spoils while it's inside. Click a header to put things on that side.",
  '오른쪽은 가방 속 음식이다. 하나를 눌러 넣어 보자.': 'On the right is the food in your bag. Click one to put it in.',
  '넣어 둔 것을 누르면 가방으로 꺼낸다. 하나 꺼내 보자.': 'Click something stored to take it out into your bag. Take one out.',
  '가방(음식)에 빈 칸이 없습니다': 'No free food space in the bag',

  // ── 190차 집 살림 ──
  '라디오': 'Radio', '관상 수조': 'Aquarium', '책': 'Books', '달력': 'Calendar', '어탁': 'Fish print', '고양이': 'Cat',
  '[F] 스탠드 켜기': '[F] Turn on lamp', '[F] 스탠드 끄기': '[F] Turn off lamp', '[F] 라디오 켜기': '[F] Turn on radio',
  '[F] 수조 보기': '[F] Aquarium', '[F] 책 보기': '[F] Books', '[F] 달력 보기': '[F] Calendar', '[F] 어탁 보기': '[F] Fish print',
  '[F] 고양이': '[F] Cat',
  '라디오 듣기': 'Listen to the radio', '식사하기': 'Have a meal', '쓰다듬기': 'Pet', '밥 주기': 'Feed', '어류 도감': 'Fish guide', '물때표': 'Tide table',
  '야옹': 'Meow', '낑낑': 'Whimper', '이름 짓기': 'Name', '정하기': 'Confirm', '반려동물': 'Pet', '[F] 반려동물': '[F] Pet',
  '아버지가 늘 틀어 놓던 그 목소리다. 물때 이름을 따라 외우던 게 생각난다.':
    'The same voice Dad always had on. I remember reciting the tide names along with it.',
  '고양이를 쓰다듬었다. 골골거리는 소리에 마음이 조금 풀린다.': 'I pet the cat. Its purring loosens something in me.',
  '고양이가 눈을 가늘게 뜨고 골골거린다.': 'The cat narrows its eyes and purrs.',
  '배가 부른 모양이다. 냄새만 맡고 돌아앉는다.': "Looks like it's full. It sniffs, then turns away.",
  '벽 장식 앞으로 갈 길이 막힌다': 'It blocks the way to the wall decorations',
  '수조가 가득 찼다': 'The aquarium is full',
  '수조에 넣기에는 너무 크다': 'Too big for the aquarium',
  '수조가 비어 있다': 'The aquarium is empty',
  '살아 있는 고기': 'Live fish',
  '가방과 쿨러에 살아 있는 고기가 없다': 'No live fish in the bag or the cooler',
  '관상 수조다. 살아 있는 고기를 넣어 두면 상하지 않고 여기서 헤엄친다. 너무 큰 고기는 들어가지 않는다.':
    "This is the aquarium. Live fish kept here don't spoil — they swim around. Fish that are too big won't fit.",
  '오른쪽은 가방과 쿨러에 있는 살아 있는 고기다. 갓 낚았거나 해수 쿨러로 살려 온 고기만 뜬다. 하나를 눌러 넣어 보자.':
    'On the right are the live fish in your bag and cooler — only fresh catches or fish kept alive in a seawater cooler. Click one to put it in.',
  '아래 칸의 고기를 누르면 살아 있는 채로 가방에 꺼낸다.': 'Click a fish in the slots below to take it out, still alive, into your bag.',
  '날짜': 'Date', '음력': 'Lunar', '물때': 'Tide', '만조': 'High', '간조': 'Low',
  '아버지가 책 사이에 끼워 둔 물때표다. 오늘부터 이레 치 물때와 만조 · 간조 시각이 적혀 있다. 붉은 띠는 물살이 센 사리 무렵이다.':
    "The tide table Dad kept between his books. A week of tides from today, with high and low water times. Red bars mark spring tides, when the current runs hard.",
  '다가오는 납부': 'Upcoming payments',
  '적어 둔 납부일이 없다': 'No payment dates written down',
  '달력 옆에 다가오는 납부일을 적어 두었다. 붉은 것은 이미 밀린 것이다. 납부는 면허 · 허가 창(L)에서 한다.':
    'Upcoming payment dates are noted beside the calendar. Red ones are already overdue. Pay them in the Licenses & Permits window (L).',
  '아직 어탁을 뜰 만한 고기를 낚지 못했다': "I haven't caught anything worth a print yet",
  '어종별 최대어': 'Biggest by species',
  '어탁 액자다. 지금까지 낚은 가장 큰 고기를 먹으로 떠 두었다. 더 큰 고기를 낚으면 그림이 바뀐다.':
    'The fish-print frame. The biggest fish caught so far, printed in ink. Catch a bigger one and the print changes.',
  // 상점 가구
  '가구': 'Furniture', '나무 의자': 'Wooden chair', '2인용 식탁': 'Table for two', '2인용 소파': 'Two-seater sofa',
  '협탁 스탠드': 'Nightstand lamp',
  '식탁 앞에 두고 앉으면 밥이 더 든든하다. 집으로 배달되어 「넣어 둔 가구」 칸에 들어간다.':
    'Sit at the table and meals fill you up more. Delivered home to your Stored furniture.',
  '둘이 앉으면 딱 맞는 원목 식탁. 집으로 배달되어 「넣어 둔 가구」 칸에 들어간다.':
    'A solid wood table, just right for two. Delivered home to your Stored furniture.',
  '앉아서 잠깐 쉬어 갈 수 있다. 집으로 배달되어 「넣어 둔 가구」 칸에 들어간다.':
    'Sit and rest a while. Delivered home to your Stored furniture.',
  '볕 드는 자리에 깔면 고양이가 좋아한다. 집으로 배달되어 「넣어 둔 가구」 칸에 들어간다.':
    'Lay it in a sunny spot and the cat will love it. Delivered home to your Stored furniture.',
  '물뿌리개로 물을 주며 키운다. 집으로 배달되어 「넣어 둔 가구」 칸에 들어간다.':
    'Keep it alive with a watering can. Delivered home to your Stored furniture.',
  '밤에 켜 두면 방이 환해진다. 집으로 배달되어 「넣어 둔 가구」 칸에 들어간다.':
    'Turn it on at night to light up the room. Delivered home to your Stored furniture.',
  '바다 날씨와 물때 방송이 나온다. 집으로 배달되어 「넣어 둔 가구」 칸에 들어간다.':
    'Plays the sea weather and tide report. Delivered home to your Stored furniture.',
  '살아 있는 고기를 넣어 두고 본다. 집으로 배달되어 「넣어 둔 가구」 칸에 들어간다.':
    'Keep live fish and watch them swim. Delivered home to your Stored furniture.',
  // 첫 입장 혼잣말 (190차 개정분)
  '러그. 볕이 드는 자리라 고양이가 여기서 자주 잔다.': 'The rug. It gets the sun, so the cat often sleeps here.',
  '우리 집 식구다. 밥 챙기는 것은 이제 내 몫이다.\n앞에서 [F]를 누르면 쓰다듬는다. 손질하고 남은 부산물을 가방에 넣어 오면 밥도 줄 수 있다.':
    "Part of the family. Feeding them is my job now.\nPress [F] in front to pet. Bring fish scraps from butchering in your bag to feed them.",
  '아버지 라디오. 소파에 앉아 물때 방송을 듣곤 했다.\n[F]로 켜면 오늘과 내일 물때, 바다 날씨를 알려 준다. 소파에 앉아서도 켤 수 있다.':
    "Dad's radio. He'd sit on the sofa and listen to the tide report.\nTurn it on with [F] for today's and tomorrow's tides and the sea weather. It works from the sofa, too.",
  '벽에 걸린 달력. 아버지 글씨로 납부일이 적혀 있다.\n[F]로 보면 다가오는 납부일을 알 수 있다.':
    "The calendar on the wall, with payment dates in Dad's handwriting.\nCheck it with [F] to see what's due soon.",
  '어탁 액자. 언젠가 내가 낚은 큰 고기로 바꿔 걸고 싶다.\n[F]로 보면 지금까지 낚은 가장 큰 고기의 기록이 나온다.':
    "A fish-print frame. Someday I want to hang one of my own catches there.\nCheck it with [F] for the record of the biggest fish I've caught.",
  '머리맡 협탁. 스탠드가 아직 켜진다. 안경을 늘 두던 자리에 먼지만 앉았다.\n밤에는 협탁 앞에서 [F]로 스탠드를 켜고 끈다.':
    'The bedside table. The lamp still turns on. Only dust where he always kept his glasses.\nAt night, turn the lamp on and off with [F] at the nightstand.',
  '벽 선반의 책. 물때표, 어류 도감, 손때 묻은 매듭 책.\n책 아래에서 [F]를 누르면 도감이나 물때표를 펼쳐 본다.':
    'Books on the wall shelf: a tide table, a fish guide, a well-thumbed book of knots.\nPress [F] below them to open the guide or the tide table.',
  '창 너머로 바다가 보인다. 해가 지면 노을이, 비가 오면 빗줄기가 보인다.':
    'The sea is out past the window. At sunset it glows; when it rains, you see the streaks.',

  // 물때 꼬리말 (190차 — 물때표 · 라디오)
  '사리 진입': 'spring tide rising', '사리': 'spring tide', '사리 최강': 'peak spring tide',
  '조금 진입': 'neap tide coming', '조금': 'neap tide', '무시': 'slack tide',
  '클릭 또는 Enter — 계속': 'Click or Enter — continue', '클릭 또는 Enter — 닫기': 'Click or Enter — close',
  // ── 물뿌리개 ──
  '물뿌리개': 'Watering can',
  '양철 물뿌리개. 손에 들고 화분 앞에 서면 물을 줄 수 있다.': 'A tin watering can. Hold it and stand by a plant to water it.',
  // ── 191차 프롤로그 말풍선 코치 · 첫 걸음 개정 ──
  '앉아 있을 때, 실시간으로 고를 수 있는 다른 행동을 취할 수 있다. 계속 쉬려면 그대로 두면 된다. [일어나기]를 선택해서, 다시 일어나자.':
    'While seated, you can pick other things to do right then. To keep resting, just leave it be. Choose [Stand up] to get back on your feet.',
  '상자째로 어깨에 멨다. 오늘부터 이게 내 낚시 가방이다.': 'I slung the whole box over my shoulder. From today, this is my fishing bag.',
  '단축키 [I] 키를 눌러, 인벤토리를 열어 보자. 가방에서 얻은 아버지의 장비를 확인해 보자.':
    "Press [I] to open your inventory. Take a look at Dad's gear from the bag.",
  '아버지의 대를 우클릭해 「오른손 착용」으로 손에 들어 보자.': 'Right-click Dad\'s rod and pick "Equip (right hand)" to hold it.',
  '대를 손에 들었다. 나머지 릴도 장착해 보자. 단축키 [E]로 장비창을 열자.': 'The rod is in hand. Now fit the reel too. Press [E] to open the equipment window.',
  '릴은 가방에 있다. [I]로 가방도 함께 열자.': 'The reel is in the bag. Open the bag as well with [I].',
  '가방의 릴을 끌어다 장비창 「릴」 칸에 놓아 보자.': 'Drag the reel from the bag onto the "Reel" slot of the equipment window.',
  '상자 속 사진도 가방에 넣어 두었다. [I]로 가방을 열어 사진을 찾아보자.': 'The photo from the box is in the bag too. Open the bag with [I] and find it.',
  '사진을 우클릭해 「상세보기」로 뒷면을 살펴보자.': 'Right-click the photo and pick "Details" to look at the back.',
  '오늘 할 일을 일지에 적어 두었다. 단축키 [J]로 일지를 펼쳐 보자.': "Today's plan is written in the journal. Press [J] to open it.",
  '냉동고 칸의 오징어를 눌러 가방으로 옮기자. 속초 직판장에 팔아 노잣돈을 보탤 것이다.':
    "Click the squid in the freezer to move it to the bag. I'll sell it at the Sokcho fish market for travel money.",
  '창을 닫고 부엌 냉장고로 가자. 얼려 둔 오징어를 챙겨야 한다.': 'Close the windows and head to the kitchen fridge. I need to grab the frozen squid.',
  '부엌 냉장고 앞에서 [F]로 냉동고를 열자. 얼려 둔 오징어를 챙겨야 한다.': 'Press [F] at the kitchen fridge to open the freezer. I need to grab the frozen squid.',
  '「저장하고 쉬기」를 골라 오늘을 저장하자.': 'Pick "Save & rest" to save today.',
  '창을 닫고 침대로 가자. 떠나기 전에 저장해 두어야 한다.': 'Close the windows and go to the bed. I should save before I leave.',
  '떠나기 전에 침대 발치에서 [F]를 눌러 저장해 두자.': 'Before leaving, press [F] at the foot of the bed to save.',
  '이제 집을 나서자. 현관 매트를 밟고 아래로 걸어 나가면 된다.': 'Time to head out. Step on the doormat and walk out downward.',
  '아직 집에서 챙길 것이 남았다.': 'There is still something to take care of at home.',
  '마당의 우물 앞에서 [F]를 눌러 물을 한 모금 마시자.': 'Press [F] at the well in the yard to take a drink.',
  '물을 마시니 정신이 든다. 단축키 [S]로 상태 창을 열어 몸 상태를 살펴보자.': 'The water wakes me up. Press [S] to open the status window and check how I am doing.',
  '이제 버스 정류장을 찾자. 단축키 [M]으로 지도를 펼쳐 보자.': 'Now to find the bus stop. Press [M] to open the map.',
  '속초 직판장에서 할 일이 남았다. 버스 정류장 앞에서 [F]를 눌러 다시 속초로 가자.': 'There is still something to do at the Sokcho fish market. Press [F] at the bus stop to head back to Sokcho.',
  '버스 정류장 앞에서 [F]를 눌러 막차에 오르자. 전국 지도에서 속초를 고르면 된다.': 'Press [F] at the bus stop to board the last bus. Pick Sokcho on the national map.',
  '「판매하기」로 바꿔 얼린 오징어를 팔아 보자. 노잣돈에 보탬이 된다.': 'Switch to "Sell" and sell the frozen squid. It will help with travel money.',
  '직판장 앞에서 [F]를 눌러, 얼려 온 오징어를 팔아 보자.': 'Press [F] at the fish market and sell the squid you brought.',
  // ── 365차 — 반려동물 돌봄 ──
  '밥그릇': 'Food bowl', '물그릇': 'Water bowl', '고양이 화장실': 'Litter box', '배변판': 'Pee-pad tray', '캣타워': 'Cat tower',
  '스크래처': 'Scratcher', '반려동물 방석': 'Pet cushion', '실내 개집': 'Indoor dog house', '장난감 바구니': 'Toy basket',
  '[F] 밥그릇': '[F] Food bowl', '[F] 물 갈기': '[F] Change water', '[F] 화장실 치우기': '[F] Clean the toilet', '[F] 치우기': '[F] Clean up', '[F] 쥐 치우기': '[F] Clear away the mouse',
  '놀아주기': 'Play', '빗질': 'Brush', '목욕': 'Bath', '발톱 깎기': 'Trim nails', '훈련': 'Train',
  '앉아': 'Sit', '손': 'Paw', '기다려': 'Wait', '이리 와': 'Come here',
  '물을 새로 갈아 줬다.': 'I changed the water.', '물은 오늘 이미 갈았다.': 'I already changed the water today.',
  '깨끗하다.': "It's clean.", '깨끗이 치웠다.': 'All cleaned up.', '새 모래가 없다.': 'No fresh litter.', '새 패드가 없다.': 'No fresh pads.',
  '닦아 냈다.': 'Wiped it up.', '치웠다. 그래도 잘했다고 해 주자.': 'Cleared it away. I should still praise them.',
  '아직 밥을 줄 아이가 없다.': 'No one to feed yet.', '담을 밥이 없다.': 'Nothing to put in the bowl.',
  '오늘 연습은 충분하다.': "That's enough practice for today.",
  '속이 안 좋은지 꼼짝을 안 한다.': "Their tummy seems upset; they won't budge.", '지쳐서 눈만 끔뻑인다.': 'Too tired — just blinking.',
  '이건 줄 수 없다.': "I can't give this.", '이건 먹이가 아니다.': "This isn't food.",
  '오징어나 문어는 소화가 안 된다. 주지 말자.': "Squid and octopus don't digest well. Better not.",
  '뼈는 목에 걸린다. 주지 말자.': 'Bones get stuck in the throat. Better not.',
  '내장은 탈이 난다. 주지 말자.': 'Guts make them sick. Better not.',
  '날생선은 강아지에게 주지 말자. 익혀서 주자.': "No raw fish for the dog. Cook it first.",
  '날로 주려면 싱싱해야 한다.': 'It has to be fresh to give raw.',
  '날로는 안 된다. 뼈를 발라 익혀서 주자.': 'Not raw. Bone it and cook it first.',
  '상한 것은 줄 수 없다.': "I can't give something spoiled.",
  '강아지 먹이다. 고양이에게는 맞지 않는다.': "It's dog food. Not right for a cat.",
  '고양이 먹이다. 강아지에게는 맞지 않는다.': "It's cat food. Not right for a dog.",
  // 놀이 · 손질 가이드(짧은 말)
  '장난감을 흔든다.': 'Wave the toy.', '웅크리면 기다린다.': 'When they crouch, wait.', '뛰는 순간 누른다.': 'Press the moment they leap.',
  '던질 쪽을 겨눈다.': 'Aim where to throw.', '누르고 있다가 뗀다.': 'Hold, then release.', '알맞은 거리면 신난다.': 'The right distance makes them happy.',
  '머리에서 꼬리 쪽으로.': 'From head to tail.', '결을 거슬러 빗으면 싫어한다.': 'They hate being brushed against the grain.',
  '거품을 낸다.': 'Work up a lather.', '헹군다.': 'Rinse.', '닦아 말린다.': 'Towel dry.',
  '누르고 있으면 들어간다.': 'Hold to push the clippers in.', '분홍 앞에서 뗀다.': 'Release before the pink.',
  // 길고양이
  '고양이 밥 내려놓기': 'Leave food for the cat',
  '오늘은 이미 밥을 줬다. 내일 또 오자.': "I already fed them today. I'll come again tomorrow.",
  '줄 만한 게 없다. 편의점에 고양이 먹을 게 있을 거다.': "I have nothing to give. The convenience store should have cat food.",
  '어제보다 조금 가까이 와서 먹는다.': 'They come a little closer than yesterday to eat.',
  '다 먹더니 이쪽으로 걸어온다.': 'Finished eating, they walk toward me.',
  '우편함 옆에 노란 고양이가 웅크리고 있다.': 'A yellow cat is crouching by the mailbox.',
  '눈이 마주치자 슬금슬금 물러난다.': 'When our eyes meet, it slinks back.',
  '배가 고픈가 보다.': 'It must be hungry.',
  '멀찍이서 지켜보니 그제야 다가와 먹는다.': 'Only when I watch from a distance does it come over and eat.',
  '「어머, 그 녀석 또 왔네.」': '"Oh, that one\'s back again."',
  '지나가던 옆집 할머니가 걸음을 멈췄다.': 'The old lady next door stopped as she passed.',
  '「너희 아버지가 매일 생선 대가리 삶아 주던 녀석이야. 아버지 가시고는 통 안 보이더니.」': '"Your father boiled fish heads for that one every day. I hadn\'t seen it since he passed."',
  '아버지가…': 'Dad…', '그랬구나.': 'So that\'s how it was.',
  '다리에 몸을 비빈다.': 'It rubs against my legs.',
  '문을 열어 두니 망설임 없이 따라 들어올 기세다.': 'With the door open, it looks ready to follow me in without a second thought.',
  '「그 녀석 결국 너를 따르는구나.」': '"So it\'s chosen you after all."',
  '옆집 할머니가 상자 하나를 들고 왔다.': 'The old lady next door brought over a box.',
  '「아버지가 맡겨 둔 거야. 그 녀석 밥그릇이랑 화장실.」': '"Your father left these with me. Its bowl and litter box."',
  '배웅': 'Seen off',
  '고양이 사료 (1kg)': 'Cat kibble (1kg)', '고양이 사료 (2kg)': 'Cat kibble (2kg)', '고양이 사료 (6kg)': 'Cat kibble (6kg)',
  '강아지 사료 (1kg)': 'Dog kibble (1kg)', '강아지 사료 (2kg)': 'Dog kibble (2kg)', '강아지 사료 (6kg)': 'Dog kibble (6kg)',
  '고양이 파우치 (85g)': 'Cat pouch (85g)', '강아지 캔 (100g)': 'Dog can (100g)', '짜 먹는 고양이 간식': 'Lickable cat treat', '강아지 육포 간식': 'Dog jerky treat',
  '고양이 모래 (5kg)': 'Cat litter (5kg)', '배변패드 (30매)': 'Pee pads (30)', '반려동물 샴푸': 'Pet shampoo', '반려동물 빗': 'Pet brush',
  '발톱깎이': 'Nail clipper', '낚싯대 장난감': 'Wand toy', '강아지 공': 'Dog ball', '반려동물 생선밥': 'Pet fish meal',
  // ── 366차 동물병원 · 보호 칸 · 이동장 · 첫 강아지 ──
  '동물병원': 'Animal hospital', '보호 중인 아이': 'Animals in care', '진료 받기': 'See the vet', '맡긴 아이 데려오기': 'Pick up a boarded pet',
  '물건 보기': 'Browse goods', '사료 · 이동장 · 약': 'Food, carriers, medicine', '이동장에 넣어 데려와야 한다': 'Bring them in a carrier',
  '언제든 데리러 온다': 'Pick up anytime', '맡긴다': 'Leave them here', '공고를 묻는다': 'Ask about the notice',
  // 367차 — 늦은 품종 이야기
  '무슨 일 있으세요?': 'Is something wrong?', '사연': 'A story', '조금만 생각해 볼게요.': 'Let me think about it a little.',
  '게시판 보기': 'Read the notice board', '브리더 분양': 'Breeder adoption', '맹견 사육허가': 'Dangerous-breed permit',
  '동물등록': 'Registration', '중성화': 'Neutering', '맹견 책임보험': 'Liability insurance', '기질평가': 'Temperament test', '소유자 교육': 'Owner training',
  '무료': 'Free', '동물병원 게시판에 새 공고가 붙었다.': 'A new notice went up on the animal hospital board.',
  '바다결 캐터리 앤 켄넬': 'Badagyeol Cattery & Kennel',
  '방파제에서 데려온 강아지': 'The puppy from the breakwater', '진료 · 맡기기': 'Checkups and boarding', '나가는 곳': 'Way out',
  '[F] 진료 접수': '[F] Reception', '[F] 보호 중인 아이': '[F] Animals in care',
  '수의사': 'Vet', '수의사 한지우': 'Vet Han Jiwoo', '데려가기': 'Adopt', '더 생각하기': 'Think it over', '나중에': 'Later',
  '강아지를 데려간다.': 'Take the puppy home.', '목줄 풀어 주기': 'Untie the leash',
  '반려동물 이동장': 'Pet carrier', '대형 켄넬': 'Large kennel', '이동장 · 켄넬': 'Carrier and kennel',
  '고양이 · 작은 개를 넣어 들고 다닌다. 9kg까지.': 'Carries a cat or small dog. Up to 9 kg.',
  '중형견까지 들어가는 큰 켄넬. 40kg까지. 무겁다.': 'A big kennel for up to medium dogs. Up to 40 kg. Heavy.',
  '아이는 이동장에 넣어서 데려와 주세요.': 'Please bring them in a carrier.', '이동장은 저쪽 진열장에도 있어요.': 'We have carriers on that shelf, too.',
  '네, 잘 돌볼게요.': "Sure, we'll take good care of them.", '언제든 데리러 오세요.': 'Come pick them up anytime.',
  '얌전히 잘 있었어요.': 'They were very good.', '준비되면 다시 오세요.': 'Come back when you are ready.',
  '어디 아픈 데는 없네요. 건강해요.': 'Nothing wrong at all. Healthy.', '예방접종도 오늘 같이 했어요.': 'I did the vaccinations today as well.',
  '동물 등록도 해 두었어요.': 'I registered them too.', '약은 오늘 먹였어요.': 'I gave today\'s dose here.',
  '속이 좀 탈이 났네요. 먹은 게 안 맞았나 봐요.': 'An upset stomach. Something they ate disagreed with them.',
  '피부가 붉게 올라왔어요. 털 관리를 조금 더 해 주세요.': 'The skin is red and irritated. Please groom them a bit more.',
  '묶여 있었다고요? 목줄이 살을 파고들었네요.': 'Tied up? The leash has dug into the skin.',
  '다친 데는 소독했어요. 며칠 먹이면 금방 기운 차릴 거예요.': "I cleaned the wound. A few days of food and they'll perk right up.",
  '법으로 열흘은 주인 찾는 공고를 내야 해요.': 'By law we post an owner notice for ten days.',
  '열흘 지나도 아무도 안 오면… 그때 다시 이야기해요.': "If no one comes in ten days… let's talk then.",
  '밥도 잘 먹고, 꼬리도 잘 흔들어요.': 'Eating well, wagging plenty.', '공고가 끝났어요.': 'The notice period is over.',
  '찾으러 온 사람은 없었어요.': 'No one came looking.',
  '그 녀석, 문소리만 나면 고개를 들어요. 데리러 온 사람이 누군지 아나 봐요.': 'Every time the door opens, that one looks up. Seems to know who came for them.',
  '데려가실래요? 입양비는 안 받을게요. 접종이랑 등록은 해 뒀어요.': "Want to take them home? No adoption fee. Shots and registration are done.",
  '이동장은 병원 걸 가져가세요. 패드랑 사료도 조금 챙겨 뒀어요.': "Take the hospital's carrier. I packed some pads and food, too.",
  '아프면 언제든 데려오세요.': 'Bring them in anytime they are unwell.', '잘 부탁드려요.': 'Please take good care of them.',
  '밥그릇이랑 화장실, 사료 조금 같이 챙겨 드릴게요.': "I'll send a bowl, a toilet, and a bit of food along.",
  '이번 주는 다들 새 가족을 찾아갔어요.': 'Everyone found a new family this week.', '다음 주 월요일에 새로 들어와요.': 'New arrivals come next Monday.',
  '접종이랑 중성화, 등록까지 들어 있어요.': 'That includes shots, neutering, and registration.',
  '난간 기둥에 목줄이 짧게 묶여 있다.': 'A short leash is tied to a railing post.', '줄이 목을 파고들어 털이 빠져 있다.': 'The rope has worn the fur off its neck.',
  '얼마나 이러고 있었던 걸까.': 'How long has it been like this?', '매듭을 풀자 다리 사이로 파고든다.': 'When I untie the knot, it burrows between my legs.',
  '품에 안으니 가볍다. 떨고 있다.': "It's light in my arms. Trembling.", '동물병원에 데려가 보자.': "Let's take it to the animal hospital.",
  '방파제에 묶여 있던 강아지를 안았다. 동물병원에 데려가자.': 'I picked up the puppy tied on the breakwater. To the animal hospital.',
  '이동장은 한 마리만 들 수 있다.': 'A carrier holds only one.', '이동장이 작다. 더 큰 켄넬이 있어야 한다.': 'The carrier is too small. I need a bigger kennel.',
  '이동장이 없다. 동물병원이나 생활용품점에서 판다.': 'No carrier. Animal hospitals and household shops sell them.',
  '이동장에 이미 다른 아이가 있다.': 'Another pet is already in the carrier.', '데려갈 이동장이 없다(맞는 크기로).': "I don't have a carrier of the right size.",
  '약 먹이기': 'Give medicine', '이동장에 넣기': 'Put in carrier', '배탈': 'Upset stomach', '피부병': 'Skin trouble',
  '와, 진짜 맡겨 주는 거예요? 공방 구석에 자리 만들어 줄게요!': "Wow, really? I'll make a spot in the corner of the workshop!",
  '벌써 데려가요? 나랑 엄청 친해졌는데.': "Already? We got really close.", '두고 가라. 마당 넓으니 심심허진 않을 거여.': "Leave it here. The yard's big, it won't get bored.",
  '데려가라. 밥은 잘 먹었다.': 'Take it. It ate well.',
  // 368차 — 산책 동행
  '산책 가자': 'Go for a walk', '똥 치우기': 'Pick up the poop', '부르기': 'Call', '공 던지기': 'Throw the ball',
  '봉투에 담았다': 'Bagged it', '배변봉투가 없다': 'No poop bags', '오늘 산책은 넉넉하다': 'Plenty of walking today',
  '꼬리를 흔든다': 'Tails wag', '서로 냄새를 맡는다': 'They sniff each other', '왈왈 짖는다': 'Woof woof', '뒤로 숨는다': 'Hides behind you',
  '공을 물어 왔다': 'Brought the ball back', '지금은 쉬고 싶어 한다': 'Wants a rest right now', '나갈 수 없다.': "Can't go out.",
  '뭘 찾고 계세요?': 'Looking for something?', '잃은 물건': 'Lost item', '산책하면서 찾아볼게요.': "I'll look for it on our walk.", '다음에 찾아볼게요.': "I'll look another time.",
  '바람 부는 쪽으로 코를 대면 찾을 거예요.': "With a nose into the wind, we'll find it.",
  '강아지 목줄 (2m)': 'Dog leash (2 m)', '산책 줄. 이게 있어야 강아지와 밖에 나간다.': 'A walking lead. You need it to take the dog outside.',
  '바구니 입마개': 'Basket muzzle', '숨 쉬고 물도 마실 수 있는 바구니 모양. 맹견은 밖에서 꼭 씌운다.': 'A basket shape the dog can pant and drink through. Restricted breeds must wear one outdoors.',
  '배변봉투 (30매)': 'Poop bags (30)', '산책길에 싼 것을 담아 온다. 한 번에 한 장.': 'For picking up after the dog on walks. One bag a time.',
  '허수아비': 'Scarecrow', '울타리 그물 (한 구획 분)': 'Fence net (one bed)',
  '문필구의 찌방 열쇠 꾸러미': "Mun Pilgu's float-shop keys", '정옥선의 은가락지': "Jeong Okseon's silver ring", '탁만수의 대나무 깎는 칼': "Tak Mansu's bamboo knife", '잃은 물건 ': 'Lost item ',
  // 368(2) 하네스
  '목줄만': 'Leash only', '무엇을 채울까': 'What to put on', '몸집에 안 맞는다.': "Doesn't fit.", '몸집에 맞는 하네스가 없다.': 'No harness that fits.',
  'Y자 하네스': 'Y-harness', 'H자 하네스': 'H-harness', '조끼 하네스': 'Vest harness',
  '찌방 열쇠 꾸러미': 'float-shop keys', '은가락지': 'silver ring', '대나무 깎는 칼': 'bamboo knife',
  '동전 지갑': 'Coin purse', '누가 떨어뜨린 스푼 루어': 'A spoon lure someone dropped', '누가 두고 간 목장갑': 'Work gloves someone left',
  '지금 산책 중이다.': 'Out on a walk right now.', '함께 걸을 강아지가 없다.': 'No dog to walk with.', '고양이는 집이 제일 좋다.': 'Cats like it best at home.',
  '목줄이 있어야 데리고 나갈 수 있다.': 'You need a leash to take the dog out.', '밖에서는 입마개를 씌워야 한다.': 'It has to wear a muzzle outside.',
  '아파 보인다. 오늘은 쉬게 하자.': 'Looks unwell. Let it rest today.', '밖에서는 늘 목줄을 매야 한다.': 'Always on the leash outside.',
  '모래밭이나 풀밭에서만 풀어 준다.': 'Only off the leash on sand or grass.', '아직 불러도 안 올 것 같다.': "It wouldn't come back when called yet.",
};

/** 275차 — 쓰는 쪽 이름(앞 · 뒤 · 발치) */
const USE_PART: Record<string, string> = { '앞으로': 'front', '뒤로': 'back', '발치로': 'foot', '앞이': 'front', '뒤가': 'back', '발치가': 'foot' };
/** 문장 가운데 가구 이름 — 「Fridge」 → 「fridge」 */
const furnLower = (tr: (s: string) => string, ko: string): string => tr(ko).toLowerCase();

/** 이름·수치가 끼어 있는 문장 */
export const EN_HOME_RULES: [RegExp, (m: RegExpMatchArray, tr: (s: string) => string) => string][] = [
  // 366차 — 동물병원 · 맡기기 · 입양(이름 · 값이 낀 문장)
  [/^「(.+)」$/, (m, tr) => `"${tr(m[1])}"`],
  [/^(.+) 진료 받기$/, (m) => `Checkup for ${m[1]}`],
  [/^(.+) 맡기기$/, (m) => `Board ${m[1]}`],
  [/^(.+) 데려갈게요\.$/, (m) => `I'll take ${m[1]} home.`],
  [/^(.+)[을를] 맡겨도 될까요\?$/, (m) => `Could you look after ${m[1]}?`],
  [/^진료비 ([\d,]+)원부터$/, (m) => `Exam from ${m[1]} won`],
  [/^진료비가 ([\d,]+)원 나와요\.$/, (m) => `The exam comes to ${m[1]} won.`],
  [/^오늘은 ([\d,]+)원이에요\.$/, (m) => `That's ${m[1]} won today.`],
  [/^입양비는 ([\d,]+)원이에요\.$/, (m) => `The adoption fee is ${m[1]} won.`],
  [/^입양비는 ([\d,]+)원이에요\. 접종이랑 중성화, 등록까지 들어 있어요\.$/, (m) => `The adoption fee is ${m[1]} won. That includes shots, neutering, and registration.`],
  [/^공고는 (\d+)일 남았어요\.$/, (m) => `${m[1]} days left on the notice.`],
  [/^약은 오늘 먹였어요\. 내일부터 하루 한 번씩 (\d+)일 더 주세요\.$/, (m) => `I gave today's dose. Starting tomorrow, once a day for ${m[1]} more days.`],
  [/^(.+), 집에 가자\.$/, (m) => `${m[1]}, let's go home.`],
  [/^(.+)\. 좋은 이름이네요\.$/, (m) => `${m[1]}. What a nice name.`],
  [/^(.+) (\d+)(개월|살)$/, (m, tr) => `${tr(m[1])}, ${m[2]} ${m[3] === '살' ? 'yr' : 'mo'}`],
  [/^(수컷|암컷)  (.+)$/, (m, tr) => `${m[1] === '수컷' ? 'Male' : 'Female'}  ${tr(m[2])}`],
  [/^집에 (.+)[이가] 있다\. 함께 살 수 있는 건 (종마다 )?한 마리뿐이다\.$/, (m) => `${m[1]} is at home. Only one ${m[2] ? 'of each kind ' : ''}can live with me.`],
  [/^이동장을 열자 (.+)[이가] 나왔다\.$/, (m) => `I opened the carrier and ${m[1]} came out.`],
  // 275차 — 가구는 바라보는 쪽에서만 쓴다(옆 · 뒤에서 [F] · 배치 판정 까닭)
  [/^(.+) (앞으로|뒤로|발치로) 돌아가자\.$/, (m, tr) => `I should go around to the ${USE_PART[m[2]]} of the ${furnLower(tr, m[1])}.`],
  [/^(.+) (앞이|뒤가|발치가) 막혀 있다\. 가구 배치에서 돌려 놓아야겠다\.$/, (m, tr) =>
    `The ${USE_PART[m[2]]} of the ${furnLower(tr, m[1])} is blocked. I should turn it around in Arrange.`],
  [/^(.+) (앞으로|뒤로|발치로) 갈 길이 막힌다$/, (m, tr) => `It blocks the way to the ${USE_PART[m[2]]} of the ${furnLower(tr, m[1])}`],
  [/^(.+) (앞이|뒤가|발치가) 막혀 쓸 수 없다$/, (m, tr) => `The ${USE_PART[m[2]]} of the ${furnLower(tr, m[1])} would be blocked — it could not be used`],
  [/^소파에서 잠깐 눈을 붙였다 — 피로 (\d+)% → (\d+)%$/, (m) => `Dozed off on the sofa for a moment — fatigue ${m[1]}% → ${m[2]}%`],
  [/^(\d+)물$/, (m) => `Tide day ${m[1]}`],
  // 191차 — 직판장 코치(남은 채비 목록)
  [/^원투 채비를 하나씩 사 보자\. 아직 사지 않은 것: (.+)$/, (m, tr) => `Buy one of each part for a bottom rig. Still to buy: ${m[1].split(' · ').map((x) => tr(x)).join(' · ')}`],
  // 236차 — 아버지 대에 너무 무거운 봉돌을 샀을 때
  [/^그 봉돌은 아버지 대에 너무 무겁다\. 대가 견디는 (\d+)호\((\d+)g\) 봉돌을 고르자\. 아직 사지 않은 것: (.+)$/, (m, tr) => `That sinker is too heavy for Father's rod. Pick a #${m[1]} sinker (${m[2]} g) the rod can take. Still to buy: ${m[3].split(' · ').map((x) => tr(x)).join(' · ')}`],
  // 300 D — 무거운 봉돌을 산 자리의 한 줄(계산대 · 채널)
  [/^그 봉돌은 아버지 대에 너무 무겁다 — 첫 채비는 (\d+)호\((\d+)g\)$/, (m) => `That sinker is too heavy for Father's rod — the first rig takes a #${m[1]} (${m[2]} g)`],
  [/^속초에 왔다\. 수산물 직판장 앞에서 \[F\]를 눌러 기본 채비를 하나씩 사자\. \((.+)\)$/, (m, tr) => `Here in Sokcho. Press [F] at the fish market and buy one of each basic item. (${m[1].split(' · ').map((x) => tr(x)).join(' · ')})`],
  [/^(\d+)물 \((.+)\)$/, (m, tr) => `Tide day ${m[1]} (${tr(m[2])})`],
  [/^식탁에서 먹었다 \+(\d+)$/, (m) => `ate at the table +${m[1]}`],
  [/^고양이가 (.+)을\(를\) 맛있게 먹는다\.$/, (m, tr) => `The cat happily eats the ${tr(m[1])}.`],
  [/^(.+) — 수조에 넣었다$/, (m, tr) => `${tr(m[1])} — into the aquarium`],
  [/^오늘은 (\d+)일째$/, (m) => `Today is day ${m[1]}`],
  [/^(.+) 씨가 할 말이 있는 것 같다\.$/, (m, tr) => `${tr(m[1])} seems to have something to tell me.`],   // 367차
  [/^(.+) x(\d+) — 집 「넣어 둔 가구」로 보냈습니다 \(-(.+)원\)$/, (m, tr) => `${tr(m[1])} x${m[2]} — delivered to your Stored furniture at home (-${m[3]} won)`],
  [/^(.+) (\d+)cm$/, (m, tr) => `${tr(m[1])} ${m[2]}cm`],
  [/^(.+) — 넣어 두었다$/, (m, tr) => `${tr(m[1])} — put away`],
  [/^(.+) — 가방에 넣었다$/, (m, tr) => `${tr(m[1])} — back in the bag`],
  [/^(옷장|수납 선반)  (\d+)\/(\d+)$/, (m, tr) => `${tr(m[1])}  ${m[2]}/${m[3]}`],
  // 368차 — 산책
  [/^(.+)[이가] 신나게 달려 나간다$/, (m) => `${m[1]} dashes off happily`],
  [/^(.+), 이리 와!$/, (m) => `${m[1]}, come here!`],
  [/^(.+)[은는] 못 들은 척한다$/, (m) => `${m[1]} pretends not to hear`],
  [/^(.+)[이가] 볼일을 봤다$/, (m) => `${m[1]} did its business`],
  [/^(.+)[이가] 헥헥거린다$/, (m) => `${m[1]} is panting`],
  [/^(.+)[이가] 킁킁거린다$/, (m) => `${m[1]} is sniffing`],
  [/^(.+)[이가] 발로 땅을 긁는다$/, (m) => `${m[1]} paws at the ground`],
  [/^(.+)[을를] 찾았다$/, (m, tr) => `Found the ${tr(m[1])}`],
  [/^(.+), 찾았어요\.$/, (m, tr) => `I found the ${tr(m[1])}.`],
  [/^(.+) — ([\d,]+)원$/, (m, tr) => `${tr(m[1])} — ${m[2]} won`],
  [/^목줄을 풀자 (.+)[이가] 물그릇으로 달려간다\.$/, (m) => `Off the leash, ${m[1]} runs to the water bowl.`],
  [/^(.+)[이가] 꼬리를 흔들며 문 앞에서 기다린다\.$/, (m) => `${m[1]} waits at the door, tail wagging.`],
  [/^(Y자|H자|조끼) 하네스 \(([SML])\)$/, (m) => `${m[1] === 'Y자' ? 'Y-harness' : m[1] === 'H자' ? 'H-harness' : 'Vest harness'} (${m[2]})`],
  [/^(Y자|H자|조끼) 하네스 \(안 맞음\)$/, (m) => `${m[1] === 'Y자' ? 'Y-harness' : m[1] === 'H자' ? 'H-harness' : 'Vest harness'} (doesn't fit)`],
  [/^가슴을 Y자로 감싼다\. 어깨가 자유로워 잘 뛰는 아이에게 좋다\. (소형|중형|대형)견용\.$/, (m) => `Wraps the chest in a Y. Free shoulders suit dogs that run a lot. For ${m[1] === '소형' ? 'small' : m[1] === '중형' ? 'medium' : 'large'} dogs.`],
  [/^목과 가슴을 두 띠로 두른다\. 입히고 벗기기 쉽다\. (소형|중형|대형)견용\.$/, (m) => `Two straps around the neck and chest. Easy on, easy off. For ${m[1] === '소형' ? 'small' : m[1] === '중형' ? 'medium' : 'large'} dogs.`],
  [/^몸통을 천으로 감싼다\. 목에 걸리는 힘이 가장 적다\. (소형|중형|대형)견용\.$/, (m) => `Fabric around the body. Puts the least pull on the neck. For ${m[1] === '소형' ? 'small' : m[1] === '중형' ? 'medium' : 'large'} dogs.`],
];
