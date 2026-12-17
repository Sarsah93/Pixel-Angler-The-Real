/**
 * @file BoatLane.ts
 * @description 398 — 배와 낚시 줄(순수 기하). 운항하는 배는 물에 든 찌를 비켜 가고, 그래도 선체에 닿으면 그 낚시를 걷는다.
 *
 * 사용자 지시(2026-12-16) — 「배가 낚시하는 걸 피해가도록 하고 … 어쩔 수 없이 지나갈 때는 낚시가 강제로 종료」 ·
 * 「낚시하는 곳으로 들어오게 되면, 낚시하는 찌에 닿으면 그냥 회수」.
 *
 * 좌표는 평면(필드 px — 단위는 가리지 않는다) · 뱃머리 방향은 라디안(0 = 위(북) · 시계 방향 — 필드 `BoatTraffic`과 같다).
 * 매어 둔 배가 낚시꾼의 줄 자리를 비켜 서는 칸 목록(`fishingLaneCells`)도 여기 둔다.
 */

/** 배 자리 · 뱃머리 방향 */
export interface BoatPose {
  x: number;
  y: number;
  /** 라디안 · 0 = 위(북) · 시계 방향 */
  heading: number;
}

/** 피하기 · 닿기 거리(칸) — 필드가 칸 크기를 곱해 쓴다 */
export const BOAT_LANE = {
  /** 뱃머리 앞 이만큼 안의 찌를 본다 */
  lookTiles: 10,
  /** 뱃길 옆으로 이만큼 안이면 비킨다 */
  laneTiles: 3,
  /** 선체에서 이만큼 안이면 닿은 것이다 */
  hitTiles: 0.5,
  /** 한 번 닿은 찌는 이만큼 멀어져야 다시 닿을 수 있다 */
  clearTiles: 2,
} as const;

/** 점을 배 기준으로 — ahead = 뱃머리 쪽 거리(뒤면 음수) · side = 오른쪽(우현) 거리(왼쪽이면 음수) */
export function boatLocal(b: BoatPose, px: number, py: number): { ahead: number; side: number } {
  const fx = Math.sin(b.heading), fy = -Math.cos(b.heading);
  const rx = Math.cos(b.heading), ry = Math.sin(b.heading);
  const dx = px - b.x, dy = py - b.y;
  return { ahead: dx * fx + dy * fy, side: dx * rx + dy * ry };
}

/** 점에서 선체(배 자리가 가운데인 돌린 직사각형 — 반 길이 · 반 폭)까지 거리. 선체 안이면 0 */
export function hullGap(b: BoatPose, halfLen: number, halfBeam: number, px: number, py: number): number {
  const { ahead, side } = boatLocal(b, px, py);
  const ex = Math.max(0, Math.abs(ahead) - halfLen), ey = Math.max(0, Math.abs(side) - halfBeam);
  return Math.hypot(ex, ey);
}

/**
 * 찌 하나를 비키는 돌림 — 0이면 비킬 것 없다. 부호 = 돌 쪽(+ 시계 방향(오른쪽) · − 왼쪽) · 크기 0.5 ~ 1(가까울수록 세게).
 * 뱃머리 앞 `look` 안 · 뱃길 옆 `lane` 안에 든 찌만 본다. 찌가 오른쪽이면 왼쪽으로, 왼쪽이면 오른쪽으로 돈다(바로 앞이면 왼쪽).
 */
export function floatAvoidTurn(ahead: number, side: number, look: number, lane: number): number {
  if (ahead <= 0 || ahead > look || Math.abs(side) >= lane) return 0;
  const k = 0.5 + 0.5 * (1 - ahead / look);
  return side >= 0 ? -k : k;
}

/**
 * 낚시꾼이 찌를 던질 줄 자리(칸 번호 r × cols + c) — 선 칸에서 바라보는 쪽으로 `skip`(피복 띠)을 넘어 `len`칸,
 * 그 양옆 한 칸씩. 매어 둔 배는 이 칸에 걸치지 않게 선다(지도 밖 칸은 뺀다).
 */
export function fishingLaneCells(c: number, r: number, dc: number, dr: number, skip: number, len: number, cols: number, rows: number): number[] {
  const out: number[] = [];
  const sc = dr, sr = dc;   // 옆 = 바라보는 쪽에 수직(가로로 던지면 위아래 · 세로로 던지면 좌우)
  for (let k = 1; k <= skip + len; k++) {
    for (const s of [-1, 0, 1]) {
      const cc = c + dc * k + sc * s, rr = r + dr * k + sr * s;
      if (cc < 0 || rr < 0 || cc >= cols || rr >= rows) continue;
      out.push(rr * cols + cc);
    }
  }
  return out;
}
