/**
 * @file en_ui.ts
 * @description 영어 사전 — 179차 전수조사에서 드러난 **현역 화면 미번역** 보강.
 *
 * 배경: 178차까지의 신규 UI(상호작용 선택 창·바닥의 물건·설정 토글 등)와,
 * 그 이전부터 사전을 비껴가 있던 화면(캐릭터 만들기·멀티 로비·상세보기 일부·
 * 전체 지도 범례·장비창 가방·도감·부팅 화면)을 한 번에 채운다.
 *
 * ⚠ 키 = 코드에 적힌 한국어 원문 그대로. 원문을 고치면 여기 키도 같이 고친다.
 * ⚠ dev 전용 문자열(맵 편집기·F9 좌표 편집·핀 편집)은 **일부러 넣지 않는다**(120차 정책).
 */

export const EN_UI: Record<string, string> = {
  // 373 C 뜰채 · 갸프 · 엔진 말(앞부분만 말풍선)
  '뜰채가 없다': 'No landing net', '갸프가 없다': 'No gaff', '가방에서 뜰채를 꺼낸다': 'Taking the net out of the bag', '가방에서 갸프를 꺼낸다': 'Taking the gaff out of the bag',
  '찍었다': 'Gaffed', '마우스로 대 세우기': 'Mouse: raise the rod', '좌클릭 감기': 'Left-click: reel', '휠 드랙': 'Wheel: drag', 'R 베일': 'R: bail', 'N 뜰채': 'N: net', 'K 갸프': 'K: gaff', 'G 턱 잡기': 'G: jaw grip', 'F 발판': 'F: footing', '우클릭 챔질': 'Right-click: set the hook', '← → 채비 옮기기': '← →: move the rig', 'I 가방': 'I: bag', 'ESC 그만하기': 'ESC: quit', '고기를 놓고 그만둘까요?': 'Let the fish go and quit?', '그만두기': 'Quit', '계속 싸우기': 'Keep fighting', '화면을 굵은 점으로 바꿨다': 'Switched to coarse pixels', '1인칭 화면': 'First-person view', '굵은 점': 'Coarse', '고운 점': 'Fine', '빗나갔다': 'Missed', '그물이 찢어졌다': 'The net tore', '구멍으로 빠졌다': 'Slipped through the hole', '자루 마디가 부러졌다': 'A pole section snapped',
  '꼬리 쪽에 걸렸다 빠졌다': 'Hooked the tail — it slipped off', '너무 커서 들 수 없다': 'Too heavy to lift', '너울에 고기가 테 위로 떴다': 'The swell lifted the fish over the hoop',
  '두족류는 턱이 없다': 'Cephalopods have no jaw', '바늘이 그물에 엉켰다': 'The hook tangled in the mesh', '손이 물까지 닿지 않는다': "Your hand can't reach the water",
  '아직 멀다': 'Still too far', '아직 힘이 남았다': 'It still has fight left', '이 고기는 뜰채에 안 들어간다': "This fish won't fit the net", '테보다 너무 크다': 'Too big for the hoop',
  '테에 부딪혀 놀라 달아났다': 'It hit the hoop and bolted', '한 손으로 잡기엔 너무 크다': 'Too big to grab one-handed', '물고 달린다': 'It took it and ran',
  '너울이 덮쳤다!': 'A swell broke over you!', '물보라를 뒤집어썼다': 'Soaked by spray', '미끄러지며 대를 떨어뜨렸다': 'Slipped and dropped the rod',
  '내려설 발판이 없다(물에 잠겼거나 멀다)': 'No footing to step down to (submerged or too far)', '발목이 아파 테트라포드로 내려설 수 없다': "Your ankle hurts too much to step down",
  '채비가 바닥에 걸렸다': 'The rig snagged the bottom', '흔들자 채비가 빠졌다': 'A shake freed the rig', '늦추고 기다리자 채비가 빠졌다': 'Slack and patience freed the rig', '줄 끝을 잘라 다시 맸다': 'Cut the line end and retied',
  '허리 왼쪽에 차기': 'Wear on left hip', '허리 오른쪽에 차기': 'Wear on right hip', '허리(좌)': 'Hip (L)', '허리(우)': 'Hip (R)',
  '뜰채 · 갸프 — 차고 있으면 곧바로 꺼낸다': 'Net or gaff — worn ones come out instantly',
  '허리에는 뜰채나 갸프만 찰 수 있습니다.': 'Only a landing net or gaff can be worn on the hip.',
  '아가미 뒤에 갸프 자국': 'Gaff mark behind the gills', '몸통에 갸프 자국': 'Gaff mark in the body', '꼬리 쪽에 갸프 자국': 'Gaff mark near the tail',
  '그물 찢어짐': 'Torn net', '자루 마디 부러짐': 'Broken net pole',
  // ── 229차 표지판 · 파산 · 알 밴 암컷 · 패류독소 ──
  '표지판 읽기': 'Read signboard', '[F] 표지판 읽기': '[F] Read signboard', '어촌계 표지판': 'Village Signboard',
  '이 바다는 어촌계가 가꾸는 마을어장입니다. 어업인이 아닌 분은 전복 · 해삼 · 성게 · 홍합 · 문어를 잡을 수 없습니다.':
    'This water is a village fishing ground tended by the fishing village. Non-fishers may not take abalone · sea cucumber · sea urchin · mussels · octopus.',
  '민꽃게(돌게) · 보말 · 거북손 · 갯지렁이 · 갯강구는 허가 없이 잡아도 됩니다. 알을 품은 암컷 게는 놓아주십시오.':
    'Paddle crab · top shells · goose barnacles · ragworms · sea slaters may be taken without a permit. Release berried female crabs.',
  '봄(3~6월)에는 패류독소 채취 금지가 내릴 수 있습니다 — 그때 캔 홍합 · 바지락 · 굴은 익혀도 독이 남습니다. 라디오 방송을 들으십시오.':
    'In spring (months 3~6) a shellfish-toxin harvesting ban may be issued — mussels · clams · oysters gathered then stay toxic even when cooked. Listen to the radio.',
  '어촌계장 · 강원특별자치도': 'Village Fishery Chief · Gangwon State', '도움말에서 더 보기': 'More in the Help library',
  '어촌계 표지판이다. 지도에는 어장이 그려지지 않는다 — 물가에 선 표지판을 읽어야 어디가 남의 앞마당인지 안다.':
    'A village signboard. Fishing grounds are not drawn on the map — you have to read the signs on the shore to know whose front yard this is.',
  '벌금은 가진 돈이 많을수록 무겁다. 낼 돈이 없으면 파산이고, 이야기를 처음부터 다시 시작하게 된다. 어장 안에서는 손을 대지 않는 게 낫다.':
    'The more money you hold, the heavier the fine. If you cannot pay, you are bankrupt and the story starts over from the beginning. Better keep your hands off inside the grounds.',
  '허가 없이 잡아도 되는 것도 적혀 있다. 알 밴 암컷 게는 잡아도 저절로 놓아준다.':
    'It also lists what you may take without a permit. A berried female crab is released on its own even if you catch it.',
  '봄에는 패류독소가 돈다. 금지 기간에 캔 홍합 · 바지락 · 굴은 가방에서 보랏빛 물방울 표시가 붙고, 먹으면 탈이 난다.':
    'In spring the shellfish toxin spreads. Mussels · clams · oysters gathered during a ban get a purple droplet mark in your bag, and eating them makes you sick.',
  '같은 내용은 도움말(F1)의 「강원 조례 규제」에서 언제든 다시 읽을 수 있다.': 'You can reread all of this any time in Help (F1) under "Gangwon ordinance rules".',
  '물가에 표지판이 서 있다 — 가까이 가서 읽어 본다': 'There is a signboard on the shore — go closer and read it',
  '그만한 돈이 없다.': 'I do not have that kind of money.',
  '감당할 수 없는 불행에 심장이 빨리 뛰고, 눈앞이 깜깜하다.': 'My heart races at a misfortune I cannot bear, and everything goes dark.',
  '파산했다.\n낚싯대도, 배도, 이 바다에 남을 이유도 없다.\n지난 기록은 모두 사라졌다. 처음부터 다시 시작할까?': 'Bankrupt.\nNo rod, no boat, no reason left to stay on this sea.\nEvery record of that life is gone. Start over from the beginning?',
  '처음부터 다시 시작': 'Start over', '타이틀로': 'To title', '놓아주다': 'Letting go', '알 밴 암컷': 'Berried female',
  '배딱지 밑에 알이 주황빛으로 꽉 차 있다. 이 녀석이 품은 알이 다음 철의 게다.': 'Under the abdomen the eggs are packed in orange. The eggs she carries are next season\'s crabs.',
  '물가에 내려놓자 옆걸음으로 금세 물속으로 사라졌다.': 'Set down at the water\'s edge, she sidled off and vanished into the water in no time.',
  '단속 적발! 압수 · 벌금': 'Caught! confiscated · fine',
  // ── 178차 상호작용·바닥의 물건 ──
  '상호작용': 'Interact',
  '아이템 줍기': 'Pick up item',
  '놓아둔 물건 회수하기': 'Take back what you left',
  '내려놓기': 'Put down',
  '모두 닫기': 'Close all',
  '정보 보기': 'View profile',
  '거래하기': 'Trade',
  '얼음 상자 내려놓기': 'Drop the ice crate',
  '경매장 하역 표시': 'Auction house unloading mark',
  '[F]를 길게 누른다': 'Hold [F]',
  '[F]를 길게 눌러 채집합니다': 'Hold [F] to forage',
  '화구에서 요리하기': 'Cook on the burner',
  '통발 수거하기': 'Pull up the trap',
  '여기에는 내려놓을 수 없습니다.': "You can't put anything down here.",
  '여기서는 내려놓을 수 없습니다.': "You can't put anything down here.",
  '이 자리에 물건이 너무 많습니다 — 한 칸 옮겨서 놓으세요.': 'Too many things on this tile — move over one and try again.',
  '아이템이 없습니다.': 'No item.',
  '한 칸 안으로 다가가세요': 'Step within one tile',
  '인벤토리 공간이 부족합니다': 'Not enough room in your bag',
  '내 가방 — 줄을 누르면 제안에 올립니다 (휠로 넘김)': 'My bag — click a row to add it to the offer (wheel to scroll)',
  '양도할 수 있는 물건이 없습니다 (귀속·착용 중은 제외)': 'Nothing you can hand over (bound and worn items excluded)',
  '빼기': 'Remove',
  '(아이템 없음)': '(no items)',
  '해체하기': 'Take apart',

  // ── 심부름(얼음 나르기) ──
  '얼음 상자를 하역 위치에 내려놓았습니다.': 'You set the ice crate down on the unloading mark.',
  '얼음 상자를 내려놓았습니다 — 정옥선에게 돌아가세요': 'Ice crate delivered — head back to Jeong Okseon',

  // ── 보건소 ──
  '지금은 진료가 필요하지 않습니다': 'You have nothing that needs treating right now',
  '진료를 받았습니다 — 몸이 한결 가볍다': 'Treated — you feel a good deal lighter',

  // ── 설정 (화면 · 언어) ──
  '화면': 'Display',
  '음향': 'Sound',
  '언어': 'Language',
  '게임 언어': 'Game language',
  '장소 핀': 'Place pins',
  '미니맵에 정류장 · 여객터미널 같은 장소 핀을 가게 핀과 함께 띄웁니다. 전체 지도(M)에는 늘 보입니다. 땅 위에는 이름을 띄우지 않습니다 — 가게 앞에는 작은 간판이 서고, 이름은 다가가면 보입니다.':
    'Shows pins for places such as bus stops and ferry terminals on the minimap along with shop pins. The full map (M) always shows them. No names are drawn on the ground — shops have a small sign out front, and the name appears when you walk up.',
  '캐릭터와 NPC의 이름표는 이 설정과 상관없이 늘 보입니다.': 'Name tags over characters and NPCs always stay visible, whatever this is set to.',
  '할 일 위치 안내': 'Task direction guide',
  '새 기록 알림': 'New record notice',
  '화면 흔들림': 'Screen shake',   // 374(2)
  '채비를 거둘까?': 'Reel in the rig?', '계속 기다리기': 'Keep waiting', '감아 들이기': 'Reel in', '초릿대': 'Rod tip', '챔질': 'Strike', '[낚시] 찌를 지켜본다': '[Fishing] Watching the float', '[낚시] 초릿대를 지켜본다': '[Fishing] Watching the rod tip',   // 375
  '지금 할 일의 목표 방향을 가리키는 화살표를 캐릭터 주변에 띄웁니다. 끄면 화살표만 사라지고, 일지(J)와 「지금 할 일」의 안내 문구는 그대로 남습니다.':
    'Shows an arrow near your character pointing toward the current task. Turn it off and only the arrow goes — the journal (J) and the Current Task panel still tell you where to go.',
  '안내 말풍선': 'Guide bubbles',
  // 335차 — 글꼴 고르기(UI 개선 실험)
  '글꼴': 'Font', '또렷한 확대': 'Sharp scaling', '픽셀 글꼴': 'Pixel font', '기본 글꼴': 'Default font',
  '창을 처음 열거나 물가에서 처음 캐스팅 · 구멍치기를 할 때 뜨는 안내 말풍선을 띄웁니다. 끄면 떠 있던 말풍선도 닫히고, 다시 켜면 못 본 안내가 그 자리에서 다시 뜹니다.':
    'Shows the guide bubbles that appear when you first open a window or first cast or drop into a gap at the water. Turn it off and any open bubble closes too; turn it back on and the guides you missed show up again in place.',
  '슬라이더 조절 후 자동 저장됩니다.': 'Saved automatically when you move a slider.',
  '슬라이더 · 스위치를 바꾸면 자동 저장됩니다. 끈 소리는 음량 값을 그대로 둔 채 멎습니다.':
    'Sliders and switches save automatically. A sound you switch off goes silent and keeps its volume setting.',
  // ── 설정 · 접근성 (251차) ──
  '접근성': 'Accessibility',
  '마우스 포인터': 'Mouse pointer',
  '포인터 색': 'Pointer colour',
  '포인터 크기': 'Pointer size',
  '야광찌는 색약이어도 밝기 차로 또렷합니다.': 'Bright enough to spot with any colour vision.',
  '야광찌': 'Glow float',
  '운영체제 기본': 'System default',
  '흰 테': 'White outline',
  '누를 수 있는 곳 위에서는 한 단계 더 진해집니다.': 'One step stronger over clickable things.',
  '옅은 테': 'Faint outline',
  '또렷한 테': 'Clear outline',
  '크게는 브라우저 맨 위에서 잠깐 기본 화살표가 됩니다.': 'At the top of a browser, Large may briefly show the plain arrow.',
  '크게': 'Large',
  '테 없음': 'No outline',
  '기본 포인터': 'Default pointer',
  '밝은 곳': 'Light ground',
  '어두운 곳': 'Dark ground',
  '누를 수 있는 곳': 'Over clickable things',
  '운영체제에서 고른 포인터를 그대로 씁니다.': 'Uses the pointer chosen in your operating system as is.',
  '색 구분': 'Telling colours apart',
  '색 구분 보정': 'Colour-blind palette',
  '좋음 · 위험 같은 신호 색을 잘 갈리는 색으로 옮깁니다.': 'Shifts signal colours (good, danger) to ones that stay apart.',
  '적록 색약': 'Red-green',
  '청황 색약': 'Blue-yellow',
  '모양으로도 표시': 'Shapes as well as colour',
  // 373 B — 1인칭 싸움 도움 · 싸움 한마디
  '낚시 싸움 도움': 'Fishing fight help',
  '끄면 대가 휘는 모양과 소리로만 싸웁니다.': 'Off: fight by the rod bend and sound alone.',
  // 402 — 「놀이」 탭 · 텃밭 표시 · 칸 카드
  '놀이': 'Play', '텃밭 표시': 'Garden cues', '그림만이면 잎과 흙의 모습으로 할 일을 알아봅니다.': 'Art only: read the work from the leaves and soil.',
  '그림만': 'Art only', '모서리 점': 'Corner dot', '할 일 그림': 'Task icon',
  // 413 — 기록지 축하 · 지나가는 말
  '처음 만남': 'First catch', '가방에 넣기': 'Into the bag', '성향': 'Temper', '내 기록': 'My record', '이만한 고기는 스무 마리에 하나': 'One in twenty gets this big', '이만한 고기는 이백 마리에 하나': 'One in two hundred gets this big',
  '마을': 'Town', '지나가는 말': 'Passing remarks', '낚은 고기 이야기를 지나가는 사람들이 가끔 꺼냅니다.': 'People passing by mention your catches now and then.',
  '텃밭 칸 카드': 'Garden cell card', '칸의 단계와 물기, 할 일을 밭 옆에 띄웁니다.': 'Shows the stage, moisture and work beside the bed.',
  '밟으면': 'On step', '[F]를 누를 때': 'On [F]',
  '베일 닫기': 'Close bail', '늦춰': 'Ease off', '대를 세워': 'Rod up', '감아': 'Reel', '대를 낮춰': 'Rod down', '버텨': 'Hold',
  '대를 왼쪽으로': 'Rod left', '대를 오른쪽으로': 'Rod right', '감지 마': "Don't reel", '드랙 풀기': 'Loosen drag',
  '갸프 K': 'Gaff K', '턱 잡기 G': 'Lip grip G', '끌어와': 'Bring it in',
  '구멍치기는 준비 중이다': 'Hole fishing is not ready yet', '거치대는 준비 중이다': 'Rod holders are not ready yet', '걸어 두자': 'Let\'s set it on the holder', '걸어 둔 낚싯대': 'Rods on holders', '손에 든 낚싯대가 물에 있다': 'The rod in your hands is still in the water',   // 375(2)
  '이 컴퓨터에서는 낚시 화면을 열 수 없다\n하드웨어 가속을 켜 보자': "This computer can't open the fishing view\nTry turning on hardware acceleration",
  '스풀이 바닥났다': 'The spool ran out', '바늘이 펴졌다': 'The hook straightened', '초릿대가 부러졌다': 'The rod tip snapped',
  '막힌 칸 X, 위험 빗금, 막대 눈금을 더합니다.': 'Adds an X to blocked tiles, stripes to danger, ticks to bars.',
  '장력 막대': 'Line tension bar',
  '설치 칸': 'Placement tiles',

  // ── 캐릭터 만들기 ──
  '캐릭터 만들기': 'Create your character',
  '당신은 어떤 사람인가요?': 'Who are you?',
  '미리보기': 'Preview',
  '외형': 'Appearance',
  '↑↓ 항목   ←→ 변경   Enter 생성   ESC 뒤로': '↑↓ item   ←→ change   Enter create   ESC back',
  '이대로 생성하기': 'Create as shown',
  '무작위 외형': 'Randomise look',
  '처음으로': 'Back to start',
  '성별': 'Sex',
  '얼굴형': 'Face shape',
  '눈썹': 'Eyebrows',
  '볼 홍조': 'Blush',
  '머리 모양': 'Hair style',

  // ── 메인 메뉴 · 멀티 로비 ──
  '혼자 하기': 'Play alone',
  '여럿이 하기': 'Play together',
  // 252차 — 플레이 방식 창 · 메인 메뉴 시세 띠
  '플레이 방식': 'How to play',
  '이 컴퓨터에만 저장되는 나만의 바다': 'Your own sea, saved only on this computer',
  '방을 열거나 코드로 참가해 같은 바다에서': 'Open a room or join with a code to share one sea',
  '처음부터 새 캐릭터로': 'Start over with a new character',
  '저장해 둔 곳에서부터': 'Pick up where you saved',
  '아직 저장된 여정이 없습니다': 'No saved journey yet',
  '새로 시작 — 슬롯 고르기': 'New game — choose a slot',
  '이어하기 — 슬롯 고르기': 'Continue — choose a slot',
  '가자미류': 'Flounders', '넙치류': 'Halibuts', '고등어류': 'Mackerels', '볼락류': 'Rockfishes', '전갱이류': 'Jacks',
  '방어류': 'Yellowtails', '멸치류': 'Anchovies', '오징어류': 'Squids', '문어류': 'Octopuses', '게류': 'Crabs',
  '새우류': 'Shrimps', '조기류': 'Croakers', '삼치류': 'Spanish mackerels', '기타어류': 'Other fish',
  '새로 시작': 'New game',
  '이어하기': 'Continue',
  '방을 열거나, 받은 코드로 참가하세요.': 'Open a room, or join with a code you were given.',
  '칸을 눌러 직접 입력합니다 · Enter 확정 · ESC 뒤로': 'Click a box to type · Enter to confirm · ESC to go back',
  '방을 여는 중…': 'Opening the room…',
  '준비됐습니다. 아래에서 들어가세요.': 'Ready. Go in from below.',
  '코드를 먼저 입력하세요.': 'Enter the code first.',
  '방을 찾는 중…': 'Looking for the room…',

  // ── 부팅 화면 ──
  '채비 중...': 'Rigging up...',
  '출조 준비 완료!': 'Ready to head out!',
  // 219차 — 로딩 가림막 단계 이름(ui/LoadingOverlay)
  '구성요소 불러오는 중': 'Loading components',
  '지도 불러오는 중': 'Loading maps',
  '인물 불러오는 중': 'Loading characters',
  '물고기 그림 불러오는 중': 'Loading fish art',
  '안내 그림 불러오는 중': 'Loading guide art',
  '소리 불러오는 중': 'Loading sounds',
  '게임 준비 중': 'Getting the game ready',
  '맵 불러오는 중': 'Loading the area',
  '맵 데이터 불러오는 중': 'Loading area data',
  '맵 그림 불러오는 중': 'Loading area art',
  '맵 그리는 중': 'Building the area',
  // 221차 — 재고 · 즐겨찾기 · 판매 수량
  '다리를 다쳐 자전거를 탈 수 없다 — 부목을 대고 나을 때까지 걷자': "Your leg is hurt — you can't ride. Splint it and walk until it heals.",
  '즐겨찾기': 'Favorites',
  '모두 담기': 'Add all',
  '품절': 'Sold out',
  '개 남음': ' left',
  '남은 수': 'In stock',
  '1개': '1',
  '판매 목록에 담기': 'Add to sell list',
  '오늘은 다 팔렸다 — 새벽에 다시 들어온다': 'Sold out today — restocked at dawn',
  '즐겨찾기에 넣었다': 'added to favorites',
  '즐겨찾기에서 뺐다': 'removed from favorites',
  '가지를 장바구니에 담았다': ' kinds put in the cart',
  '판매 목록에 담았다': 'added to the sell list',
  '위판 목록에 올렸다': 'added to the auction list',
  '그 물건은 위판에 올릴 수 없다.': "That can't go to the auction.",
  '몇 개 팔지 정하자.': 'Choose how many to sell.',
  '진열 칸 오른쪽 위 별을 누르면 여기에 모인다.': 'Click the star at the top-right of a shelf slot to collect it here.',
  '이 가게는 물건을 사들이지 않는다.': "This shop doesn't buy anything.",
  '쓰고 있는 장비는 먼저 벗어야 팔 수 있다.': 'Take off gear you are using before selling it.',
  '채집물은 팔 수 없다 (강원 조례).': "Foraged catch can't be sold (Gangwon ordinance).",
  '미완성 접시는 마저 담아야 값이 매겨진다.': 'Finish plating it first — unfinished plates have no price.',
  '이 물건은 팔 수 없다.': "This can't be sold.",
  '이 가게는 그 물건을 사지 않는다.': "This shop doesn't buy that.",
  '진열 칸 오른쪽 위 별을 누르면 이 가게 즐겨찾기에 들어간다. 장바구니는 가게를 나가면 비지만 즐겨찾기는 남는다.':
    'Click the star at the top-right of a slot to add it to this shop\'s favorites. The cart empties when you leave, but favorites stay.',
  '「즐겨찾기」에는 별을 단 물건만 모인다. 눌러서 장바구니에 담거나, 「모두 담기」로 한꺼번에 담는다.':
    'The Favorites tab only shows starred items. Click to put them in the cart, or use "Add all".',
  '가게마다 하루에 들여놓는 수가 있다. 칸에 남은 수가 보이고, 다 팔리면 새벽 4시에 다시 찬다. 작은 가게일수록 적다.':
    'Each shop stocks a set amount per day. The slot shows how many are left, and sold-out items come back at 4 a.m. Smaller shops keep less.',
  '팔 때는 가방의 물건을 이 창으로 끌어 놓아도 된다. 여러 개를 가진 물건은 몇 개 팔지 먼저 묻는다.':
    'To sell, you can also drag things from your bag onto this window. For stacks, it asks how many first.',
  '칸 오른쪽 위 별을 누르면 이 가게 즐겨찾기에 들어간다. 장바구니는 가게를 나가면 비지만, 즐겨찾기는 「즐겨찾기」 탭에 남는다. 가게마다 하루에 들여놓는 수가 있어 다 팔리면 새벽에 다시 찬다.':
    'The star at the top-right of a slot adds it to this shop\'s favorites. The cart empties when you leave, but favorites stay on the Favorites tab. Each shop stocks a set amount per day and restocks at dawn.',
  '팔 물건을 눌러 판매 목록에 담아 보자. 여러 개 가진 물건은 몇 개 팔지 먼저 묻는다. 가방에서 이 창으로 끌어 놓아도 된다.':
    'Click something to add it to the sell list. For stacks it asks how many first. You can also drag from your bag onto this window.',
  // 220차 — 상점 장바구니 · 종류 칩 · 찾기
  '장바구니': 'Cart',
  '판매 목록': 'Selling',
  '합계': 'Total',
  '사기': 'Buy',
  '팔기': 'Sell',
  '이름으로 찾기': 'Search by name',
  // 326차 — 늘어놓는 순서
  '기본 순서': 'Default order',
  '가나다순': 'Name (A–Z)',
  '값 싼 순': 'Price: low to high',
  '값 비싼 순': 'Price: high to low',
  '가벼운 순': 'Weight: light first',
  '무거운 순': 'Weight: heavy first',
  '가게가 늘어놓은 순서로 되돌렸다': 'Back to the shop\'s own order',
  '가나다순으로 늘어놓았다': 'Sorted by name',
  '값이 싼 것부터 늘어놓았다': 'Sorted by price, cheapest first',
  '값이 비싼 것부터 늘어놓았다': 'Sorted by price, most expensive first',
  '가벼운 것부터 늘어놓았다': 'Sorted by weight, lightest first',
  '무거운 것부터 늘어놓았다': 'Sorted by weight, heaviest first',
  '찾기 칸 옆 단추를 누르면 늘어놓는 순서를 바꾼다. 값이 싼 것부터, 가벼운 것부터처럼 고른다.':
    'The button next to the search box changes the order — cheapest first, lightest first and so on.',
  '찾기 칸 옆 단추를 누르면 늘어놓는 순서를 바꾼다. 값이 싼 것부터, 가벼운 것부터처럼 고르면 가게를 옮겨도 그 순서로 보인다.':
    'The button next to the search box changes the order — cheapest first, lightest first and so on. Your choice carries over to other shops.',
  '찾는 물건이 없다.': 'Nothing matches.',
  '담은 물건이 없다.': 'The cart is empty.',
  '팔 물건을 고르지 않았다.': 'Nothing picked to sell.',
  '가진 돈이 모자라다 — 수량을 줄이거나 빼자.': "Not enough money — lower the counts or take something out.",
  '살 물건을 눌러 장바구니에 담으세요.': 'Click items to put them in the cart.',
  '구매하기 탭에서 상품을 담으세요.': 'Put items in the cart on the Buy tab.',
  '팔 물건을 눌러 판매 목록에 담으세요.': 'Click items to add them to the sell list.',
  '판매하기 탭에서 팔 물건을 담으세요.': 'Add items to sell on the Sell tab.',
  '진열대에서 물건 하나를 눌러 장바구니에 담아 보자.': 'Click an item on the shelf to put it in the cart.',
  '담은 칸은 초록 테두리가 된다. 칸 아래 숫자가 값이다. 여러 개를 담을 수 있고, 다시 누르면 뺀다. 우클릭하면 자세한 정보가 뜬다.':
    'Items in the cart get a green frame. The number below is the price. You can add several, and clicking again takes one out. Right-click for details.',
  '담은 칸은 파란 테두리가 된다. 칸 아래 숫자가 값이다. 여러 개를 담을 수 있고, 다시 누르면 뺀다. 우클릭하면 자세한 정보가 뜬다.':
    'Items in the cart get a blue frame. The number below is the price. You can add several, and clicking again takes one out. Right-click for details.',
  '위쪽 칩을 누르면 그 종류만 보이고, 오른쪽 칸에 이름을 쳐서 찾을 수도 있다.':
    'Click a chip at the top to show only that kind, or type a name in the box on the right.',
  '위쪽 칩을 누르면 그 종류만 보이고, 오른쪽 칸에 이름을 쳐서 찾을 수 있다.':
    'Click a chip at the top to show only that kind, or type a name in the box on the right.',
  '아래 「구매」를 누르면 장바구니가 열린다. 줄마다 수량을 정하고 「사기」를 누르면 값을 치르고 가방에 들어온다. 사 보자.':
    'Press "Buy" below to open the cart. Set a count on each line and press "Buy" to pay — it goes into your bag. Try it.',
  '「구매」를 누르면 장바구니가 열리고 값을 치른다. 지금은 담은 물건 값이 가진 돈보다 많다.':
    'Pressing "Buy" opens the cart and you pay there. Right now the cart costs more than you have.',
  '팔 물건을 눌러 판매 목록에 담아 보자. 여러 개를 함께 담을 수 있다.': 'Click something to add it to the sell list. You can add several.',
  '「판매」를 누르면 판매 목록이 열린다. 수량을 확인하고 「팔기」를 누르면 값을 받는다. 팔아 보자.':
    'Press "Sell" to open the sell list. Check the counts and press "Sell" to get paid. Try it.',
  '이제 물건을 여러 개 한꺼번에 사고팔 수 있다. 칸을 누를 때마다 장바구니에 담기고, 다시 누르면 빠진다.':
    'You can now buy and sell several things at once. Each click puts an item in the cart; clicking again takes it out.',
  '「구매」 · 「판매」 옆 숫자는 담은 가짓수다. 누르면 줄마다 수량을 정하는 창이 열리고, 합계와 남는 돈을 보고 한 번에 거래한다.':
    'The number next to "Buy" / "Sell" is how many kinds you picked. Press it to set counts per line, check the total and what you will have left, and trade in one go.',
  // 219차 — 자전거 코치 · 프롤로그 안전망
  '자전거가 생겼다. [R]을 눌러 올라타 보자.': 'You have a bicycle now. Press [R] to hop on.',
  '걸을 때보다 두 배 빠르다. 가게에 들어가거나 낚시를 시작하면 저절로 내린다. 내릴 때도 [R]이다.':
    "It's twice as fast as walking. You get off on your own when you enter a shop or start fishing. [R] gets you off too.",
  '[이동] 자전거에 탔다 — 걸을 때보다 두 배 빠르다.': '[Move] On the bike — twice as fast as walking.',
  '[이동] 자전거에서 내렸다.': '[Move] Off the bike.',
  '지금 꼭 필요한 물건이다. 할 일을 마친 뒤에 정리하자.': "I still need this. I'll sort it out once I'm done.",
  '주머니 안쪽에서 어머니가 넣어 둔 비상금을 찾았다. 꼭 필요한 채비부터 사자.':
    'Found the emergency money Mom tucked into my inner pocket. Basic tackle first.',

  // ── 상세보기 (접시·과증식·어획물) ──
  '접시 크기': 'Plate size',
  '플레이팅 진행': 'Plating progress',
  '담긴 어종': 'Fish on the plate',
  '담긴 중량': 'Weight on the plate',
  '과증식': 'Overabundant',
  '독성': 'Venom',
  '구별': 'Telling it apart',
  '피해': 'Damage',
  '구제 수매': 'Cull buy-back',
  '식용': 'Edible',
  '비만도': 'Condition factor',

  // ── 장비창 · 전체 지도 · 도감 · 입질 ──
  '가방': 'Bag',
  '인벤토리 칸 확장 — 벗으려면 확장 칸을 먼저 비운다': 'Expands bag slots — empty the extra slots before taking it off',
  '생활용품점': 'General store',
  '약국': 'Pharmacy',
  '최대어': 'Biggest catch',
  '입질!': 'Bite!',
  '떠오름!': 'Rising!',

  // ── 출조 확인 모달 ──
  '요구 면허': 'Licence required',
  '주요 어종': 'Main species',
  '물때': 'Tide',
  '기온': 'Air temp',
  '수온': 'Water temp',
  '풍속': 'Wind',
  '스팟 종류': 'Spot type',
  '이동하기 ▶': 'Set out ▶',

  '장비 변경은 메인 메뉴의 장비실에서 할 수 있습니다.': 'You can change gear in the tackle room from the main menu.',


  // ── 179차 실렌더 스캔 보강 — 캐릭터 만들기 옵션값 ──
  '체형': 'Build', '피부': 'Skin', '얼굴': 'Face', '눈동자': 'Eyes', '입': 'Mouth',
  '눈동자 색': 'Eye colour', '눈동자 크기': 'Pupil size', '작게': 'Small',   // 330차 — '크게'는 위(설정)에 있다
  '머리': 'Hair', '머리 색': 'Hair colour', '수염': 'Beard', '복장': 'Clothes',
  '기본 상의': 'Starting top', '기본 하의': 'Starting bottoms',
  '남성': 'Male', '여성': 'Female',
  '계란형': 'Oval', '둥근형': 'Round', '사각형': 'Square',
  '미소': 'Smile', '진하게': 'Thick', '옅게': 'Thin', '있음': 'Yes', '없음': 'None',
  '단발 컷': 'Bob cut', '정면': 'Front', '정지': 'Idle', '걷기': 'Walk', '달리기': 'Run',
  '이름없는꾼': 'Nameless Angler',
  // 359차 — 캐릭터 만들기 탭 · 조절 막대 · 머리 모양 열둘 · 가리킴 가이드
  '몸': 'Body', '옷과 이름': 'Clothes & name', '나이': 'Age', '앞머리': 'Bangs', '눈 바로 위': 'Just above eyes', '눈썹 보이게': 'Show brows',
  '끝 모양': 'Hair ends', '일자': 'Straight', '아래로 좁게': 'Tapered', '아래로 퍼짐': 'Flared',
  '수염 모양': 'Beard style', '덥수룩': 'Full', '짧게': 'Short', '되돌리기': 'Reset',
  '낮게 묶음': 'Low ponytail', '트윈테일': 'Twin tails', '똥머리': 'Bun', '민머리': 'Bald',
  '머리 크기': 'Head size', '얼굴 두께': 'Face depth', '뒤통수 두께': 'Back of head', '눈 높이': 'Eye height', '눈 간격': 'Eye spacing',
  '코 높이': 'Nose height', '입 높이': 'Mouth height', '입 부분 두께': 'Muzzle', '턱 길이': 'Chin length', '목 길이': 'Neck length',
  '귀 앞뒤': 'Ear position', '귀 높이': 'Ear height', '귀 크기': 'Ear size', '체형 차이': 'Figure',
  '탭을 눌러 보세요': 'Try a tab', '끌어서 조절': 'Drag to adjust', '처음 모양으로': 'Back to default', '움직임 보기': 'See it move',
  '상의·하의는 입고 시작할 옷입니다. 나중에 가방에서 갈아입을 수 있습니다.\n색은 견본을 눌러 고르세요.':
    'The top and pants are what you start out wearing — you can change them from your bag later.\nPick colours by clicking a swatch.',

  // ── 스탯 (상태 창) ──
  '근력': 'Strength',
  '캐스팅 초기 힘 벡터를 키워 맞바람을 극복하고, 파이팅 시 최대 장력 허용치를 높입니다.':
    'Puts more force behind the cast so you punch through a headwind, and raises the tension you can hold in a fight.',
  '민첩': 'Dexterity',
  '캐스팅 게이지의 최적 타점 영역을 넓히고, 드랙 미세 조정 완충 시간을 늘립니다.':
    'Widens the sweet spot on the casting gauge and gives you longer to fine-tune the drag.',
  '평형감각': 'Balance',
  '파고로 발판이 흔들릴 때 캐스팅 조준점이 흐트러지는 요동을 보정합니다.':
    'Steadies your aim when the swell has the ground moving under you.',
  '조석 해석력': 'Tide reading',
  '물때 사이클과 조류 속도를 해석해 최적 활성 수심대(상/중/하) 힌트를 제공합니다.':
    'Reads the tide cycle and current speed to hint at the depth band the fish are working.',

  // ── 인벤토리 탭 · 필드 채팅 ──
  '퀘스트': 'Quest',
  '[ENTER] 대화 입력 (혼자 하는 중)': '[ENTER] Chat (playing alone)',
  '메인 메뉴': 'Main menu',
  '다시 시도': 'Try again',
  '맵 데이터를 불러오지 못했습니다\n잠시 뒤 다시 시도해 주세요': 'Could not load the map data\nPlease try again in a moment',


  // ── 할 일 난이도 (일지 우측 열) ──
  '대화': 'Talk', '수월': 'Light', '보통': 'Normal', '까다로움': 'Demanding', '고난도': 'Severe',
  // ── 숙련도 행동명 ──
  '캐스팅': 'Casting', '손질': 'Butchery', '회썰기': 'Slicing', '조리': 'Cooking', '채집': 'Foraging',
  // ── 채비 소모품 이름 ──
  '면도래 8호': 'Barrel swivel #8',   // 구세이브 이름(192차에 핀 도래 8호로 바로잡음)

  // ── 1인칭 파이팅 안내 ──
  '여 박기! 릴링을 멈추고 ↑를 꾹 눌러 버티세요!': 'It’s diving for the rocks! Stop reeling and hold ↑ to ride it out!',
  '몸을 비틀며 요동칩니다 — 텐션이 출렁이니 안전대를 지키세요':
    'It’s thrashing and twisting — the tension swings, so keep it in the safe band',
  // ── 186차 집 실내 안내 ──
  '[F] 살펴보기': '[F] Look',
  '아버지 집이다. 떠날 때 모습 그대로다. 우선 하나씩 둘러보자.': "Dad's house. Everything is just as it was when I left. Let me look around, one thing at a time.",
  '대충 다 둘러봤다. 궁금한 게 있으면 가구 앞에서 [F]로 다시 살펴보면 된다.': "That's about everything. If I want another look, I can stand by something and press [F].",
  '들어온 문. 밖으로 나가려면 문 앞에서 [F]를 누르거나 ESC를 누르면 된다.': 'The door I came in through. To go outside, press [F] in front of it, or press ESC.',
  '화분 하나가 아직 살아 있다. 누가 물을 주고 있었던 모양이다.': 'One potted plant is still alive. Someone must have been watering it.',
  '낡은 소파. 아버지는 여기서 라디오 물때 방송을 켜 놓고 졸곤 했다.': 'The old sofa. Dad used to doze off here with the tide report on the radio.',
  '수납 선반. 낚시 잡지 몇 권과 쓰다 만 채비 상자가 그대로 올려져 있다.': 'A storage shelf. A few fishing magazines and a half-used tackle box, right where he left them.',
  '냉장고는 아직 돌아간다. 위칸은 얼리고 아래칸은 차게 둔다.\n[F]로 열어 잡은 고기나 먹을 것을 넣어 두면, 넣어 둔 동안은 상하지 않는다.': "The fridge still runs. The top freezes, the bottom keeps things cold.\nOpen it with [F] — fish or food kept inside won't spoil while it's in there.",
  '개수대에서 수돗물이 나온다. 요리할 때 물 걱정은 없겠다.\n개수대나 가스레인지 앞에서 [F]를 누르면 요리를 시작한다.': "The sink has running water. No worrying about water when I cook.\nPress [F] at the sink or the stove to start cooking.",
  '가스레인지 두 구. 집 화구는 가스가 떨어질 일이 없다.\n[F]로 조리를 시작한다 — 재료는 가방에서 꺼내 넣는다.': "A two-burner gas stove. The gas here never runs out.\nPress [F] to start cooking — ingredients come out of my bag.",
  '식탁. 둘이 앉으면 딱 맞는 크기다. 밥은 늘 여기서 먹었다.': 'The table. Just the right size for two. We always ate here.',
  '러그 위에서 고양이가 자고 있다. 누가 밥을 챙겨 줬던 걸까. 이제는 내 몫이겠지.': "A cat is asleep on the rug. Who was feeding it? I suppose that's my job now.",
  '아버지 침대. 이불 끝이 반듯하게 접혀 있다.\n침대 발치에서 [F]를 누르면 쉴 수 있다. 오늘 한 일을 기록(저장)하는 것도 이 침대에서만 된다.': "Dad's bed. The edge of the blanket is folded neatly.\nPress [F] at the foot of the bed to rest. This bed is also the only place to record (save) the day.",
  '머리맡 협탁. 안경을 늘 두던 자리에 먼지만 앉았다.': 'The bedside table. Only dust where he always kept his glasses.',
  '서랍장 위 스탠드가 아직 켜진다. 서랍 안에는 아버지 옷가지가 그대로다.': "The lamp on the dresser still turns on. His clothes are still in the drawers.",
  '벽시계는 멈추지 않고 가고 있다. 누가 건전지를 갈아 두었나.': 'The wall clock is still ticking. Someone must have changed the battery.',
  '벽 선반의 책. 물때표, 어류 도감, 손때 묻은 매듭 책.': 'Books on the wall shelf. Tide tables, a fish guide, a well-thumbed book of knots.',
  '창 너머로 바다 냄새가 들어온다. 여기서도 파도 소리가 들린다.': 'The smell of the sea drifts in through the window. I can hear the waves from here, too.',
};

