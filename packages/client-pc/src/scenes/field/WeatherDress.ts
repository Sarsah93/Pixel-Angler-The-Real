/**
 * @file WeatherDress.ts
 * @description 359차 — 필드의 날씨 차림. 그 지역의 지금 날씨(종류 · 기온)로 마을 사람 · 행인의 옷을 고르고(core `dressForWeather`),
 * 날씨가 바뀌면 갈아입힌다.
 *
 * 사용자 결정(359):
 *  - 주인공은 입은 그대로 — 여기는 다른 사람만.
 *  - 옷은 **화면 밖에서만** 갈아입는다(보는 앞에서 옷이 바뀌지 않는다). 우산은 바로 편다 · 접는다(든 것이 바뀌면 곧바로).
 *  - 실내(가게 · 집 안)는 평소 차림 — 추우면 니트만(`indoor`).
 * 모듈 하나가 필드 하나의 상태를 든다 — 필드 씬은 한 번에 하나다(create에서 `resetWardrobe` · 날씨가 바뀌면 `setFieldWear`).
 */
import type Phaser from 'phaser';
import { characterOf, castWearWho, dressForWeather, weatherWearOf, UMBRELLA_WIND_MS, type CharConfig, type WeatherWear } from '@tra/core';
import { ExternalDataStore } from '../../store/ExternalDataStore.js';
import { CHAR_SCALE } from '@tra/core';
import { ensureCharSheet, retextureOnVox, type CharacterSprite } from '../../ui/CharacterSprite.js';

type CastFallback = Parameters<typeof characterOf>[1];

/** 그 지역의 지금 차림 — 날씨 종류(비 · 소나기 = 비 · 눈 · 진눈깨비 = 눈) + 기온 */
export function regionWear(region: string): WeatherWear {
  const kind = ExternalDataStore.getWeatherKind(region);
  const t = ExternalDataStore.getKmaWeather(region)?.tempC;
  if (kind === 'snow' || kind === 'sleet') return 'snow';
  return weatherWearOf(t, kind === 'rain' || kind === 'shower' ? 1 : 0);
}

let wear: WeatherWear = 'normal';
/** 359(2) 바람이 세면 우산을 펴지 않는다(우비) */
let windy = false;

/** 그 지역 바람이 우산을 못 펼 만큼 센가 */
export function regionWindy(region: string): boolean {
  return (ExternalDataStore.getKmaWeather(region)?.windSpeedMs ?? 0) >= UMBRELLA_WIND_MS;
}

/** 지금 필드의 차림 */
export function fieldWear(): WeatherWear { return wear; }

/** 날씨 차림을 입힌 외형(이 필드의 지금 날씨) — `characterOf` 대신 쓴다 */
export function dressedOf(id: string, fallback?: CastFallback, indoor = false): CharConfig {
  return dressForWeather(characterOf(id, fallback), wear, castWearWho(id, fallback), indoor, windy);
}

interface WardrobeEntry {
  id: string;
  fallback?: CastFallback;
  indoor: boolean;
  /** 지금 입은 외형 */
  cfg: CharConfig;
  /** 갈아입힐 외형이 있으면(화면 밖을 기다리는 중) */
  next?: CharConfig;
  obj: Phaser.GameObjects.Image;
  apply: (cfg: CharConfig) => void;
}

const entries = new Map<string, WardrobeEntry>();
let seq = 0;

/** 필드를 새로 세울 때 — 지난 필드의 사람을 잊고 차림을 그 지역 날씨로 */
export function resetWardrobe(region: string): void {
  entries.clear();
  wear = regionWear(region);
  windy = regionWindy(region);
}

/**
 * 갈아입을 사람으로 등록한다. `apply`는 외형을 그림에 입히는 일(스프라이트 `setConfig` · 이미지 다시 굽기).
 * 돌려주는 함수 = 등록 해제(사람을 치울 때 — 이미지가 사라지면 저절로 빠진다).
 */
export function trackWardrobe(id: string, fallback: CastFallback | undefined, cfg: CharConfig, obj: Phaser.GameObjects.Image,
  apply: (cfg: CharConfig) => void, indoor = false): () => void {
  const key = `${id}#${seq++}`;
  entries.set(key, { id, fallback, indoor, cfg, obj, apply });
  return () => { entries.delete(key); };
}

/** 움직이는 사람(스프라이트) 등록 */
export function trackSprite(id: string, fallback: CastFallback | undefined, cfg: CharConfig, spr: CharacterSprite): () => void {
  return trackWardrobe(id, fallback, cfg, spr.image, (c) => spr.setConfig(c));
}

/** 서 있는 그림(가게 주인 등 이미지 한 장) 등록 — 지금 프레임 그대로 새 시트로 */
export function trackImage(id: string, fallback: CastFallback | undefined, cfg: CharConfig, img: Phaser.GameObjects.Image): () => void {
  return trackWardrobe(id, fallback, cfg, img, (c) => {
    const frame = img.frame.name;
    img.setTexture(ensureCharSheet(img.scene, c, CHAR_SCALE), frame);
    retextureOnVox(img, c);
  });
}

/** 등록된 사람의 지금 외형(그림을 다시 고를 때 — 아직 화면 밖을 기다리면 입은 옷 그대로) */
export function wardrobeCfg(id: string, fallback?: CastFallback): CharConfig {
  for (const e of entries.values()) if (e.id === id && e.obj.active) return e.cfg;
  return dressedOf(id, fallback);
}

/** 날씨가 바뀌었다 — 갈아입을 옷을 정해 두고, 우산처럼 든 것이 바뀌는 사람은 바로 */
export function setFieldWear(w: WeatherWear, wind = windy): void {
  if (w === wear && wind === windy) return;
  wear = w; windy = wind;
  for (const e of entries.values()) {
    const next = dressForWeather(characterOf(e.id, e.fallback), w, castWearWho(e.id, e.fallback), e.indoor, windy);
    e.next = next;
    if (next.outfit.held !== e.cfg.outfit.held) put(e);
  }
}

/** 화면 밖에 있는 사람부터 갈아입힌다 — 필드 update에서 가끔(1초쯤) 부른다 */
export function tickWardrobe(view: Phaser.Geom.Rectangle): void {
  const M = 96;
  for (const [k, e] of entries) {
    if (!e.obj.active) { entries.delete(k); continue; }
    if (!e.next) continue;
    const { x, y } = e.obj;
    const seen = e.obj.visible && x > view.x - M && x < view.right + M && y > view.y - M && y < view.bottom + M * 2;
    if (!seen) put(e);
  }
}

function put(e: WardrobeEntry): void {
  if (!e.next) return;
  e.cfg = e.next;
  e.next = undefined;
  if (e.obj.active) e.apply(e.cfg);
}

// dev 하네스 — 같은 모듈 인스턴스로 날씨 차림을 바꿔 보고 센다(배포본에는 없다)
if (import.meta.env.DEV) {
  (globalThis as unknown as { __WEAR?: unknown }).__WEAR = {
    set: setFieldWear, now: fieldWear, tick: tickWardrobe,
    list: () => [...entries.values()].map((e) => ({ id: e.id, held: e.cfg.outfit.held, outer: e.cfg.outfit.outer, hat: e.cfg.outfit.hat, pending: !!e.next, x: e.obj.x, y: e.obj.y })),
  };
}
