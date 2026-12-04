/**
 * @file flowers.cjs
 * @description 356차 — 바닷가 들꽃 8종의 가방 · 도감 그림(한 송이 — 작물 초상 화풍). 아이템 id = core 종 id(`flower_*`), 텍스처 키 `flowerimg_<id>`.
 *  생성 `NODE_USE_ENV_PROXY=1 node tools/gemini_item_art.cjs --group flowers --out <폴더>` · 설치 `--install --group flowers` → `node tools/item_cards.cjs`.
 *  그림 한 장 = 꺾은 꽃 한 송이(가방 칸 하나) — 줄기 짧게 · 잎 한두 장 · 바구니 · 화병 · 글자 없음. 동백은 송이째 떨어진 꽃(줄기 없음).
 */
'use strict';

const REF_PLANT = ['food assets/crops/asis/crop_strawberry.png', 'food assets/crops/asis/crop_lettuce.png', 'food assets/crops/asis/crop_potato.png'];
const f = (id, nameKo, nameEn, look) => ({ ids: [id], file: `${id}.png`, nameKo, nameEn, aspect: '1:1', refs: REF_PLANT, look });

module.exports = {
  flowerimg_flower_haedanghwa: f('flower_haedanghwa', '해당화', 'Beach rose',
    '꺾은 해당화 한 송이: 진분홍(마젠타에 가까운) 꽃잎 다섯 장이 넓게 펼쳐진 홑꽃, 가운데 노란 수술 다발. 짧은 초록 줄기에 잔가시, 주름진 깃꼴 잎 두 장. 비스듬히 위에서 본 모습.'),
  flowerimg_flower_gaetmekkot: f('flower_gaetmekkot', '갯메꽃', 'Beach morning glory',
    '꺾은 갯메꽃 한 송이: 연분홍 나팔꽃(깔때기 모양, 가장자리로 갈수록 연해지고 꽃 목은 흰빛, 다섯 줄 연한 줄무늬). 짧은 덩굴 줄기에 반들반들한 콩팥 모양 잎 한 장. 비스듬히 위에서 본 모습.'),
  flowerimg_flower_wonchuri: f('flower_wonchuri', '원추리', 'Daylily',
    '꺾은 원추리 꽃 한 송이: 진한 주황색 나리꽃(꽃잎 여섯 장이 뒤로 살짝 젖혀짐, 가운데로 갈수록 노랗고 꽃잎마다 가운데 연한 줄), 길게 나온 수술. 매끈한 초록 꽃대 한 토막과 옆에 길쭉한 봉오리 하나.'),
  flowerimg_flower_suguk: f('flower_suguk', '수국', 'Hydrangea',
    '꺾은 수국 꽃송이 하나: 작은 네 잎 꽃 수십 개가 뭉친 둥근 공 모양 꽃덩이, 하늘색 ~ 연보라 빛(군데군데 연분홍). 짧은 초록 줄기와 톱니 있는 넓은 잎 한 장.'),
  flowerimg_flower_haeguk: f('flower_haeguk', '해국', 'Seashore aster',
    '꺾은 해국 한 가지: 연보라 들국화 세 송이(가는 꽃잎이 빽빽한 데이지형, 가운데 노란 동그라미). 짧은 줄기에 두툼하고 솜털 있는 주걱 모양 잎 두세 장.'),
  flowerimg_flower_gujeolcho: f('flower_gujeolcho', '구절초', 'Korean chrysanthemum',
    '꺾은 구절초 한 송이: 흰 들국화(꽃잎 끝이 아주 연한 분홍빛, 가운데 노란 동그라미), 가늘고 긴 초록 줄기 한 토막과 잘게 갈라진 깃꼴 잎 한 장. 흰 꽃잎은 흰 배경과 구분되게 연한 회색 윤곽과 그늘을 넣는다.'),
  flowerimg_flower_yuchae: f('flower_yuchae', '유채꽃', 'Canola flower',
    '꺾은 유채꽃 한 줄기: 곧은 초록 줄기 끝에 작은 샛노란 네 잎 꽃이 둥글게 모여 핀 꽃송이, 아래쪽엔 아직 안 핀 초록 봉오리 몇 개. 푸른빛 도는 잎 한 장이 줄기를 감싼다.'),
  flowerimg_flower_dongbaek: f('flower_dongbaek', '동백꽃', 'Camellia',
    '땅에 송이째 떨어진 동백꽃 한 송이: 짙은 붉은 꽃잎 대여섯 장이 컵 모양으로 겹쳐 있고 가운데 노란 수술 다발이 통 모양으로 솟음. 줄기 · 잎 없이 꽃 한 송이만. 비스듬히 위에서 본 모습.'),
};
