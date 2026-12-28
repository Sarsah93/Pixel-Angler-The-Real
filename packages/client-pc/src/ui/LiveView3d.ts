/**
 * @file LiveView3d.ts
 * @description 물속을 들여다보는 3D 칸(412) — 살림 창 · 보관 수조 창이 함께 쓴다. 엔진(`fp3d/liveWell3d.mjs`)을 1px 그대로 옮기고
 * 끌어 돌리기 · 휠 확대 · 누르기 · 가리키기 · 자유 시점(414 — 끌어 둘러보기 · 방향키나 WASD로 걷기 · 휠로 다가가기 · 오른쪽 끌기로 옮기기)을 맡는다. 무엇이 들었고 누르면 어떻게 되는지는 창이 정한다.
 */

import Phaser from 'phaser';
import { liveTraitsOf } from '@tra/core';
import { creatureIdOf, isFishId } from '../store/CatchTransfer.js';
import { resolveFishTexture } from '../data/FishTextures.js';
import { textureArtReader } from '../fp3d/textureArt.js';
import { playSfx } from '../audio/SfxBank.js';
import { maybeStartTour } from './GuideTour.js';
import { addPixelIcon } from './PixelIcon.js';
import type { LiveWell3d, LiveWellBody, LiveWellSpecies, LiveWellView, createLiveWell3d } from '../fp3d/liveWell3d.mjs';

type EngineOpts = Parameters<typeof createLiveWell3d>[0];

export interface LiveView3dConfig {
  /** 창 안 자리 · 크기 */
  x: number; y: number; w: number; h: number;
  kind: EngineOpts['kind']; form?: EngineOpts['form'];
  /** 보관 수조 — 칸막이가 있나 */
  divided?: boolean;
  /** 텍스처 키 */
  key: string;
  /** 고기(또는 빈 물)를 눌렀다 — 칸 안 좌표와 함께 */
  onPress: (uid: string | null, x: number, y: number) => void;
  onReady?: (api: LiveWell3d) => void;
  /** WebGL을 쓸 수 없는 기기 */
  onFail?: () => void;
}

/** 어종 → 3D 설계도 고르기 */
export function liveSpeciesOf(b: { id: string; cm: number }, f: { sex: 'M' | 'F'; lengthCm: number } | undefined, stain = 0): LiveWellSpecies {
  const id = creatureIdOf(b.id), isFish = isFishId(b.id), sex = f?.sex ?? 'F';
  return { id, isFish, sex, flat: !!liveTraitsOf(b.id).flat, art: isFish ? resolveFishTexture(b.id, f?.lengthCm ?? b.cm, sex) ?? `fish_${b.id}` : `forage_${id}`, stain };
}

/** 자유 시점 단추(오른쪽 위) · 걷는 빠르기(m/s) · 끌어 옮기는 몫(m/px) */
const FREE_BTN = 28, WALK_MS = 0.55, PAN_M = 0.0022;
const MOVE_KEYS: readonly [string, number, number, number][] = [
  ['W', 0, 0, 1], ['UP', 0, 0, 1], ['S', 0, 0, -1], ['DOWN', 0, 0, -1], ['A', -1, 0, 0], ['LEFT', -1, 0, 0], ['D', 1, 0, 0], ['RIGHT', 1, 0, 0], ['Q', 0, -1, 0], ['E', 0, 1, 0],
];

export class LiveView3d {
  api: LiveWell3d | null = null;
  /** 가리킨 고기 */
  hover: string | null = null;
  /** 창에 얹을 것 */
  readonly parts: Phaser.GameObjects.GameObject[];
  private readonly shown = new Set<string>();
  private drag: { x: number; y: number; moved: number; pan: boolean } | null = null;
  private readonly freeBox: Phaser.GameObjects.Rectangle;
  /** 방향키는 필드 걷기와 같은 키다 — 창을 닫을 때 지우지 않는다 */
  private readonly keys: readonly { key: Phaser.Input.Keyboard.Key; move: readonly [number, number, number] }[];
  /** 안내가 기다리는 것 — 둘러봤나 · 걸어 봤나 */
  private looked = 0;
  private walked = 0;
  private dead = false;
  private readonly onMove = (p: Phaser.Input.Pointer): void => this.pointerMove(p);
  private readonly onUp = (p: Phaser.Input.Pointer): void => this.pointerUp(p);
  private readonly onWheel = (p: Phaser.Input.Pointer, _o: unknown, _dx: number, dy: number): void => { if (this.contains(p)) this.api?.zoom(Math.exp(dy * 0.001)); };

