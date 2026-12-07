/**
 * @file PackedImages.ts
 * @description 371 앞 — 켤 때 싣는 작은 그림을 묶은 판(`packed/p*.png`)에서 받아 원래 텍스처 키로 잘라 등록한다.
 *
 * 배경: GitHub Pages가 IP마다 요청 수를 막는다(QA 「Rate limit exceeded」 — 켜서 메인 메뉴까지 요청 3,534번).
 * 빌드 뒤 `tools/pack_boot_images.cjs`가 판 몇 장과 목록(`packed/manifest.json` — 파일 경로 → [판, x, y, w, h])을 굽는다.
 *  - 켤 때 목록을 먼저 받는다(`loadPackManifest` — `main.ts`가 게임을 만들기 전에). 목록이 없으면(dev 서버) 아무것도 바꾸지 않는다.
 *  - BootScene preload 동안 `load.image(key, url)`을 가로챈다(`beginPacked`): 목록에 있는 그림이면 낱개로 받지 않고 그 판만 받는다.
 *  - preload가 끝나면 판에서 잘라(`createImageBitmap` — 원본 그림 요소와 같은 쓰임: width · height · drawImage) 원래 키로 등록한다(`finishPacked`).
 *  - 판을 못 받으면 그 판의 그림만 낱개로 다시 받는다(폴백 — 원본 파일은 dist에 그대로 있다).
 * 그림을 쓰는 코드는 바뀌지 않는다(키 · 크기 · 원본 그림이 같다).
 */
import Phaser from 'phaser';
import { fetchWithRetry } from './NetRetry.js';

interface PackManifest {
  v: number;
  sheets: { f: string; w: number; h: number; n: number }[];
  /** 파일 경로(앞 `./` 없이) → [판 번호, x, y, w, h] */
  map: Record<string, [number, number, number, number, number]>;
}

let manifest: PackManifest | null = null;
let ready: Promise<void> | null = null;

/** 게임을 만들 때 받기 시작한다(`createGame`) — BootScene이 `packManifestReady()`로 기다린다 */
export function startPackManifest(): void { ready ??= loadPackManifest(); }
/** 목록 받기가 끝났는가(실패해도 끝) — 시작하지 않았으면 바로 */
export function packManifestReady(): Promise<void> { return ready ?? Promise.resolve(); }

/** 목록이 없거나 못 받으면 null(낱개로 받는다) */
async function loadPackManifest(): Promise<void> {
  try {
    const res = await fetchWithRetry('packed/manifest.json', 3);
    if (!res || !res.ok) return;
    const ct = res.headers.get('content-type') ?? '';
    if (!/json/.test(ct)) return;   // dev 서버 SPA 폴백(index.html)
    const m = (await res.json()) as PackManifest;
    if (m && m.v === 1 && Array.isArray(m.sheets) && m.map) manifest = m;
  } catch { manifest = null; }
}

/** 묶은 판을 쓰는가(검수 · 로그용) */
export function packedActive(): boolean { return !!manifest; }

