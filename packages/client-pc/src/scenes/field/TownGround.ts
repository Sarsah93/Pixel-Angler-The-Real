/**
 * @file TownGround.ts
 * @description 385 — 바닥 그림 일꾼(`townWorker.ts`)을 하나 두고 돌려 쓴다. 지역이 바뀌면 설계 격자를 한 번 보낸다.
 *   `OffscreenCanvas` · 모듈 워커를 못 쓰면 `ready()`가 false — 부르는 쪽(`SeamlessChunks`)이 옛 길(본 스레드에서 네 조각)로 그린다.
 */
import type { TownDesign } from './TownArt.js';

type View = { x: number; y: number; w: number; h: number };
let worker: Worker | null = null, broken = false, seq = 0, ver = 0;
let sentDesign: TownDesign | null = null;
const waiting = new Map<number, (bmp: ImageBitmap | null) => void>();

function getWorker(): Worker | null {
  if (worker || broken) return worker;
  if (typeof OffscreenCanvas === 'undefined' || typeof createImageBitmap === 'undefined') { broken = true; return null; }
  try { worker = new Worker(new URL('./townWorker.ts', import.meta.url), { type: 'module' }); } catch { broken = true; return null; }
  worker.onmessage = (e: MessageEvent<{ id: number; ver: number; bmp: ImageBitmap | null; error?: string }>) => {
    const m = e.data, done = waiting.get(m.id);
    if (m.error) console.warn('[TownGround] 일꾼 그리기 실패', m.error);
    if (!done) { m.bmp?.close(); return; }
    waiting.delete(m.id);
    done(m.ver === ver ? m.bmp : (m.bmp?.close(), null));
  };
  worker.onerror = (ev) => { console.warn('[TownGround] 일꾼 오류 — 본 스레드로 그린다', ev.message); broken = true; worker?.terminate(); worker = null; for (const d of waiting.values()) d(null); waiting.clear(); };
  return worker;
}

/** 이 설계 격자를 일꾼에 올린다(같은 것이면 그대로). 일꾼을 쓸 수 있으면 true */
export function townGroundUse(design: TownDesign): boolean {
  const w = getWorker();
  if (!w) return false;
  if (sentDesign !== design) {
    sentDesign = design; ver++;
    // 땅 그림에 쓰는 것만 보낸다(건물 · 소품 · 사람은 일꾼이 쓰지 않는다 — 복사 시간을 던다)
    const lite: TownDesign = { ...design, buildings: [], props: [], actors: [] };
    w.postMessage({ design: lite, ver });
  }
  return true;
}

/** `view`(둘레 한 칸 포함)를 그려 `crop`만 잘라 받는다. 실패 · 지역 바뀜이면 null */
export function townGroundRequest(view: View, crop: View): Promise<ImageBitmap | null> {
  const w = getWorker();
  if (!w) return Promise.resolve(null);
  const id = ++seq;
  return new Promise((res) => { waiting.set(id, res); w.postMessage({ id, ver, view, crop }); });
}

/** 일꾼이 죽었는가(다시 만들지 않는다 — 본 스레드 길) */
export function townGroundBroken(): boolean { return broken; }