  constructor(private readonly scene: Phaser.Scene, private readonly panel: { x: number; y: number }, private readonly cfg: LiveView3dConfig) {
    const { x, y, w, h, key } = cfg;
    const tex = scene.textures.exists(key) ? scene.textures.get(key) as Phaser.Textures.CanvasTexture : scene.textures.createCanvas(key, w, h);
    if (tex) { const c = tex.getContext(); c.fillStyle = '#1b2328'; c.fillRect(0, 0, w, h); tex.refresh(); }
    const zone = scene.add.zone(x, y, w, h).setOrigin(0, 0).setInteractive({ useHandCursor: true });
    zone.on('pointerdown', (p: Phaser.Input.Pointer) => { this.drag = { x: p.x, y: p.y, moved: 0, pan: p.rightButtonDown() }; });
    this.freeBox = scene.add.rectangle(x + w - FREE_BTN - 6, y + 6, FREE_BTN, FREE_BTN, 0x20282d, 0.85).setOrigin(0, 0).setStrokeStyle(1, 0x59666e).setInteractive({ useHandCursor: true });
    this.freeBox.setName('free_cam').on('pointerdown', () => this.toggleFree());
    const icon = addPixelIcon(scene, 'cam_free', x + w - FREE_BTN / 2 - 6, y + 6 + FREE_BTN / 2, 16);
    this.parts = [scene.add.image(x, y, key).setOrigin(0, 0), zone, this.freeBox, ...(icon ? [icon] : [])];
    this.keys = MOVE_KEYS.map(([name, ...move]) => ({ key: scene.input.keyboard!.addKey(name, false), move }));
    scene.input.on('pointermove', this.onMove); scene.input.on('pointerup', this.onUp); scene.input.on('wheel', this.onWheel);
    void this.boot();
  }

  private async boot(): Promise<void> {
    try {
      const [THREE, mod] = await Promise.all([import('three'), import('../fp3d/liveWell3d.mjs')]);
      if (this.dead) return;
      this.api = mod.createLiveWell3d({ THREE, w: this.cfg.w, h: this.cfg.h, kind: this.cfg.kind, form: this.cfg.form, divided: this.cfg.divided, artOf: textureArtReader(this.scene), traitsOf: liveTraitsOf });
      this.cfg.onReady?.(this.api);
    } catch { if (!this.dead) this.cfg.onFail?.(); }
  }

  /** 자유 시점 켜고 끄기 — 처음 켜면 두 가지를 해 보게 한다 */
  private toggleFree(): void {
    const api = this.api; if (!api) return;
    if (api.holding) return;   // 들고 보는 동안은 그 고기만 돌린다
    api.setFree(!api.free);
    playSfx('tab', { gain: 0.6 });
    this.freeBox.setStrokeStyle(api.free ? 2 : 1, api.free ? 0xe5a93b : 0x59666e).setFillStyle(api.free ? 0x4a3d22 : 0x20282d, 0.85);
    if (!api.free) return;
    this.looked = this.walked = 0;
    const { x, y, w, h } = this.cfg, rect = (): Phaser.Geom.Rectangle => new Phaser.Geom.Rectangle(this.panel.x + x, this.panel.y + y, w, h);
    maybeStartTour(this.scene, () => ({ id: 'live_free_cam', anchor: rect, alive: () => !this.dead && !!this.api?.free, steps: [
      { text: '끌어서 둘러보기', target: rect, wait: () => this.looked > 120 },
      { text: '방향키로 다가가기', target: rect, wait: () => this.walked > 0.35 },
    ] }));
  }
  /** 자유 시점의 걸음 */
  private walk(sec: number): void {
    if (!this.api?.free || this.api.holding) return;
    let r = 0, u = 0, f = 0;
    for (const { key, move } of this.keys) if (key.isDown) { r += move[0]; u += move[1]; f += move[2]; }
    if (!r && !u && !f) return;
    const k = WALK_MS * sec; this.api.fly(Math.sign(r) * k, Math.sign(u) * k, Math.sign(f) * k); this.walked += k;
  }