const sheetKey = (i: number): string => `__pack_${i}`;
const norm = (u: string): string => u.replace(/^\.\//, '');

interface PackedSession {
  wanted: { key: string; url: string; at: [number, number, number, number, number] }[];
  sheets: Set<number>;
  restore: () => void;
}
const sessions = new WeakMap<Phaser.Scene, PackedSession>();

/**
 * preload 첫머리에 부른다 — 이 씬의 `load.image(key, url)` 가운데 판에 든 것은 판을 받는 것으로 바꾼다.
 * 목록이 없으면 아무것도 하지 않는다.
 */
export function beginPacked(scene: Phaser.Scene): void {
  if (!manifest) return;
  const m = manifest;
  const load = scene.load;
  const orig = load.image;
  const ses: PackedSession = { wanted: [], sheets: new Set(), restore: () => { load.image = orig; } };
  sessions.set(scene, ses);
  load.image = function (this: Phaser.Loader.LoaderPlugin, key: unknown, url?: unknown, xhr?: unknown): Phaser.Loader.LoaderPlugin {
    if (typeof key === 'string' && typeof url === 'string') {
      const at = m.map[norm(url)];
      if (at && !scene.textures.exists(key)) {
        ses.wanted.push({ key, url, at });
        if (!ses.sheets.has(at[0])) {
          ses.sheets.add(at[0]);
          this.binary(sheetKey(at[0]), m.sheets[at[0]]!.f);   // 그림으로 받으면 판째 GPU에 올라간다 — 바이트로 받아 비트맵으로만 푼다
        }
        return this;
      }
    }
    return (orig as (k: unknown, u?: unknown, x?: unknown) => Phaser.Loader.LoaderPlugin).call(this, key, url, xhr);
  } as typeof load.image;
}

/** preload가 끝난 뒤(create 첫머리) 부른다 — 판에서 잘라 원래 키로 등록하고, 못 받은 판의 그림은 낱개로 받는다 */
export async function finishPacked(scene: Phaser.Scene): Promise<void> {
  const ses = sessions.get(scene);
  if (!ses) return;
  sessions.delete(scene);
  ses.restore();
  const tex = scene.textures;
  const missing: { key: string; url: string }[] = [];
  // 판마다 한 번만 풀어 둔다 — 그림 요소에서 바로 자르면 자를 때마다 판 전체(4096px)를 다시 푼다(실측: 3,538번이면 멈춘 듯 느림)
  const bySheet = new Map<number, PackedSession['wanted']>();
  for (const w of ses.wanted) {
    if (tex.exists(w.key)) continue;
    if (!scene.cache.binary.exists(sheetKey(w.at[0]))) { missing.push(w); continue; }
    const list = bySheet.get(w.at[0]) ?? [];
    list.push(w);
    bySheet.set(w.at[0], list);
  }
  for (const [si, list] of bySheet) {
    const buf = scene.cache.binary.get(sheetKey(si)) as ArrayBuffer;
    scene.cache.binary.remove(sheetKey(si));
    let whole: ImageBitmap | HTMLImageElement | null = null;
    try { whole = await decodeWhole(buf); } catch { whole = null; }
    if (!whole) { missing.push(...list); continue; }
    const src = whole;
    await Promise.all(list.map((w) => {
      const [, x, y, ww, hh] = w.at;
      return cut(src, x, y, ww, hh).then((piece) => {
        if (!tex.exists(w.key)) tex.addImage(w.key, piece as unknown as HTMLImageElement);
      }).catch(() => { missing.push(w); });
    }));
    if (typeof ImageBitmap !== 'undefined' && src instanceof ImageBitmap) src.close();   // 판은 더 쓰지 않는다(메모리)
  }
  for (const i of ses.sheets) scene.cache.binary.remove(sheetKey(i));
  if (!missing.length) return;
  // 폴백 — 판을 못 받았으면 그 그림들만 낱개로
  console.warn(`[PackedImages] 판을 못 받아 낱개로 받는다: ${missing.length}장`);
  await new Promise<void>((resolve) => {
    for (const m of missing) scene.load.image(m.key, m.url);
    scene.load.once(Phaser.Loader.Events.COMPLETE, () => resolve());
    scene.load.start();
  });
}

/** 판 PNG 바이트를 한 번 푼 그림 — ImageBitmap(없으면 그림 요소) */
function decodeWhole(buf: ArrayBuffer): Promise<ImageBitmap | HTMLImageElement> {
  const blob = new Blob([buf], { type: 'image/png' });
  if (typeof createImageBitmap === 'function') return createImageBitmap(blob, { premultiplyAlpha: 'premultiply' });
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob), im = new Image();
    im.onload = () => { URL.revokeObjectURL(url); resolve(im); };
    im.onerror = () => { URL.revokeObjectURL(url); reject(new Error('판 그림을 풀지 못함')); };
    im.src = url;
  });
}

/** 판의 한 칸을 따로 떼어 낸 그림 — ImageBitmap(없으면 캔버스) */
function cut(src: ImageBitmap | HTMLImageElement, x: number, y: number, w: number, h: number): Promise<ImageBitmap | HTMLCanvasElement> {
  if (typeof createImageBitmap === 'function') return createImageBitmap(src, x, y, w, h, { premultiplyAlpha: 'premultiply' });
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  c.getContext('2d')!.drawImage(src, x, y, w, h, 0, 0, w, h);
  return Promise.resolve(c);
}
