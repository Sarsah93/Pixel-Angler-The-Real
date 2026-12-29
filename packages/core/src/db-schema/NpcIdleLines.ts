/**
 * @file NpcIdleLines.ts
 * @description 평소 인사말 — 말을 걸면 첫마디. 할 이야기(소식 · 의뢰 · 일감)가 없을 때 나온다.
 *
 * 413(2) — 「…」만 하던 34명을 채웠다. 말투는 `.agents/STORY_SPEC_v4.md` §8-4 표 · 소리 내어 읽어 어색하지 않은 말만.
 * 이야기를 앞지르지 않는다 — 아직 모를 사정(상실 · 스승 · 정체)은 넣지 않는다.
 */

export const NPC_IDLE: Readonly<Record<string, readonly [ko: string, en: string]>> = {
  okseon: ['할 일 없으면 얼음이나 날라. 울 시간에.', 'If you\'ve nothing to do, haul ice. Instead of crying.'],
  hyeonsu: ['굴러들어온 애가 아직도 있네.', 'The stray is still here.'],
  coop: ['실습생은 공동작업 시간에 맞춰 오도록.', 'Trainees come on time for community work.'],
  tak_mansu: ['대는 손에 맞아야 대다. 손을 보자.', 'A rod must fit the hand. Show me yours.'],
  tak_saebyeok: ['할아버지 지금 대나무 고르고 있어. 옆에서 떠들면 혼나거든.', "Grandpa's choosing bamboo right now. He gets mad if you make noise."],
  kang_ducheol: ['이 매듭이… 자꾸 풀리는데 말이지.', 'This knot… it keeps coming undone.'],
  baram: ['바람 부는 쪽으로 가면 돼.', 'Just go where the wind blows.'],
  // 286차 — 서귀포 해녀 모녀
  bu_sundeok: ['물질하는 사람한테 허리는 다라. 누워 있으니 바다가 더 멀어.', "For a diver, the back is everything. Lying here, the sea feels farther away."],
  kang_haesol: ['물때표는 엄마보다 내가 더 잘 봐요. …그건 엄마도 알아요.', "I read the tide table better than Mom does. ...She knows it, too."],
  // 청초고 방파제부
  bae_nuri: ['낚으면 먹는다! 그게 우리 부 모토예요.', 'Catch it, eat it! That\'s our club motto.'],
  ha_sua: ['부장님이 또 불판부터 챙겼어요. 아직 한 마리도 안 잡혔는데.', "Our president packed the grill first, again. We haven't caught a single fish yet."],
  mo_jinju: ['…네. 지금 물 보고 있어요.', "...Yes. I'm watching the water."],
  // 부산
  seo_harin: ['아, 잠깐만요! 카메라 끄고요. …네, 이제 말씀하세요.', 'Oh, one second! Let me turn the camera off. ...Okay, go ahead.'],
  na_gibeom: ['…아, 네. 안녕하세요. 채비 고치고 있었어요.', '...Oh, hi. I was just fixing my rig.'],
  go_hosu: ['이거 농구공이요? 아, 그냥 버릇이에요. 손이 허전하거든요!', "This basketball? Oh, it's just a habit. My hands feel empty without it!"],
  mo_taejo: ['어, 왔어? 말은 던지면서 하자. 너도 저쪽에 던져.', "Oh, you're here? Let's talk while we cast. You throw over there."],
  baek_haneul: ['저 머리 괜찮아요? 바닷바람 때문에 자꾸 눌리네요.', 'Does my hair look all right? The sea breeze keeps flattening it.'],
  yeo_gangsan: ['졸업하고도 여기 오고 있지. 후배들한테는 비밀이야.', "I graduated, and I still come here. Don't tell the juniors."],
  jim_kang: ['어, 왔어? 루어 상자 뒤지는 중이야. 밟지 마.', "Oh, it's you. I'm going through my lure boxes. Don't step on anything."],
  yu_harang: ['어서 오세요! 아, 방송 켠 거 아니에요. 그냥 연습하고 있었거든요.', "Welcome! Oh, I'm not live. I was just practicing."],
  ha_nui: ['거기 톱밥 조심해요. 고칠 거 있으면 이쪽에 두고요.', 'Watch the sawdust there. If something needs fixing, leave it here.'],
  chae_surim: ['손 씻고 오셨죠? 수조 만지기 전에는 꼭 씻으셔야 돼요.', 'You washed your hands, right? You have to, before touching the tanks.'],
  // 울산 · 포항
  go_manseok: ['뭐야. 배 탈 거냐.', "What is it. You getting on the boat?"],
  go_haena: ['아빠 지금 엔진 보고 계세요. 말 걸면 대답을 반만 하실 거예요.', "Dad's checking the engine. He'll only half answer if you talk to him."],
  han_bom: ['배고프죠? 저는 아까부터 배고팠어요!', "You're hungry, right? I've been hungry for ages!"],
  lee_suyeon: ['…안녕하세요. 봄이는 저기 있어요.', '...Hello. Bom is over there.'],
  namgung_hyeon: ['재고 맞추는 중이다. 용건 있으면 짧게 해.', "I'm checking the stock. If you need something, keep it short."],
  // 거제 · 여수
  chae_geumja: ['출항 전이라 좀 바빠요. 그래도 말씀하세요.', "I'm a bit busy before we head out. But go ahead."],
  chae_pado: ['안녕하세요! 앗, 거기 줄 밟으셨어요. …아니다, 제가 늘어놓은 거예요!', "Hello! Oh, you're standing on the rope. ...No, wait, I'm the one who left it there!"],
  oh_gayun: ['아… 안녕하세요. 쉬는 시간에 잠깐 바다 보러 나왔어요.', 'Oh... hello. I came out to look at the sea on my break.'],
  jeong_umi: ['어서 와요. 물 끓고 있는데, 차 한잔하고 가요.', "Come on in. The water's boiling. Stay for a cup of tea."],
  // 태안
  song_gibaek: ['허허, 왔나? 바닥 삐걱거리는 데는 밟지 마. 배가 나만큼 늙었어.', "Heh, you came? Don't step where the floor creaks. This boat's as old as I am."],
  ma_gamgi: ['쉿, 혹시 편집자가 보낸 분은 아니죠? 아니면 됐어요, 앉으세요.', "Shh. My editor didn't send you, did they? No? Then have a seat."],
  // 제주
  oh_serin: ['연습하던 참이에요! 한 번만 더 던지고요.', "I was just practicing! One more cast."],
  mara: ['…안녕하세요. 저는 그냥 구경하는 거예요.', "...Hello. I'm only watching."],
  yu_ria: ['어머, 저 알아보신 거예요? …아니면 됐고요. 안녕하세요.', 'Oh, did you recognize me? ...Never mind, then. Hello.'],
  dan_cheolho: ['잠깐만 던지고 들어간다고 했는데, 벌써 세 시간째예요.', "I said I'd only fish for a minute. That was three hours ago."],
  ha_minji: ['안녕하세요! 파도 소리 들으면서 박자 맞추고 있었어요.', 'Hello! I was keeping time with the waves.'],
  // 울릉 · 독도
  oh_sera: ['어서 와요. 우유는 배가 떠야 들어와요. 있을 때 사 가요.', 'Welcome. Milk only comes when the ferry runs. Buy it while we have it.'],
  yeon_taeo: ['…왔어요? 거기 앉아도 돼요.', "...You're here? You can sit there."],
  seok_dokgu: ['나 숙제 아직 안 했어. 근데 할아버지한테는 말하지 마!', "I haven't done my homework yet. But don't tell Grandpa!"],
  seok_daeyang: ['오늘 바람은 벌써 적어 뒀네. 자네, 너무 오래 있지는 말게.', "I've already written down today's wind. Don't stay out too long."],
  // 속초 — 감시원 · 찌 가게 두 집(254차)
  oh_sechan: ['해파리 보이면 만지지 말고 저한테 알려 주세요.', "If you see a jellyfish, don't touch it. Just let me know."],
  mun_pilgu: ['찌는 물에 세워 봐야 안다. 가게에서 들여다봐서는 몰라.', 'You only know a float once it\'s standing in the water. Peering at it in a shop tells you nothing.'],
  cha_yeongbae: ['어서 와요. 찌는 잃어버리는 물건이니까, 싸고 잘 보이면 돼요.', 'Come on in. Floats are things you lose, so cheap and easy to see is what counts.'],
};