/** 수치·이름이 끼어 있는 문장 (캡처는 `applyTemplate`이 다시 번역한다) */
/** 221차 — 「이름(까닭), …」 못 산 목록 */
function shopFailEn(list: string, tr: (s: string) => string): string {
  return list.split(', ').map((x) => {
    const m = /^(.+)\((다 팔림|가방에 자리 없음)\)$/.exec(x);
    if (!m) return tr(x);
    return `${tr(m[1])} (${m[2] === '다 팔림' ? 'sold out' : 'no room in the bag'})`;
  }).join(', ');
}

export const EN_UI_RULES: [RegExp, (m: RegExpMatchArray, tr: (s: string) => string) => string][] = [
  // 252차 — 메인 메뉴 시세 띠(MainMenuScene.buildTickerMessages) 네 가지 줄
  [/^\[([^\]]+)\] (.+) \| 낚시하기 (.+)$/, (m, tr) => `[${tr(m[1])}] ${m[2].split(' · ').map((x) => tr(x)).join(' · ')} | Fishing ${tr(m[3])}`],
  [/^\[(.+) 경락 시세\] (.+)$/, (m, tr) => `[${tr(m[1])} auction prices] ${m[2].split(' · ').map((x) => {
    const r = /^(\d+)위 (.+) ([\d,]+)원\/kg (▲\d+%|▼\d+%|보합)$/.exec(x);
    return r ? `#${r[1]} ${tr(r[2])} ₩${r[3]}/kg ${r[4] === '보합' ? 'flat' : r[4]}` : tr(x);
  }).join(' · ')}`],
  [/^\[(.+) 어획량(?: ([\d.]+))?\] (.+)$/, (m, tr) => `[${tr(m[1])} catch${m[2] ? ` ${m[2]}` : ''}] ${m[3].split(' · ').map((x) => {
    const r = /^(.+) ([\d,]+)(톤|kg)$/.exec(x);
    if (!r) return tr(x);
    let name = tr(r[1]);
    if (/[가-힣]/.test(name) && r[1].endsWith('류')) { const base = tr(r[1].slice(0, -1)); if (!/[가-힣]/.test(base)) name = `${base} family`; }
    return `${name} ${r[2]}${r[3] === '톤' ? ' t' : ' kg'}`;
  }).join(' · ')}`],
  [/^\[(.+) 입질 전망\] (.+)$/, (m, tr) => `[${tr(m[1])} bite outlook] ${m[2].split(' · ').map((x) => {
    const r = /^(.+)\((.+)·(.+)\) (\d+)%$/.exec(x);
    // 서식 · 수심층은 짧은 낱말이라 사전 키로 두지 않는다(다른 화면과 겹침 — 247차 함정) — 이 줄에서만 바꾼다
    const hab: Record<string, string> = { '여밭·암초': 'reef', '모래': 'sand', '진흙': 'mud', '혼합 지형': 'mixed', '외양 회유': 'open water', '구조물': 'structures' };
    const layer: Record<string, string> = { '상층': 'upper', '중층': 'mid', '저층': 'bottom' };
    return r ? `${tr(r[1])} (${hab[r[2]] ?? tr(r[2])} · ${layer[r[3]] ?? tr(r[3])}) ${r[4]}%` : tr(x);
  }).join(' · ')}`],
  // 229차 — 표지판 · 패류독소 · 알 밴 암컷 · 벌금
  [/^어기면 잡은 것을 빼앗기고 벌금을 뭅니다 — 적게는 ([\d,]+)원, 가진 것이 많으면 ([\d,]+)원까지입니다\. 벌금을 내지 못하면 더는 이 바다에 설 수 없습니다\.$/, (m) => `Break it and your catch is seized and you are fined — at least ${m[1]} won, up to ${m[2]} won if you hold a lot. If you cannot pay the fine, you can no longer stand on this sea.`],
  [/^패류독소 채취 금지 발령 중\((.+)\) — 홍합 · 바지락 · 굴을 먹지 마십시오\. 익혀도 독은 남습니다\.$/, (m) => `Shellfish-toxin ban in force (${m[1]}) — do not eat mussels · clams · oysters. Cooking does not remove the toxin.`],
  [/^(.+)를 뒤집어 보니 배딱지가 둥글고 넓다\. 암컷이다\.$/, (m, tr) => `Turning the ${tr(m[1])} over, the abdomen is round and wide. A female.`],
  [/^(.+) ([\d.]+)cm — 배딱지에 알을 품은 암컷, 놓아주었다$/, (m, tr) => `${tr(m[1])} ${m[2]}cm — a female carrying eggs under her abdomen, released`],
  [/^\[파산\] 벌금 ([\d,]+)원 — 그만한 돈이 없다$/, (m) => `[Bankrupt] Fine ${m[1]} won — I do not have that kind of money`],
  [/^\[단속\] 소문이 돈다 — 바다 평판 (-?[\d.]+) · 항구 신뢰 (-?[\d.]+)$/, (m) => `[Patrol] Word gets around — sea standing ${m[1]} · harbour trust ${m[2]}`],
  [/^\[어장\] 적발되면 벌금 ([\d,]+)~([\d,]+)원 — 낼 돈이 없으면 파산이다$/, (m) => `[Fishery] If caught, the fine is ${m[1]}–${m[2]} won — if you cannot pay you are bankrupt`],
  [/^\[주의\] 패류독소 채취 금지 기간\((.+)\)에 캔 (.+) — 익혀도 독이 남는다\. 먹으면 탈이 날 수 있다$/, (m, tr) => `[Caution] ${tr(m[2])} gathered during the shellfish-toxin ban (${m[1]}) — toxin survives cooking. Eating it may make you sick`],
  [/^(.+) ([\d.]+)cm — 법정 크기\(([\d.]+)cm\) 미달, 놓아주었다$/, (m, tr) => `${tr(m[1])} ${m[2]}cm — under the legal size (${m[3]}cm), released`],
  [/^뜯으면 미끼용 크릴 (\d+)마리$/, (m) => `Opens into ${m[1]} bait krill`],
  [/^미끼용 백크릴 (\d+)마리 \(녹인 뒤\)$/, (m) => `${m[1]} bait krill (once thawed)`],
  // 179차 — 겹침 선택 창 머리말 · 바닥의 물건 수량
  [/^\[F\] 상호작용 — (\d+)가지$/, (m) => `[F] Interact — ${m[1]} options`],
  [/^(\d+)가지$/, (m) => `${m[1]} options`],
  [/^모두 닫기 \((\d+)\)$/, (m) => `Close all (${m[1]})`],
  [/^(.+)의 심부름용 얼음 상자가 없습니다$/, (m, tr) => `You don't have ${tr(m[1])}'s errand ice crate`],
  [/^(.+)을\(를\) 발밑에 내려놓았습니다 — \[F\]로 회수$/, (m, tr) => `Put ${tr(m[1])} down at your feet — [F] to take it back`],
  [/^(.+) ×(\d+)$/, (m, tr) => `${tr(m[1])} ×${m[2]}`],
  [/^(.+) 채집하기$/, (m, tr) => `Forage ${tr(m[1])}`],
  [/^(.+) 줍기$/, (m, tr) => `Pick up ${tr(m[1])}`],
  // 이름 조각에 `·`/`›`가 있으면 합성 문장(도움말 트리 「· 사람과 대화하기」 · 경로 줄)이다 — 잡지 않고 쪼개기에 맡긴다 (187차)
  // 214차 — 집에 있는 사람(문 두드리기)
  [/^\[F\] ([^·›]+) — 문 두드리기$/, (m, tr) => `[F] ${tr(m[1])} — Knock`],
  [/^([^·›]+) — 문 두드리기$/, (m, tr) => `${tr(m[1])} — Knock`],
  [/^([^·›]+)과 대화하기$/, (m, tr) => `Talk to ${tr(m[1])}`],
  [/^([^·›]+)와 대화하기$/, (m, tr) => `Talk to ${tr(m[1])}`],
  // 1인칭 — 제압 후 남은 거리
  [/^제압 완료! 릴링으로 끌어오세요 — 남은 ([\d.]+)m$/, (m) => `Subdued! Reel it in — ${m[1]}m to go`],
  // 179차 — 원줄·목줄 스풀 이름 (브랜드 · 재질 · 호수 · 길이)
  [/^AMSTRONG (합사|카본|나일론) (원줄|목줄) (\d+(?:\.\d+)?)호 · (\d+)m$/, (m) => {
    const mat = { '합사': 'braid', '카본': 'fluorocarbon', '나일론': 'nylon' }[m[1]] ?? m[1];
    const line = m[2] === '원줄' ? 'main line' : 'leader';
    return `AMSTRONG ${mat} ${line} #${m[3]} · ${m[4]}m`;
  }],
  // 179차 — 스킬 숙련도 안내 (행동명이 끼어든다)
  [/^숙련도 필요 — 배운 뒤 (.+?)\(으\)로 채워야 효과가 납니다 \(레벨 0 = 효과 0 … 4 = 100% · 5 = 115%\)$/,
    (m, tr) => `Needs practice — once learned you fill it by ${tr(m[1])} (level 0 = no effect … 4 = 100% · 5 = 115%)`],
  // 캐스팅·장비 로그
  [/^\[요령\] (.+)$/, (m, tr) => `[Knack] ${tr(m[1])}`],
  [/^힘을 아껴 캐스팅했습니다$/, () => 'You cast without spending the effort'],
  [/^\[장비\] (.+)$/, (m, tr) => `[Gear] ${tr(m[1])}`],
  [/^찌가 깨졌습니다 — 여유분으로 교체하세요\.$/, () => 'Your float cracked — swap in a spare.'],
  // 220차 — 장바구니 거래 결과
  [/^(\d+)가지 구매 완료 \(-(.+)원\)$/, (m) => `Bought ${m[1]} kinds (-₩${m[2]})`],
  [/^(\d+)가지 판매 완료 \(\+(.+)원\)$/, (m) => `Sold ${m[1]} kinds (+₩${m[2]})`],
  [/^(.+) 구매 완료 · 못 산 것: (.+)$/, (m, tr) => `${tr(m[1])} bought · couldn't buy: ${shopFailEn(m[2], tr)}`],
  [/^못 산 것: (.+)$/, (m, tr) => `Couldn't buy: ${shopFailEn(m[1], tr)}`],
  [/^(.+) 판매 완료 · 팔지 못한 것: (.+)$/, (m, tr) => `${tr(m[1])} sold · could not sell: ${m[2]}`],
  [/^팔지 못한 것: (.+)$/, (m) => `Could not sell: ${m[1]}`],
  [/^구매 \((\d+)\)$/, (m) => `Buy (${m[1]})`],
  // 221차 — 재고 · 즐겨찾기
  [/^(\d+)개 남음$/, (m) => `${m[1]} left`],
  [/^남은 수 (\d+)$/, (m) => `In stock ${m[1]}`],
  [/^(\d)짜$/, (m) => `${m[1]}0 cm+`],
  [/^(\d)미터(?: (\d+))?짜리$/, (m) => `${m[1]}.${(m[2] ?? '00').slice(0, 1)} m+`],
  [/^즐겨찾기 (\d+)$/, (m) => `Favorites ${m[1]}`],
  [/^(\d+)가지를 장바구니에 담았다$/, (m) => `Put ${m[1]} kinds in the cart`],
  [/^(.+) ×(\d+) — 판매 목록에 담았다$/, (m, tr) => `${tr(m[1])} ×${m[2]} — added to the sell list`],
  [/^(.+) — 즐겨찾기에 넣었다$/, (m, tr) => `${tr(m[1])} — added to favorites`],
  [/^(.+) — 즐겨찾기에서 뺐다$/, (m, tr) => `${tr(m[1])} — removed from favorites`],
  [/^(.+) — 위판 목록에 올렸다$/, (m, tr) => `${tr(m[1])} — added to the auction list`],
  [/^판매 \((\d+)\)$/, (m) => `Sell (${m[1]})`],
];
