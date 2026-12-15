# tools/prerender — 탑다운 오브젝트 3D 프리렌더(348 시안 · `.agents/PRERENDER_ART_SPEC.md`)

| 파일 | 하는 일 |
|---|---|
| `tree_broadleaf.py` | 넓은잎 가로수 3D 모형(기본 크기 = 캐릭터의 3배)(줄기 · 뿌리 · 가지 · 잎 송이 — 부위마다 이름) · 게임 빗각 정사영 렌더(Cycles) · 송이 덩어리 빛 · 재질 평면 · three.js용 삼각형 배열. `--variant full | stump | log` |
| `three_render.cjs` | 같은 모형 · 같은 카메라를 three.js(헤드리스 크롬 · SwiftShader)로 렌더 |
| `pixelize.py` | 렌더 → 1px 도트(세로 1/sin e 늘림 · 지역 팔레트 · 짙은 테). `render`(①②) · `hand`(③ 손그림 규칙) |
| `common.py` | 소품 공통 — 재질(팔레트 램프 이름) · 상자 · 깎은 상자 · 원기둥 · 관 · 잎 카드 · 게임 빗각 카메라 · 재질 평면 · 삼각형 배열 |
| `props_block.py` | 한 블록 소품 — `--obj house | bush | bench | lamp | ground`(땅은 화면 640 × 420 한 장) |
| `trees.py` | 348 게임 반영 ① — 게임 나무 · 풀 소품 id마다 3D 모형(넓은잎 5 · 원뿔 침엽수 2 · 큰 소나무 · 관목 · 덤불 · 꽃). `--yaw`로 세로축만 돌린 각도 |
| `bake_game_trees.py` | ①을 게임에 싣는다 — id × 각도 셋(0 · 120 · 240도)을 굽고 `public/prerender/trees/<id>_<0~2>.png` + 표 `src/data/PrerenderTreeArt.ts`(자동 생성) |
| `props.py` | 349 게임 반영 ② — 길가 · 물가 소품 27종 3D 모형(앞 = 남쪽) · `--yaw` |
| `bake_game_props.py` | ②를 게임에 싣는다 — 바라보는 쪽 4(0 · 90 · 180 · 270) · 둥근 것 3 · 한 장 → `public/prerender/props/` + 표 `src/data/PrerenderPropArt.ts` |
| `model_js.py` | 시안 페이지 3D 보기용 `model.js`(위치 int16 · 색 uint8) |

## 돌리는 법

```bash
# Blender는 파이썬 모듈(bpy 5.3 · 파이썬 3.13)로 — 가상 환경에 설치
uv venv -p 3.13 bpyenv && VIRTUAL_ENV=$PWD/bpyenv uv pip install bpy numpy pillow
OUT=<폴더>
bpyenv/bin/python tools/prerender/tree_broadleaf.py --out $OUT --variant full      # stump · log도 같은 식
node tools/prerender/three_render.cjs $OUT full <three r128 three.min.js>
python3.13 tools/prerender/pixelize.py $OUT full                                    # full_render.png · full_hand.png
python3.13 tools/prerender/pixelize.py $OUT full --lit $OUT/full_lit3.png --tag _three
```

- 컨테이너에는 GPU가 없다 — 워크벤치 엔진은 못 쓰고(EGL 없음) 재질 평면도 Cycles 평면 발광으로 굽는다.
- 1 블렌더 단위 = 게임 화면 1px. 카메라 46.77° 정사영 + 세로 1/sin e = 게임 빗각(깊이 1 · 높이 0.94).
- 결과 시안: `docs/artifacts/prerender348/` → https://claude.ai/artifact/WA2LiCeLkQnxyJKYBSad55

## 게임 나무 · 풀 다시 굽기(348 ①)

```bash
python3.13 tools/prerender/bake_game_trees.py --bpy bpyenv/bin/python --three <three r128 three.min.js> [--work <작업 폴더>] [--only tree,pine_m]
```

- id 11 × 각도 3 = 33장(약 250KB) · 약 2분. 모양을 고치면 `trees.py`의 그 함수(broad · cone · pine · low · shrub · flowers)와 `SPEC` 표(배율 · 씨앗 · 잎 재질)를 고친다.
- 각도는 모형만 세로축으로 돈다 — 빛 · 카메라는 그대로라 밝은 쪽은 늘 왼쪽이다(사용자 제안 — 「좌로 얼만큼 돌리느냐에서 같은 나무라도 다르게」).
- 게임은 자리 해시로 각도를 고른다(`PropArt.prerenderPick`). 흔들림은 불투명 칸만 줄마다 밀고 그림자(반투명)는 제자리(`prerenderSwayTextures`).

## 홈타운 건물 · 마당 소품(386)

```bash
python3.13 tools/prerender/bake_game_buildings.py --bpy bpyenv/bin/python --three <three r128 three.min.js> --hometown
python3.13 tools/prerender/bake_game_props.py --bpy bpyenv/bin/python --three <three r128 three.min.js> --only well,deck,mailbox,busstop
```

- 홈타운은 칸 20px 레거시 맵이다 — `buildings.py --tile 20`으로 '#' 발자국에 딱 맞춰 굽는다(집 8 × 5칸 · 보건소 7 × 4칸 — `bake_game_buildings.py` `HOMETOWN` 표).
- 전부 굽기(`--only` · `--keys` 없음)에도 홈타운 둘을 함께 굽는다. 발자국 크기를 바꾸면 `HOMETOWN` 표와 core `HOMETOWN_OBJECTS`를 같이 고친다.
