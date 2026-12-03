// 346(4) 시뮬레이터 묶음 — 브라우저에서 같은 그리기 코드로 굽는다
import { makeLook, buildParts, voxelize, REGIONS, STAND } from './model.mjs';
import { renderA, raycast, DIRS, CELL, GY, stampPartsCheck } from './render.mjs';
import { ANIMS } from './anim.mjs';
window.VOX = { makeLook, buildParts, voxelize, renderA, raycast, DIRS, CELL, GY, ANIMS, REGIONS, STAND, stampPartsCheck };
