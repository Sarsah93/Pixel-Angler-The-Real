# tools/prerender — 탑다운 오브젝트 3D 프리렌더(348 시안 · `.agents/PRERENDER_ART_SPEC.md`)

| 파일 | 하는 일 |
|---|---|
| `tree_broadleaf.py` | 넓은잎 가로수 3D 모형(기본 크기 = 캐릭터의 3배)(줄기 · 뿌리 · 가지 · 잎 송이 — 부위마다 이름) · 게임 빗각 정사영 렌더(Cycles) · 송이 덩어리 빛 · 재질 평면 · three.js용 삼각형 배열. `--variant full | stump | log` |
| `three_render.cjs` | 같은 모형 · 같은 카메라를 three.js(헤드리스 크롬 · SwiftShader)로 렌더 |
| `pixelize.py` | 렌더 → 1px 도트(세로 1/sin e 늘림 · 지역 팔레트 · 짙은 테). `render`(①②) · `hand`(③ 손그림 규칙) |
| `common.py` | 소품 공통 — 재질(팔레트 램프 이름) · 상자 · 깎은 상자 · 원기둥 · 관 · 잎 카드 · 게임 빗각 카메라 · 재질 평면 · 삼각형 배열 |
| `props_block.py` | 한 블록 소품 — `--obj house | bush | bench | lamp | ground`(땅은 화면 640 × 420 한 장) |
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
