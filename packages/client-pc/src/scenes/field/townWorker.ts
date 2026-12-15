/**
 * @file townWorker.ts
 * @description 385 — 재설계 지역의 바닥 그림(`renderTown` 땅만)을 화면 밖에서 그리는 웹 워커.
 *   사용자 리포트 「버벅임이 너무 심해」 — 걷는 동안 앞 청크 바닥을 본 스레드에서 그리느라 0.1 ~ 0.3초씩 멈췄다(배포본 실측).
 * 받는 것: { design, ver } 한 번(지역마다) · { id, ver, view, crop } 여러 번
 * 보내는 것: { id, ver, bmp } — 그린 범위(`view` — 둘레 한 칸 포함)에서 `crop`만 잘라 ImageBitmap으로 넘긴다
 */
import { renderTown, TOWN_CELL, type TownDesign } from './TownArt.js';

type View = { x: number; y: number; w: number; h: number };
interface Msg { design?: TownDesign; ver: number; id?: number; view?: View; crop?: View }
interface WorkerScope { postMessage(msg: unknown, transfer?: Transferable[]): void; onmessage: ((e: MessageEvent<Msg>) => void) | null }
const ctx = self as unknown as WorkerScope;
let design: TownDesign | null = null, ver = -1;
ctx.onmessage = (e) => {
  const m = e.data;
  if (m.design) { design = m.design; ver = m.ver; return; }
  if (m.id === undefined || !m.view || !m.crop) return;
  if (!design || m.ver !== ver) { ctx.postMessage({ id: m.id, ver: m.ver, bmp: null }); return; }
  try {
    const full = renderTown(design, null, m.view) as unknown as OffscreenCanvas;
    const C = TOWN_CELL, out = new OffscreenCanvas(m.crop.w * C, m.crop.h * C);
    out.getContext('2d')!.drawImage(full, -(m.crop.x - m.view.x) * C, -(m.crop.y - m.view.y) * C);
    const bmp = out.transferToImageBitmap();
    ctx.postMessage({ id: m.id, ver: m.ver, bmp }, [bmp]);
  } catch (err) {
    ctx.postMessage({ id: m.id, ver: m.ver, bmp: null, error: String(err) });
  }
};
