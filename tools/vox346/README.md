# 복셀 캐릭터 시안 도구 (346)

캐릭터 새 그림 시안판(https://claude.ai/artifact/LZ1K58wCHrwFc5fbXLGnm1)의 그리기 코드다.
**게임 빌드에는 들어가지 않는다** — 게임 쪽 캐릭터는 아직 345차 `core/CharacterArt.ts`다.

## 무엇인가

- 3D 복셀 인형(SDF 부품 → 1칸 = 1px)을 8방향 · 20° 내려다본 각도로 굽는다.
- 빛은 왼쪽 위 · 3단 명암(색상 이동) · 그 색의 짙은 테두리.
- 얼굴은 사용자가 편집기로 찍은 도장(눈 · 살 · 그늘)을 마지막에 덮어쓴다.

## 파일

| 파일 | 역할 |
|---|---|
| `model.mjs` | 몸 · 머리(SD 초안) · 머리카락 · 귀 · 목 부품, 막대 값(`SD_DEFAULTS`), 도장 부위 이동량(`stampFeat` · `stampShift`) |
| `render.mjs` | 광선 쏘기(`raycast` — 머리가 몸 위) · 굽기(`renderA`) · 도장(`applyStamp`) · 부딪힘 검사(`stampPartsCheck`) |
| `render_v11.mjs` | 11차 그리기 — 12차 비교 시트용 |
| `anim.mjs` | 자세(대기 · 걷기 6 / 8 · 달리기) |
| `sim.mjs` | 시안 페이지에 인라인하는 묶음 입구(`window.VOX`) |
| `eye7.mjs` | 편집기 바탕 그림(눈 뺀 머리) · 시작 도안 |
| `eye8.mjs` | 사용자 도장 코드(`눈7|방향|머리|x,y,글자;…` — 편집기 칸 좌표) |
| `eye12.mjs` | 도장 · 머리카락 범위 · 부위를 눈 기준점 상대로 바꿔 `stamp12.json` + 시트 |
| `hair12.txt` · `part12.txt` | 사용자 머리카락 범위(`머리7`) · 부위 나누기(`부위7`) 코드 |
| `prop.mjs` | 347 배경 소품 · 건물 복셀 굽기(빗각 — 윗면은 타일 깊이 · 앞면은 캐릭터 높이 배율) |
| `scene.mjs` | 347 배경 시안 장면(속초 집 앞 — 땅 1px 2D 무늬 + 소품 굽기 + 캐릭터) → `scene347/` · 347(2) 지붕 손맛 안(`houseB`) · 풀포기 없는 맨땅(`scene1_ground2d.png`) · 자리 데이터(`live1.json`) |
| `live.js` | 347(2) 살아 있는 것 2D 손그림(나무 · 침엽수 · 덤불 · 풀포기 · 꽃 · 연못 · 깃발 · 빨래) · 바람 · 비켜남 · 날림 · 347(3) 식물 시안 다섯(A 지금 · B 뭉게 덩어리 · C 잎사귀 결 · D 디더 · E 평면 — `STY` 표 · 합친 실루엣 굽기 `renderParts` · 비교 칸 `mini`) — 시안 페이지에서 돈다 |
| `inject_live.py` | `live.js` + `live1.json` + `props1.json`을 시안 페이지에 끼워 넣는다 |

## 돌리는 법

스크립트는 **이 폴더에서** 실행한다(출력 경로가 작업 폴더 기준 `../../docs/artifacts/vox346/`).

```bash
cd tools/vox346
node eye12.mjs                     # 도장 · 범위 · 부위 → docs/artifacts/vox346/faces12/stamp12.json + 시트
node -e "require('esbuild').build({entryPoints:['sim.mjs'],bundle:true,minify:true,format:'iife',outfile:'../../docs/artifacts/vox346/vox_sim.js',target:'es2020'})"
```

- esbuild는 `node_modules/.pnpm/esbuild@*/node_modules/esbuild`에 있다.
- 묶음(`vox_sim.js`)은 시안 페이지(`docs/artifacts/vox346/index.html`)의 `window.VOX` 스크립트 블록에 그대로 넣는다.
- 도장 데이터(`STAMP8` · `HAIRMASK8` · `PARTMASK8`)도 페이지 안 상수다 — `stamp12.json`에서 옮긴다.
- 347(2): `node scene.mjs` 뒤 `python3 inject_live.py`(페이지의 `<script id="live">` 블록 · `PROPS` 상수를 다시 쓴다).
