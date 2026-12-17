/**
 * @file RegionalPlotSpot.ts
 * @description 403차 — 지역 빌린 밭을 필드 어디에 그릴까(종묘사 문 둘레의 빈 땅).
 *
 *  사용자 「모두 추천대로」 — 2단계 ① 「종묘사 옆 풀밭에 빌린 4칸을 그린다」.
 *  지도(타일)는 고장마다 OSM으로 구워 종묘사 둘레가 제각각이다 — 자리를 표로 적지 않고 문 둘레를 훑어 고른다.
 *   - 밭 자리(`size` × `size` 칸)는 모두 심을 수 있는 땅(`fieldOk` — 풀밭 · 맨땅)이어야 한다.
 *   - 둘레 한 칸(`margin`)은 걸을 수 있어야 한다(`walkOk` — 차도 · 건물 · 물이 아니면) — 밭에 들어가 일할 수 있게.
 *   - 문 바로 앞(문 칸과 그 아래 `doorClear`칸)은 비운다 — 가게 드나드는 길.
 *   - 가까운 자리가 먼저 · 거리가 같으면 풀밭이 많은 쪽 · 그다음은 위 → 왼쪽(결정적).
 *  ⚠ 렌더 · 브라우저 API 금지 — 지형은 호출 쪽이 함수로 넘긴다.
 */

export interface PlotSpotOpts {
  /** 밭 한 변(타일) */
  size: number;
  /** 문에서 밭 가운데까지 최대 거리(타일) */
  maxR: number;
  /** 둘레 걸을 땅 칸 수(기본 1) */
  margin?: number;
  /** 문 칸부터 아래로 비울 칸 수(기본 2) */
  doorClear?: number;
}

/**
 * 종묘사 문(`door` 타일) 둘레에서 밭 왼쪽 위 타일을 고른다. 못 찾으면 null(그 고장은 필드 밭 없이 창만).
 * `fieldOk` = 밭을 놓을 땅 · `walkOk` = 둘레에 걸을 땅 · `grassy` = 풀밭인가(점수만).
 */
export function pickRegionalPlotSpot(
  door: { tx: number; ty: number },
  fieldOk: (tx: number, ty: number) => boolean,
  walkOk: (tx: number, ty: number) => boolean,
  opts: PlotSpotOpts,
  grassy: (tx: number, ty: number) => boolean = () => false,
): { tx: number; ty: number } | null {
  const n = Math.max(1, Math.floor(opts.size));
  const m = Math.max(0, Math.floor(opts.margin ?? 1));
  const clear = Math.max(0, Math.floor(opts.doorClear ?? 2));
  const R = Math.max(1, Math.ceil(opts.maxR));
  let best: { tx: number; ty: number; d: number; g: number } | null = null;
  for (let ty = door.ty - R - n; ty <= door.ty + R; ty++) {
    for (let tx = door.tx - R - n; tx <= door.tx + R; tx++) {
      const cx = tx + n / 2, cy = ty + n / 2;
      const d = Math.hypot(cx - (door.tx + 0.5), cy - (door.ty + 0.5));
      if (d > R) continue;
      if (best && d > best.d + 1e-9) continue;
      // 문 앞 길을 막지 않는다(밭과 둘레가 문 칸 · 그 아래 칸에 닿지 않게)
      let blocksDoor = false;
      for (let k = 0; k <= clear && !blocksDoor; k++) {
        const dy = door.ty + k;
        if (door.tx >= tx - m && door.tx < tx + n + m && dy >= ty - m && dy < ty + n + m) blocksDoor = true;
      }
      if (blocksDoor) continue;
      let ok = true;
      let g = 0;
      for (let y = ty - m; y < ty + n + m && ok; y++) {
        for (let x = tx - m; x < tx + n + m; x++) {
          const inner = x >= tx && x < tx + n && y >= ty && y < ty + n;
          if (inner ? !fieldOk(x, y) : !walkOk(x, y)) { ok = false; break; }
          if (inner && grassy(x, y)) g++;
        }
      }
      if (!ok) continue;
      if (!best || d < best.d - 1e-9 || g > best.g) best = { tx, ty, d, g };
    }
  }
  return best ? { tx: best.tx, ty: best.ty } : null;
}
