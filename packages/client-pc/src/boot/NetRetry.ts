/**
 * @file NetRetry.ts
 * @description 371 앞 — 받기가 잠깐 막혔을 때(요청 수 제한 429 · 서버 5xx · 연결 끊김) 간격을 늘려 가며 다시 받는다.
 *
 * 배경: GitHub Pages 「Rate limit exceeded」(429). 옛: Phaser 로더는 4xx · 5xx를 한 번에 실패로 끝내 맵 파일 하나가 빠지면
 * 「맵 데이터를 불러오지 못했습니다」 뒤 메인 메뉴로 보냈다(QA 리포트).
 *  - `installLoaderRetry()` — Phaser `File`의 받기 결과를 가로채, 다시 받을 만한 실패면 0.8 · 1.6 · 3.2 · 6.4초 뒤 다시 받는다.
 *    404 같은 「없는 파일」은 다시 받지 않는다(없는 영어판 그림 · 준비 안 된 지역 지도는 그대로 실패 — 원래 흐름).
 *  - `fetchWithRetry()` — 같은 규칙의 `fetch`.
 */
import Phaser from 'phaser';

/** 다시 받을 만한 실패인가 — 연결 끊김(0) · 시간 초과 · 요청 수 제한 · 서버 오류 */
export function retryableStatus(status: number): boolean {
  return status === 0 || status === 408 || status === 425 || status === 429 || (status >= 500 && status <= 504);
}

/** n번째 다시 받기까지 기다리는 시간(ms) */
export function retryDelayMs(n: number): number {
  return Math.min(8000, 800 * 2 ** n) + Math.floor(Math.random() * 300);
}

const MAX_TRIES = 4;

export async function fetchWithRetry(url: string, tries = MAX_TRIES): Promise<Response | null> {
  for (let n = 0; ; n++) {
    try {
      const res = await fetch(url, { cache: 'no-cache' });
      if (res.ok || !retryableStatus(res.status) || n >= tries) return res;
    } catch {
      if (n >= tries) return null;
    }
    await new Promise((r) => setTimeout(r, retryDelayMs(n)));
  }
}

interface RetryFile {
  __netTries?: number;
  resetXHR(): void;
  load(): void;
}

let installed = false;

/** 게임을 만들기 전에 한 번 — 모든 씬의 로더에 걸린다 */
export function installLoaderRetry(): void {
  if (installed) return;
  installed = true;
  const proto = Phaser.Loader.File.prototype as unknown as {
    onLoad: (xhr: XMLHttpRequest, event: ProgressEvent) => void;
    onError: (xhr: XMLHttpRequest, event: ProgressEvent) => void;
  };
  const origLoad = proto.onLoad;
  const origError = proto.onError;
  const again = (f: RetryFile, status: number): boolean => {
    const n = f.__netTries ?? 0;
    if (n >= MAX_TRIES || !retryableStatus(status)) return false;
    f.__netTries = n + 1;
    f.resetXHR();
    console.warn(`[NetRetry] 받기 실패(${status}) — ${n + 1}번째 다시 받기`);
    setTimeout(() => f.load(), retryDelayMs(n));
    return true;
  };
  proto.onLoad = function (this: RetryFile, xhr: XMLHttpRequest, event: ProgressEvent): void {
    const status = xhr?.status ?? 0;
    if (xhr?.readyState === 4 && status >= 400 && again(this, status)) return;
    origLoad.call(this, xhr, event);
  };
  proto.onError = function (this: RetryFile, xhr: XMLHttpRequest, event: ProgressEvent): void {
    if (again(this, xhr?.status ?? 0)) return;
    origError.call(this, xhr, event);
  };
}