  get count(): number { return this.shown.size; }

  /** 든 것을 맞추고 한 틀 그린다 */
  render<B extends LiveWellBody>(ms: number, view: LiveWellView, bodies: readonly B[], species: (b: B) => LiveWellSpecies): void {
    if (!this.api) return;
    this.walk(Math.min(0.1, ms / 1000));
    for (const b of bodies) if (!this.shown.has(b.uid)) { this.shown.add(b.uid); this.api.add(b, species(b)); }
    for (const id of this.shown) if (!bodies.some((b) => b.uid === id)) this.remove(id);
    if (!this.api.render(Math.min(0.1, ms / 1000), view)) return;
    const tex = this.scene.textures.get(this.cfg.key) as Phaser.Textures.CanvasTexture;
    tex.getContext().drawImage(this.api.canvas, 0, 0); tex.refresh();
  }
  /** 칸막이를 빼고 끼운다(몸의 side를 먼저 고친 뒤) */
  setDivider(on: boolean): void { this.api?.setDivider(on); }
  remove(uid: string): void { this.shown.delete(uid); this.api?.remove(uid); }

  /** 가리킨 고기의 이름표를 그 위에 놓는다(집어 든 동안은 감춘다) */
  placeTag(tag: Phaser.GameObjects.Text, name: (uid: string) => string): void {
    const at = !this.api?.holding && this.hover ? this.api?.screenOf(this.hover) : null, text = at ? name(this.hover!) : '';
    tag.setVisible(!!text);
    if (at && text) tag.setText(text).setPosition(this.cfg.x + Phaser.Math.Clamp(at.x, 50, this.cfg.w - 50), this.cfg.y + Math.max(22, at.y - 12));
  }

  private local(p: Phaser.Input.Pointer): [number, number] { return [p.x - this.panel.x - this.cfg.x, p.y - this.panel.y - this.cfg.y]; }
  private contains(p: Phaser.Input.Pointer): boolean { const [x, y] = this.local(p); return x >= 0 && y >= 0 && x < this.cfg.w && y < this.cfg.h; }
  private pointerMove(p: Phaser.Input.Pointer): void {
    if (!this.api) return;
    const d = this.drag;
    if (d) { const dx = p.x - d.x, dy = p.y - d.y; d.moved += Math.abs(dx) + Math.abs(dy); d.x = p.x; d.y = p.y; if (d.moved <= 5) return; if (d.pan && this.api.free) this.api.fly(-dx * PAN_M, dy * PAN_M, 0); else this.api.rotate(dx, dy); this.looked += Math.abs(dx) + Math.abs(dy); return; }
    if (!this.api.holding && this.contains(p)) this.hover = this.api.pick(...this.local(p));
  }
  private pointerUp(p: Phaser.Input.Pointer): void {
    const d = this.drag; this.drag = null;
    if (!d || d.pan || d.moved > 5 || !this.api || this.api.holding) return;
    const [x, y] = this.local(p);
    this.cfg.onPress(this.api.pick(x, y), x, y);
  }

  destroy(): void {
    this.dead = true;
    this.scene.input.off('pointermove', this.onMove); this.scene.input.off('pointerup', this.onUp); this.scene.input.off('wheel', this.onWheel);
    this.api?.dispose(); this.api = null;
  }
}
