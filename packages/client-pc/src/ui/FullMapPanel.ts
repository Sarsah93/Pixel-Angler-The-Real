/**
 * @file FullMapPanel.ts
 * @description **전체 지도 오버레이** (155차 — 사용자 지시 "M 누르면 전체 지도, 마우스 휠로 확대·축소, 아이콘 확인").
 *
 * 미니맵이 굽는 지형 텍스처(`rhud_mini_<mapId>` — 1타일 = 1px)를 화면 가득 띄우고
 *  - 휠 = 커서 기준 확대·축소(×0.6 ~ ×8) · 드래그 = 이동 · 더블클릭 = 그 자리 중심
 *  - 아이콘 = 미니맵과 같은 마커(상점·인물·의뢰 `?`/`!`·장소) + 플레이어 + **현재 할 일 목표**(금색 링)
 *    — 미니맵은 크기에 따라 마커를 걸러 내지만(셀 충돌) 전체 지도는 확대할수록 전부 드러난다.
 *  - 아이콘은 지도가 커져도 같은 화면 크기를 유지한다(줌에 반비례 배율).
 *  - **핀**(사용자 지시): 우클릭 = 핀 설정 · 핀 위 우클릭 / 헤더 [핀 제거] = 제거. 필드에 청록 화살표가 붙는다.
 *  - **범례**(좌하단): 상점 종류·인물·의뢰·장소·나·다른 사람·할 일·핀.
 *  - 나 = 빨간 점 **깜빡임** · 다른 사람 = 파란 점(이름표).
 * 팝업 스택에 들어가므로 ESC·M으로 닫히고, 열려 있는 동안 이동은 막힌다(`uiBlocked`).
 *
 * 385 — **찾기**(사용자 「지도에서 원하는 장소 · 인물을 찾기 어려움 — 지역 맵에서 GU 편의점 찾기 등」):
 *  - 제목 옆 검색 칸(IME `TextInput`) — 이름 · 종류 · 파는 것에서 찾는다.
 *  - 범례의 아이콘 칸 = 종류 칩 — 누르면 그 종류만(다시 누르면 풀림). 「인물」은 의뢰 표시가 붙은 사람까지.
 *  - 지도 오른쪽 결과 목록(가까운 순 · 보이는 줄만 만든다) — 줄을 누르면 지도가 그 자리로 가고 핀이 꽂혀 필드 안내 길이 이어진다.
 *  - 찾는 중에는 찾은 것만 흰 고리 · 나머지 아이콘은 옅게.
 * 188차 — 하단의 조작 안내 줄(「휠 = 확대·축소 · 드래그 = 이동 · … · M / ESC = 닫기」)은 지웠다.
 *   기능은 글로 적지 않는다 — 처음 열 때 체험 가이드(`GuideTour` — 'fullmap')가 휠·드래그·호버·핀을
 *   직접 해 보게 한다. 범례는 조작 설명이 아니라 지도 기호의 뜻이라 남긴다.
 */

import Phaser from 'phaser';
import { GAME_WIDTH, GAME_HEIGHT } from '../PhaserConfig.js';
import { applyScreenFixed } from './DraggablePanel.js';
import { paintHudPanel, hudHeaderMidY } from './HudPanelStyle.js';
import { addPixelIcon } from './PixelIcon.js';
import type { MiniMarker } from './RegionHud.js';
import { MapPinStore } from '../store/MapPinStore.js';
import { maybeStartTour, type TourOptions } from './GuideTour.js';
import { buildMarkerTip, placeTip, tipSignature, tipHolds, tipItems, isPinnedAt } from './MapMarkerTip.js';
import { restoreHandCursor } from './DraggablePanel.js';
import { worldLabelStyle } from './WorldLabel.js';
import { TextInput } from './TextInput.js';
import { clampTextWidth } from './TextFit.js';

export interface FullMapConfig {
  mapTex: string;
  cols: number;
  rows: number;
  worldW: number;
  worldH: number;
  titleKo: string;
  regionId: string;
  markers: () => MiniMarker[];
  player: () => { x: number; y: number };
  /** 같은 지역의 다른 사람(멀티) — 다른 색 점 */
  peers: () => { x: number; y: number; name: string }[];
  /** 현재 할 일의 목표(월드 px) — 없으면 null */
  target: () => { x: number; y: number; label: string } | null;
  /** 200차 — 월드 1px = N 미터 (정보 카드의 거리 표기) */
  metersPerPx?: number;
  onClose: () => void;
}

const FONT = '"Noto Sans KR", sans-serif';
const PAD = 24;
const HDR = 28;
/**
 * 지도를 잡아 옮긴다. 위로 드래그하면 지도는 위로 움직이고 남쪽(아래쪽) 지형이 드러난다.
 */
const DRAG_DIR = 1;
/** 267차 — 지도 가장자리가 뷰 안으로 들어올 수 있는 최대 여백(px) — 작은 지도도 이만큼은 끌린다 */
const PAN_MARGIN = 48;
/** 최대 배율 — 가이드 「휠 한 번」이 어느 방향으로든 통과하게 처음 배율은 이보다 낮게 연다(267) */
const MAX_ZOOM = 8;
/** 385 — 결과 목록 */
const LIST_W = 248;
const ROW_H = 26;
/** 종류 칩이 거르는 아이콘 — 「인물」은 의뢰 표시가 붙은 사람(새 의뢰 · 해결 가능)까지 */
const CHIP_ICONS: Record<string, string[]> = { mm_npc: ['mm_npc', 'mm_quest', 'mm_ready'] };
const markerKey = (m: MiniMarker): string => `${m.icon}|${m.label ?? ''}|${Math.round(m.wx)}|${Math.round(m.wy)}`;

export class FullMapPanel extends Phaser.GameObjects.Container {
  private readonly cfg: FullMapConfig;
  private readonly view = { x: PAD, y: PAD + HDR, w: GAME_WIDTH - PAD * 2, h: GAME_HEIGHT - PAD * 2 - HDR - 64 };
  private pinBtn?: Phaser.GameObjects.Text;
  private mapImg!: Phaser.GameObjects.Image;
  private mapC!: Phaser.GameObjects.Container;
  private markerC!: Phaser.GameObjects.Container;
  /** 200차 — 마커 정보 카드(`MapMarkerTip`) · 강조 링 · 내용 서명(같으면 다시 만들지 않는다) */
  private markerTip?: Phaser.GameObjects.Container;
  private markerRing?: Phaser.GameObjects.Graphics;
  private markerTipSig = '';
  /** 201차 — 지금 카드의 마커(월드 좌표 — 지도를 끌어도 따라간다) · 카드 화면 사각형(마커→카드 통로 판정) */
  private tipAnchor: { wx: number; wy: number } | null = null;
  private tipRect: Phaser.Geom.Rectangle | null = null;
  private maskG!: Phaser.GameObjects.Graphics;
  private zoom = 1;
  private minZoom = 1;
  private panX = 0;
  private panY = 0;
  private dragging: { sx: number; sy: number; px: number; py: number } | null = null;
  private tickEv?: Phaser.Time.TimerEvent;
  private zoomText!: Phaser.GameObjects.Text;
  private readonly wheelH: (p: Phaser.Input.Pointer, go: unknown, dx: number, dy: number) => void;
  private readonly moveH: (p: Phaser.Input.Pointer) => void;
  private readonly upH: () => void;
  private readonly downH: (p: Phaser.Input.Pointer) => void;
  /** 체험 가이드 — 드래그 제스처를 해 봤는가 / 마커 이름표를 띄워 봤는가 / 이름 있는 마커 하나(뷰 좌표) */
  private tourDragged = false;
  private tourTipShown = false;
  private tourMarker: { x: number; y: number } | null = null;
  /** 이름 있는 마커(뷰 좌표) — 호버 판정은 포인터 이동에서 직접 한다(아래 `hoverAt`). 셀 충돌로 안 그린 것도 들어 있다 */
  private labeled: { x: number; y: number; m: MiniMarker; drawn: boolean }[] = [];
  private legendRect!: Phaser.Geom.Rectangle;
  /** 385 — 찾기 */
  private query = '';
  private chip: string | null = null;
  private searchInput?: TextInput;
  private searchC!: Phaser.GameObjects.Container;
  private searchRect!: Phaser.Geom.Rectangle;
  private readonly chipMarks = new Map<string, Phaser.GameObjects.Graphics>();
  private listC!: Phaser.GameObjects.Container;
  private listRect!: Phaser.Geom.Rectangle;
  private listScroll = 0;
  private listSig = '';
  private results: MiniMarker[] = [];

  constructor(scene: Phaser.Scene, cfg: FullMapConfig) {
    super(scene, 0, 0);
    this.cfg = cfg;
    this.setScrollFactor(0).setDepth(895);

    const dim = scene.add.rectangle(GAME_WIDTH / 2, GAME_HEIGHT / 2, GAME_WIDTH, GAME_HEIGHT, 0x000000, 0.55)
      .setInteractive();
    this.add(dim);
    const frame = scene.add.graphics();
    paintHudPanel(frame, PAD - 8, PAD - 8, GAME_WIDTH - PAD * 2 + 16, GAME_HEIGHT - PAD * 2 + 16, { alpha: 0.96, headerH: HDR });
    this.add(frame);
    // 219차 — 제목 띠 안의 것은 모두 띠의 세로 가운데에 맞춘다(구: 위쪽 기준 y라 제목이 띠 아래로 처졌다).
    //  오른쪽은 ✕ ← 배율 ← 핀 제거 순으로 **서로의 실제 폭**에 이어 붙인다(구: 화면 끝 상수라 사이가 들쭉날쭉했다).
    const midY = hudHeaderMidY(PAD - 8, HDR);
    const title = scene.add.text(PAD + 4, midY, `${cfg.titleKo} — 전체 지도`, { fontFamily: FONT, fontSize: '14px', color: '#ffe9a0', fontStyle: 'bold' })
      .setOrigin(0, 0.5);
    this.add(title);
    const xt = scene.add.text(GAME_WIDTH - PAD - 4, midY, '✕', { fontFamily: 'sans-serif', fontSize: '16px', color: '#ff9a9a' }).setOrigin(1, 0.5)
      .setInteractive({ useHandCursor: true });
    xt.on('pointerdown', () => cfg.onClose());
    this.add(xt);
    // 배율 칸은 가장 넓은 값(×8.0) 폭으로 자리를 잡아 두고 오른쪽 정렬 — 값이 바뀌어도 옆 단추가 움직이지 않는다
    const zoomRight = xt.x - xt.width - 14;
    this.zoomText = scene.add.text(zoomRight, midY, '×8.0', { fontFamily: FONT, fontSize: '11px', color: '#B1B7C2' }).setOrigin(1, 0.5);
    const zoomSlotW = this.zoomText.width;
    this.add(this.zoomText);
    this.pinBtn = scene.add.text(zoomRight - zoomSlotW - 12, midY, '핀 제거', {
      fontFamily: FONT, fontSize: '11px', color: '#F6D58A', backgroundColor: '#0a1628', padding: { x: 6, y: 2 },
    }).setOrigin(1, 0.5).setInteractive({ useHandCursor: true });
    this.pinBtn.on('pointerdown', () => { MapPinStore.clear(cfg.regionId); this.drawMarkers(); });
    this.add(this.pinBtn);
    // 385 — 검색 칸(제목 오른쪽 · 핀 제거 단추 왼쪽까지)
    const sx0 = title.x + title.width + 18;
    const sw = Math.min(260, this.pinBtn.x - this.pinBtn.width - 16 - sx0);
    this.searchRect = new Phaser.Geom.Rectangle(sx0, midY - 10, sw, 20);
    this.searchC = scene.add.container(0, 0);
    this.add(this.searchC);

    // 지도 뷰포트 (마스크 — 비인터랙티브 이미지라 마스크로 클립해도 팬텀 히트가 없다)
    this.mapC = scene.add.container(this.view.x, this.view.y);
    this.mapImg = scene.add.image(0, 0, cfg.mapTex).setOrigin(0, 0);
    this.markerC = scene.add.container(0, 0);
    this.mapC.add([this.mapImg, this.markerC]);
    this.add(this.mapC);
    this.maskG = scene.add.graphics().setScrollFactor(0);
    this.maskG.fillStyle(0xffffff, 1);
    this.maskG.fillRect(this.view.x, this.view.y, this.view.w, this.view.h);
    this.maskG.setVisible(false);
    this.mapC.setMask(this.maskG.createGeometryMask());
    // 385 — 결과 목록(지도 오른쪽 · 찾을 때만)
    this.listRect = new Phaser.Geom.Rectangle(this.view.x + this.view.w - LIST_W - 6, this.view.y + 6, LIST_W, this.view.h - 12);
    this.listC = scene.add.container(0, 0);

    // 범례 — 좌하단 2행 (사용자 지시). 아이콘은 지도에 찍는 것과 같은 픽셀 아이콘이다.
    const legendY = this.view.y + this.view.h + 8;
    this.legendRect = new Phaser.Geom.Rectangle(PAD, legendY, GAME_WIDTH - PAD * 2, 52);
    const legendBg = scene.add.graphics();
    legendBg.fillStyle(0x16181d, 0.85); legendBg.fillRoundedRect(PAD, legendY, GAME_WIDTH - PAD * 2, 52, 4);
    legendBg.lineStyle(1, 0x4d5667, 1); legendBg.strokeRoundedRect(PAD, legendY, GAME_WIDTH - PAD * 2, 52, 4);
    this.add(legendBg);
    const LEGEND: { icon?: string; dot?: number; ring?: number; pin?: boolean; label: string }[] = [
      { icon: 'mm_market', label: '직판장' }, { icon: 'mm_mart', label: '식자재마트' }, { icon: 'mm_daily', label: '생활용품점' }, { icon: 'mm_tackle', label: '낚시용품점' }, { icon: 'mm_nursery', label: '종묘사' }, { icon: 'mm_mill', label: '방앗간' }, { icon: 'mm_hardware', label: '철물점' }, { icon: 'mm_clothes', label: '옷가게' },
      { icon: 'mm_conv', label: '편의점' }, { icon: 'mm_pharm', label: '약국' }, { icon: 'mm_food', label: '음식점' },
      { icon: 'mm_cafe', label: '카페' }, { icon: 'mm_pub', label: '주점' }, { icon: 'mm_poi', label: '장소' },
      { icon: 'mm_npc', label: '인물' }, { icon: 'mm_quest', label: '새 의뢰' }, { icon: 'mm_ready', label: '해결 가능' }, { icon: 'mm_pickup', label: '찾을 것' },
      { dot: 0xff4040, label: '나' }, { dot: 0x5c9cff, label: '다른 사람' }, { ring: 0xffd257, label: '지금 할 일' }, { pin: true, label: '핀' },
    ];
    let lx = PAD + 10, ly = legendY + 12;
    const rowW = GAME_WIDTH - PAD * 2 - 20;
    for (const it of LEGEND) {
      // 187차 — 폭은 **그려진 글자**로 잰다(구: 한국어 글자 수 × 11 — 영어에서 「Convenience Store」가 「Pharmacy」를 덮었다)
      const t = scene.add.text(0, 0, it.label, { fontFamily: FONT, fontSize: '10px', color: '#DCD8CE' }).setOrigin(0, 0.5);
      const w = 20 + Math.ceil(t.width) + 16;
      if (lx + w > PAD + 10 + rowW) { lx = PAD + 10; ly += 22; }
      if (it.icon) {
        // 385 — 아이콘 칸 = 종류 칩(누르면 그 종류만 · 다시 누르면 풀림)
        const mark = scene.add.graphics();
        this.add(mark);
        this.chipMarks.set(it.icon, mark);
        mark.setData('rect', new Phaser.Geom.Rectangle(lx - 3, ly - 10, w - 8, 20));
        const key = it.icon;
        const hitR = scene.add.rectangle(lx - 3 + (w - 8) / 2, ly, w - 8, 20, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
        hitR.on('pointerdown', () => this.setChip(this.chip === key ? null : key));
        this.add(hitR);
        const ic = addPixelIcon(scene, it.icon, lx + 8, ly, 12); if (ic) this.add(ic);
      }
      else {
        const g = scene.add.graphics();
        if (it.dot !== undefined) { g.fillStyle(it.dot, 1); g.fillCircle(lx + 8, ly, 4); g.lineStyle(1, 0xffffff, 0.9); g.strokeCircle(lx + 8, ly, 4); }
        else if (it.ring !== undefined) { g.lineStyle(2, it.ring, 1); g.strokeCircle(lx + 8, ly, 5); }
        else if (it.pin) this.drawPinShape(g, lx + 8, ly + 5);
        this.add(g);
      }
      t.setPosition(lx + 20, ly);
      this.add(t);
      lx += w;
    }
    // 188차 — 조작 안내 줄 삭제(기능을 글로 적지 않는다 — 체험 가이드가 가르친다)

    // 초기 배율 — 지도가 뷰포트에 딱 들어가는 배율
    this.minZoom = Math.min(this.view.w / cfg.cols, this.view.h / cfg.rows);
    this.zoom = this.minZoom;
    this.panX = (this.view.w - cfg.cols * this.zoom) / 2;
    this.panY = (this.view.h - cfg.rows * this.zoom) / 2;
    // 플레이어가 있는 곳을 처음부터 크게
    const p = cfg.player();
    // 267차 — 작은 맵(홈타운 73×59칸)은 2.2배로도 뷰에 다 들어와 끌 거리가 없었다 → 적어도 뷰의 1.6배가 되는 배율로 연다
    //   최대 배율(8)로 열면 휠 확대가 막혀 가이드 「휠 한 번」이 확대 방향으로는 안 넘어갔다 → 0.7배 아래에서 연다
    this.zoomAt(this.view.w / 2, this.view.h / 2, Math.min(MAX_ZOOM * 0.7, Math.max(this.minZoom * 1.6, 2.2)),
      (p.x / cfg.worldW) * cfg.cols, (p.y / cfg.worldH) * cfg.rows);

    // 입력 — 휠·드래그
    const inView = (px: number, py: number): boolean =>
      px >= this.view.x && px <= this.view.x + this.view.w && py >= this.view.y && py <= this.view.y + this.view.h;
    // 155차 사용자 지시 — 휠 확대/축소는 커서가 아니라 **내 현재 위치를 뷰 가운데에 두고** 한다.
    this.wheelH = (ptr, _go, _dx, dy) => {
      if (this.listC.visible && this.listRect.contains(ptr.x, ptr.y)) {
        this.listScroll = Phaser.Math.Clamp(this.listScroll + (dy > 0 ? 3 : -3), 0, Math.max(0, this.results.length - this.listRows()));
        this.listSig = ''; this.renderList();
        return;
      }
      if (!inView(ptr.x, ptr.y)) return;
      const f = dy > 0 ? 1 / 1.18 : 1.18;
      const me = cfg.player();
      this.zoomAt(this.view.w / 2, this.view.h / 2, Phaser.Math.Clamp(this.zoom * f, Math.min(this.minZoom, 0.6), MAX_ZOOM),
        (me.x / cfg.worldW) * cfg.cols, (me.y / cfg.worldH) * cfg.rows);
    };
    scene.input.on('wheel', this.wheelH);
    const hit = scene.add.rectangle(this.view.x + this.view.w / 2, this.view.y + this.view.h / 2, this.view.w, this.view.h, 0xffffff, 0.001)
      .setInteractive({ useHandCursor: true });
    let lastDown = 0;
    hit.on('pointerdown', (ptr: Phaser.Input.Pointer) => {
      const now = scene.time.now;
      if (ptr.rightButtonDown()) {
        // 핀 설정 / 핀 근처(12px)면 제거
        const mx = (ptr.x - this.view.x - this.panX) / this.zoom, my = (ptr.y - this.view.y - this.panY) / this.zoom;
        const wx = (mx / cfg.cols) * cfg.worldW, wy = (my / cfg.rows) * cfg.worldH;
        const cur = MapPinStore.get(cfg.regionId);
        if (cur && Math.hypot(this.toVX(cur.x) - (ptr.x - this.view.x), this.toVY(cur.y) - (ptr.y - this.view.y)) < 12) MapPinStore.clear(cfg.regionId);
        else MapPinStore.set(cfg.regionId, Math.max(0, Math.min(cfg.worldW, wx)), Math.max(0, Math.min(cfg.worldH, wy)));
        this.drawMarkers();
        return;
      }
      if (now - lastDown < 320) {
        // 더블클릭 = 그 자리를 중심으로
        const mx = (ptr.x - this.view.x - this.panX) / this.zoom, my = (ptr.y - this.view.y - this.panY) / this.zoom;
        this.zoomAt(this.view.w / 2, this.view.h / 2, Math.max(this.zoom, 3), mx, my);
        lastDown = 0;
        return;
      }
      lastDown = now;
      this.dragging = { sx: ptr.x, sy: ptr.y, px: this.panX, py: this.panY };
    });
    this.moveH = (ptr) => {
      if (!this.dragging) { if (this.overList(ptr.x, ptr.y)) this.hideMarkerTip(); else this.hoverAt(ptr.x, ptr.y); return; }
      this.panX = this.dragging.px + (ptr.x - this.dragging.sx) * DRAG_DIR;
      this.panY = this.dragging.py + (ptr.y - this.dragging.sy) * DRAG_DIR;
      this.clampPan();
      // 267차 — 「끌어 보자」는 포인터가 아니라 **지도가 실제로 움직인 거리**로 통과한다(옛 판정은 지도가 못 박힌 채 넘어갔다)
      if (Math.hypot(this.panX - this.dragging.px, this.panY - this.dragging.py) > 24) this.tourDragged = true;
      this.layout();
    };
    this.upH = () => { this.dragging = null; };
    scene.input.on('pointermove', this.moveH);
    scene.input.on('pointerup', this.upH);
    this.add(hit);
    this.sendToBack(hit); this.moveTo(hit, this.getIndex(this.mapC) + 1);
    this.add(this.listC);
    // 검색 칸 밖을 누르면 입력을 끝낸다
    this.downH = (ptr: Phaser.Input.Pointer) => { if (this.searchInput && !this.searchRect.contains(ptr.x, ptr.y)) this.stopSearch(); };
    scene.input.on('pointerdown', this.downH);
    this.renderSearch();

    this.tickEv = scene.time.addEvent({ delay: 120, loop: true, callback: () => this.drawMarkers() });
    this.layout();
    applyScreenFixed(this);
    this.once('destroy', () => {
      scene.input.off('wheel', this.wheelH);
      scene.input.off('pointermove', this.moveH);
      scene.input.off('pointerup', this.upH);
      scene.input.off('pointerdown', this.downH);
      this.searchInput?.close();
      this.searchInput = undefined;
      this.tickEv?.remove(false);
      this.maskG.destroy();
    });
    maybeStartTour(scene, () => this.buildTour());
  }

  // ── 체험 가이드 (188차) ──
  private viewRect(): Phaser.Geom.Rectangle {
    return new Phaser.Geom.Rectangle(this.view.x, this.view.y, this.view.w, this.view.h);
  }

  /** 내 위치 둘레 (화면 좌표 — 뷰 안으로 자른다) */
  private meRect(): Phaser.Geom.Rectangle {
    const p = this.cfg.player();
    const x = Phaser.Math.Clamp(this.view.x + this.toVX(p.x), this.view.x + 30, this.view.x + this.view.w - 30);
    const y = Phaser.Math.Clamp(this.view.y + this.toVY(p.y), this.view.y + 30, this.view.y + this.view.h - 30);
    return new Phaser.Geom.Rectangle(x - 30, y - 30, 60, 60);
  }

  /**
   * 첫 열기 체험 가이드 — 지도가 하는 일 = **내 위치 · 확대 · 둘러보기 · 아이콘 · 핀**.
   * 지도는 화면 전체라 말풍선은 짚는 자리(주로 내 위치) 옆에 앉는다.
   */
  private buildTour(): TourOptions {
    let zoom0 = 0;
    let pin0 = '';
    const pinSig = (): string => { const p = MapPinStore.get(this.cfg.regionId); return p ? `${Math.round(p.x)},${Math.round(p.y)}` : ''; };
    // 시작 시점에 갈래를 정해 둔다 — skipIf가 진행 중에 뒤집히면 「n / N」 쪽수가 흔들린다
    const hasLabeled = this.cfg.markers().some((m) => !!m.label);
    const markerRect = (): Phaser.Geom.Rectangle | null => (this.tourMarker
      ? new Phaser.Geom.Rectangle(this.view.x + this.tourMarker.x - 12, this.view.y + this.tourMarker.y - 12, 24, 24) : null);
    let anchor: () => Phaser.Geom.Rectangle | null = () => this.meRect();
    const at = (f: () => Phaser.Geom.Rectangle | null) => (): void => { anchor = f; };
    return {
      id: 'fullmap',
      anchor: () => anchor(),
      alive: () => this.active && !!this.scene,
      steps: [
        {
          text: '지도\n빨간 점이 나',
          target: () => this.meRect(),
        },
        {
          text: '휠 굴리기\n가까이 보면 가게 이름이 보인다',
          target: () => this.meRect(),
          allow: () => [this.viewRect()],
          onEnter: () => { zoom0 = this.zoom; },
          wait: () => Math.abs(this.zoom - zoom0) > 0.01,
        },
        {
          text: '끌기\n지도를 옮겨 둘러본다',
          target: () => this.meRect(),
          dragTo: () => { const m = this.meRect(); return new Phaser.Geom.Rectangle(m.x - 160, m.y - 60, m.width, m.height); },
          allow: () => [this.viewRect()],
          onEnter: () => { this.tourDragged = false; },
          wait: () => this.tourDragged,
        },
        {
          text: '마우스 올리기\n무엇이 있는 곳인지 보인다',
          target: markerRect,
          skipIf: () => !hasLabeled,
          onEnter: () => { this.tourTipShown = false; anchor = markerRect; },
          wait: () => this.tourTipShown || !this.tourMarker,
        },
        {
          text: '아이콘 뜻\n누르면 그 종류만',
          target: () => this.legendRect,
          onEnter: at(() => this.legendRect),
        },
        {
          text: '이름으로 찾기',
          target: () => this.searchRect,
          onEnter: at(() => this.searchRect),
        },
        {
          text: '우클릭\n핀을 꽂으면 거리에서 길을 안내한다',
          target: () => this.viewRect(),
          onEnter: () => { pin0 = pinSig(); anchor = () => this.meRect(); },
          wait: () => pinSig() !== '' && pinSig() !== pin0,
        },
        {
          text: '핀 뽑기\n다시 우클릭한다',
          target: () => (this.pinBtn?.visible ? this.pinBtn.getBounds() : null),
          onEnter: at(() => (this.pinBtn?.visible ? this.pinBtn.getBounds() : null)),
        },
      ],
    };
  }

  /** 뷰포트 좌표 (vx, vy)를 고정한 채 배율 변경 — 지도 좌표(mx, my)를 주면 그 점을 (vx, vy)에 둔다 */
  private zoomAt(vx: number, vy: number, z: number, mx?: number, my?: number): void {
    const px = mx ?? (vx - this.panX) / this.zoom;
    const py = my ?? (vy - this.panY) / this.zoom;
    this.zoom = z;
    this.panX = vx - px * z;
    this.panY = vy - py * z;
    this.clampPan();
    this.layout();
  }

  /**
   * 267차 — 위키 지도 뷰어처럼 **지도가 뷰보다 작아도 끌린다**(사용자 「지도가 작아서 끌리지 않는 것 같은데, wiki에 반영된
   * 지도 드래깅되는 것처럼」). 옛 규칙은 작은 축에서 가운데에 못 박아, 홈타운 같은 작은 맵은 튜토리얼 「끌어 보자」가 끌리지 않았다.
   * 지금은 지도 가장자리가 뷰 안쪽 여백(MARGIN)까지 들어오는 범위에서 어느 쪽으로든 움직인다.
   */
  private clampPan(): void {
    const w = this.cfg.cols * this.zoom, h = this.cfg.rows * this.zoom;
    const M = PAN_MARGIN;
    this.panX = Phaser.Math.Clamp(this.panX, Math.min(this.view.w - w, M), Math.max(0, this.view.w - w - M));
    this.panY = Phaser.Math.Clamp(this.panY, Math.min(this.view.h - h, M), Math.max(0, this.view.h - h - M));
  }

  private layout(): void {
    this.mapImg.setPosition(this.panX, this.panY).setScale(this.zoom);
    this.zoomText.setText(`×${this.zoom.toFixed(1)}`);
    this.drawMarkers();
  }

  private toVX(wx: number): number { return this.panX + (wx / this.cfg.worldW) * this.cfg.cols * this.zoom; }
  private toVY(wy: number): number { return this.panY + (wy / this.cfg.worldH) * this.cfg.rows * this.zoom; }

  private drawPinShape(g: Phaser.GameObjects.Graphics, x: number, y: number): void {
    // 핀 — 끝이 아래를 향하는 물방울
    g.fillStyle(0x16181d, 0.9); g.fillTriangle(x - 6, y - 8, x + 6, y - 8, x, y + 2); g.fillCircle(x, y - 9, 6.5);
    g.fillStyle(0x5cd0ff, 1); g.fillTriangle(x - 4.5, y - 8, x + 4.5, y - 8, x, y); g.fillCircle(x, y - 9, 5);
    g.fillStyle(0x16181d, 1); g.fillCircle(x, y - 9, 2);
  }

  /**
   * 마커 정보 카드 (200차 — 구: 이름 한 줄) — 앵커 = 마커 둘레, 지도 뷰 안에서 여유가 큰 쪽으로 펼친다.
   * 같은 자리(10px)에 여럿이면 목록으로 — 축소 지도는 셀 충돌로 하나만 그리므로 가려진 것도 여기서 드러난다.
   */
  private showMarkerTip(vx: number, vy: number, items: MiniMarker[], anchor: { wx: number; wy: number }): void {
    const p = this.cfg.player();
    const from = this.cfg.metersPerPx ? { x: p.x, y: p.y, metersPerPx: this.cfg.metersPerPx } : null;
    const pin = MapPinStore.get(this.cfg.regionId);
    const sig = `${Math.round(vx)},${Math.round(vy)}|${tipSignature(items, from, pin)}`;
    this.tourTipShown = true;
    this.tipAnchor = anchor;
    if (sig === this.markerTipSig && this.markerTip) return;
    this.hideMarkerTip();
    this.tipAnchor = anchor;
    this.markerTipSig = sig;
    const { c, w, h } = buildMarkerTip(this.scene, items, from, { pinnedAt: pin, onPick: (m) => this.toggleMarkerPin(m) });
    const ax = this.view.x + vx, ay = this.view.y + vy;
    placeTip(c, w, h, new Phaser.Geom.Rectangle(ax - 10, ay - 10, 20, 20),
      new Phaser.Geom.Rectangle(this.view.x + 2, this.view.y + 2, this.view.w - 4, this.view.h - 4));
    const ring = this.scene.add.graphics();
    ring.lineStyle(2, 0xffffff, 0.95); ring.strokeCircle(ax, ay, 9);
    ring.lineStyle(1, 0x16181d, 0.9); ring.strokeCircle(ax, ay, 10.5);
    this.add([ring, c]);
    this.markerTip = c;
    this.markerRing = ring;
    this.tipRect = new Phaser.Geom.Rectangle(c.x, c.y, w, h);
    applyScreenFixed(this);
    restoreHandCursor(this.scene);
  }

  private hideMarkerTip(): void {
    const had = !!this.markerTip;
    this.markerTip?.destroy();
    this.markerTip = undefined;
    this.markerRing?.destroy();
    this.markerRing = undefined;
    this.markerTipSig = '';
    this.tipAnchor = null;
    this.tipRect = null;
    if (had) restoreHandCursor(this.scene);
  }

  /** 201차 — 카드를 누르면 그 자리에 핀(이미 꽂힌 자리면 뽑는다) — 우클릭 핀과 같은 저장소 */
  private toggleMarkerPin(m: MiniMarker): void {
    const region = this.cfg.regionId;
    if (isPinnedAt(m, MapPinStore.get(region))) MapPinStore.clear(region);
    else MapPinStore.set(region, m.wx, m.wy);
    this.drawMarkers();
  }

  /**
   * 마커 호버 (188차 재작성) — 화면 좌표 (px, py) 가까이(9px) 그려진 이름 있는 마커가 있으면 정보 카드를 세운다.
   * 구 방식(마커마다 투명 히트 사각형 + pointerover)은 두 겹으로 죽어 있었다 —
   *  ① 지도 드래그용 뷰 히트가 마커보다 **위**에 깔려(topOnly) 마커가 pointerover를 받지 못했고,
   *  ② 마커가 120ms마다 다시 그려져 포인터가 멈춰 있으면 이름표가 곧바로 사라졌다.
   * 201차 — 포인터가 카드 위나 마커→카드 통로 안이면 지금 카드를 붙잡는다(카드를 눌러 핀을 꽂을 수 있게).
   */
  private hoverAt(px: number, py: number): void {
    const vx = px - this.view.x, vy = py - this.view.y;
    let hit: { x: number; y: number; m: MiniMarker } | null = null;
    if (this.markerTip && this.tipAnchor && this.tipRect) {
      const a = this.tipAnchor;
      const hx = this.toVX(a.wx), hy = this.toVY(a.wy);
      if (tipHolds(px, py, { x: this.view.x + hx, y: this.view.y + hy }, this.tipRect)) {
        // 그 자리 마커 — 핀을 꽂으면 핀(우선순위 4)이 셀을 차지해 가게는 「안 그린 것」이 되므로 그린 여부와 무관하게 찾는다
        const same = this.labeled.find((m) => Math.abs(m.m.wx - a.wx) < 0.5 && Math.abs(m.m.wy - a.wy) < 0.5);
        if (same) hit = same;
      }
    }
    if (!hit && vx >= 0 && vy >= 0 && vx <= this.view.w && vy <= this.view.h) {
      let bestD = 9;
      for (const m of this.labeled) {
        if (!m.drawn) continue;
        const d = Math.hypot(m.x - vx, m.y - vy);
        if (d <= bestD) { bestD = d; hit = m; }
      }
    }
    if (!hit) { this.hideMarkerTip(); return; }
    const h = hit;
    // 그 자리(10px)에 있는 것 전부 — 그려진 것(우선순위 높은 것)이 먼저
    const items = tipItems(this.labeled
      .filter((m) => Math.hypot(m.x - h.x, m.y - h.y) <= 10)
      .sort((a, b) => Number(b.drawn) - Number(a.drawn) || b.m.priority - a.m.priority)
      .map((m) => m.m));
    this.showMarkerTip(h.x, h.y, items, { wx: h.m.wx, wy: h.m.wy });
  }

  private drawMarkers(): void {
    this.labeled = [];
    const c = this.markerC;
    c.removeAll(true);
    const toX = (wx: number): number => this.toVX(wx);
    const toY = (wy: number): number => this.toVY(wy);
    const inside = (x: number, y: number): boolean => x >= -8 && y >= -8 && x <= this.view.w + 8 && y <= this.view.h + 8;
    // 아이콘 크기 — 화면 기준 12px 고정(줌과 무관). 축소 지도에서는 셀 충돌을 걸러 더미를 막는다.
    const cell = this.zoom < 1.5 ? 14 : this.zoom < 3 ? 10 : 0;
    const taken = new Set<string>();
    // 체험 가이드용 — 뷰 가운데에 가장 가까운 이름 있는 마커
    let best: { x: number; y: number; d: number } | null = null;
    const all = this.cfg.markers();
    this.updateResults(all);
    const filtering = this.filtering();
    const hitKeys = filtering ? new Set(this.results.map(markerKey)) : null;
    const rings = filtering ? this.scene.add.graphics() : null;
    for (const m of [...all].sort((a, b) => b.priority - a.priority)) {
      const x = toX(m.wx), y = toY(m.wy);
      if (!inside(x, y)) continue;
      if (cell > 0) {
        const k = `${Math.floor(x / cell)}:${Math.floor(y / cell)}`;
        if (taken.has(k)) {
          // 그리지는 않지만 정보 카드 목록에는 넣는다(200차 — 겹쳐 가려진 가게도 이름을 알 수 있게)
          if (m.label) this.labeled.push({ x, y, m, drawn: false });
          continue;
        }
        taken.add(k);
      }
      const img = addPixelIcon(this.scene, m.icon, x, y, 12);
      if (!img) continue;
      c.add(img);
      if (hitKeys) {
        if (hitKeys.has(markerKey(m))) { rings!.lineStyle(3, 0x16181d, 0.9); rings!.strokeCircle(x, y, 10); rings!.lineStyle(2, 0xffffff, 1); rings!.strokeCircle(x, y, 9); }
        else img.setAlpha(0.3);
      }
      // 165차 — 마커에 마우스를 올리면 이름을 보여 준다(지도 범례만으로는 누가 누구인지 모른다)
      if (m.label) {
        this.labeled.push({ x, y, m, drawn: true });
        if (x > 16 && y > 16 && x < this.view.w - 16 && y < this.view.h - 16) {
          const d = Math.hypot(x - this.view.w / 2, y - this.view.h / 2);
          if (!best || d < best.d) best = { x, y, d };
        }
      }
    }
    if (rings) c.add(rings);
    this.tourMarker = best ? { x: best.x, y: best.y } : null;
    // 목표 — 금색 링 + 라벨
    const t = this.cfg.target();
    if (t) {
      const x = toX(t.x), y = toY(t.y);
      if (inside(x, y)) {
        const g = this.scene.add.graphics();
        g.lineStyle(2, 0xffd257, 1); g.strokeCircle(x, y, 9);
        g.lineStyle(1, 0x5a3d00, 1); g.strokeCircle(x, y, 11);
        c.add(g);
        // 259차 — 지도 표시 이름도 바탕 상자 없이 흰 테 글자(R14 · 사용자 「지도 표시 이름 5곳도 흰 테 글자로」)
        const lbl = this.scene.add.text(x, y - 13, t.label, worldLabelStyle(10)).setOrigin(0.5, 1);
        c.add(lbl);
      }
    }
    // 핀
    const pin = MapPinStore.get(this.cfg.regionId);
    this.pinBtn?.setVisible(!!pin);
    if (pin) {
      const x = toX(pin.x), y = toY(pin.y);
      if (inside(x, y)) {
        const g = this.scene.add.graphics();
        this.drawPinShape(g, x, y);
        c.add(g);
        const lbl = this.scene.add.text(x, y - 20, '핀', worldLabelStyle(10)).setOrigin(0.5, 1);
        c.add(lbl);
      }
    }
    // 다른 사람 (멀티) — 파란 점 + 이름
    for (const pr of this.cfg.peers()) {
      const x = toX(pr.x), y = toY(pr.y);
      if (!inside(x, y)) continue;
      const dot = this.scene.add.circle(x, y, 3.5, 0x5c9cff).setStrokeStyle(1.2, 0xffffff, 0.9);
      c.add(dot);
      const t = this.scene.add.text(x, y - 6, pr.name, worldLabelStyle(9)).setOrigin(0.5, 1);
      c.add(t);
    }
    // 나 — 빨간 점, 깜빡임(실시간 위치 — 250ms마다 다시 그린다)
    const p = this.cfg.player();
    const px = toX(p.x), py = toY(p.y);
    const blink = 0.45 + 0.55 * Math.abs(Math.sin(this.scene.time.now / 300));
    const halo = this.scene.add.circle(px, py, 8, 0xff4040, 0.25 * blink);
    const me = this.scene.add.circle(px, py, 4, 0xff4040).setStrokeStyle(1.5, 0xffffff, 0.95).setAlpha(0.6 + 0.4 * blink);
    c.add([halo, me]);
    const meLbl = this.scene.add.text(px, py + 7, '나', worldLabelStyle(9)).setOrigin(0.5, 0);
    c.add(meLbl);
    // 다시 그린 뒤에도 포인터가 마커 위에 머물러 있으면 카드를 그대로 둔다(가만히 있어도 사라지지 않게 —
    // 내용·위치가 같으면 서명이 같아 다시 만들지 않는다). 지도를 끄는 중이면 숨긴다.
    const ptr = this.scene.input.activePointer;
    if (this.dragging) this.hideMarkerTip();
    else this.hoverAt(ptr.x, ptr.y);
  }

  // ── 찾기 (385) ──
  private filtering(): boolean { return this.query.trim().length > 0 || this.chip !== null; }

  private setChip(icon: string | null): void {
    this.chip = icon;
    this.listScroll = 0;
    for (const [k, g] of this.chipMarks) {
      g.clear();
      if (k !== icon) continue;
      const r = g.getData('rect') as Phaser.Geom.Rectangle;
      g.fillStyle(0xe5a93b, 0.28); g.fillRoundedRect(r.x, r.y, r.width, r.height, 4);
      g.lineStyle(1.2, 0xe5a93b, 1); g.strokeRoundedRect(r.x, r.y, r.width, r.height, 4);
    }
    this.drawMarkers();
  }

  /** 걸러 낸 마커 — 종류 칩 × 검색어(이름 · 종류 · 파는 것) · 가까운 순 */
  private updateResults(all: MiniMarker[]): void {
    if (!this.filtering()) { this.results = []; this.renderList(); return; }
    const q = this.query.trim().toLowerCase().replace(/\s+/g, '');
    const icons = this.chip ? (CHIP_ICONS[this.chip] ?? [this.chip]) : null;
    const p = this.cfg.player();
    const seen = new Set<string>();
    this.results = all
      .filter((m) => !!m.label && (!icons || icons.includes(m.icon)))
      .filter((m) => !q || [m.label, m.sub, m.goods].some((v) => !!v && v.toLowerCase().replace(/\s+/g, '').includes(q)))
      .filter((m) => { const k = markerKey(m); if (seen.has(k)) return false; seen.add(k); return true; })
      .sort((a, b) => Math.hypot(a.wx - p.x, a.wy - p.y) - Math.hypot(b.wx - p.x, b.wy - p.y));
    this.renderList();
  }

  private listRows(): number { return Math.max(1, Math.floor((this.listRect.height - 30) / ROW_H)); }

  private overList(x: number, y: number): boolean { return this.listC.visible && this.listRect.contains(x, y); }

  /** 결과 목록 — 보이는 줄만 만든다(윈도우드 렌더 — 마스크는 입력을 자르지 않는다) */
  private renderList(): void {
    const show = this.filtering();
    this.listC.setVisible(show);
    if (!show) { if (this.listSig) { this.listC.removeAll(true); this.listSig = ''; } return; }
    const rows = this.listRows();
    this.listScroll = Phaser.Math.Clamp(this.listScroll, 0, Math.max(0, this.results.length - rows));
    const mpp = this.cfg.metersPerPx ?? 0;
    const p = this.cfg.player();
    const dist = (m: MiniMarker): string => {
      if (!mpp) return '';
      const d = Math.hypot(m.wx - p.x, m.wy - p.y) * mpp;
      return d < 15 ? '' : d < 1000 ? `${Math.round(d / 10) * 10}m` : `${(d / 1000).toFixed(1)}km`;
    };
    const pin = MapPinStore.get(this.cfg.regionId);
    const shown = this.results.slice(this.listScroll, this.listScroll + rows);
    const sig = `${this.listScroll}|${this.results.length}|${pin ? `${Math.round(pin.x)},${Math.round(pin.y)}` : ''}|${shown.map((m) => markerKey(m) + dist(m)).join(';')}`;
    if (sig === this.listSig) return;
    this.listSig = sig;
    const sc = this.scene;
    this.listC.removeAll(true);
    const R = this.listRect;
    // 목록 높이는 줄 수만큼(빈 칸을 늘이지 않는다)
    const h = 30 + Math.max(1, shown.length) * ROW_H + 6;
    const bg = sc.add.graphics();
    paintHudPanel(bg, R.x, R.y, R.width, h, { alpha: 0.95 });
    const block = sc.add.rectangle(R.x + R.width / 2, R.y + h / 2, R.width, h, 0xffffff, 0.001).setInteractive();
    this.listC.add([bg, block]);
    const head = sc.add.text(R.x + 10, R.y + 15, this.results.length ? `찾은 곳 ${this.results.length}` : '찾은 곳 없음', {
      fontFamily: FONT, fontSize: '12px', color: '#F6D58A', fontStyle: 'bold',
    }).setOrigin(0, 0.5);
    this.listC.add(head);
    shown.forEach((m, i) => {
      const y = R.y + 30 + i * ROW_H;
      const pinned = isPinnedAt(m, pin);
      const rowBg = sc.add.rectangle(R.x + R.width / 2, y + ROW_H / 2, R.width - 8, ROW_H - 2, pinned ? 0x2a4a66 : 0x101215, pinned ? 0.9 : 0.55)
        .setInteractive({ useHandCursor: true });
      rowBg.on('pointerover', () => rowBg.setFillStyle(0x24324a, 0.95));
      rowBg.on('pointerout', () => rowBg.setFillStyle(pinned ? 0x2a4a66 : 0x101215, pinned ? 0.9 : 0.55));
      rowBg.on('pointerdown', () => this.pickResult(m));
      this.listC.add(rowBg);
      const ic = addPixelIcon(sc, m.icon, R.x + 16, y + ROW_H / 2, 12);
      if (ic) this.listC.add(ic);
      const dTxt = sc.add.text(R.x + R.width - 10, y + ROW_H / 2, dist(m), { fontFamily: FONT, fontSize: '10px', color: '#9CA3B2' }).setOrigin(1, 0.5);
      const name = sc.add.text(R.x + 28, y + ROW_H / 2, m.label ?? '', { fontFamily: FONT, fontSize: '12px', color: '#F0ECE1' }).setOrigin(0, 0.5);
      clampTextWidth(name, R.width - 28 - dTxt.width - 18);
      this.listC.add([name, dTxt]);
    });
    if (this.results.length > rows) {
      // 스크롤바 — 몇째 줄을 보고 있는지
      const trackY = R.y + 30, trackH = rows * ROW_H;
      const thumbH = Math.max(16, trackH * rows / this.results.length);
      const thumbY = trackY + (trackH - thumbH) * (this.listScroll / (this.results.length - rows));
      const sb = sc.add.graphics();
      sb.fillStyle(0x2a2f3a, 0.9); sb.fillRect(R.x + R.width - 4, trackY, 2, trackH);
      sb.fillStyle(0xe5a93b, 0.95); sb.fillRect(R.x + R.width - 5, thumbY, 4, thumbH);
      this.listC.add(sb);
    }
    applyScreenFixed(this);
  }

  /** 결과 한 줄 — 지도를 그 자리로 · 핀을 꽂는다(이미 꽂혀 있으면 뽑는다) */
  private pickResult(m: MiniMarker): void {
    const cfg = this.cfg;
    const mx = (m.wx / cfg.worldW) * cfg.cols, my = (m.wy / cfg.worldH) * cfg.rows;
    this.zoomAt((this.view.w - LIST_W) / 2, this.view.h / 2, Math.max(this.zoom, 3), mx, my);
    this.toggleMarkerPin(m);
    this.listSig = ''; this.renderList();
  }

  private renderSearch(): void {
    const sc = this.scene;
    this.searchC.removeAll(true);
    const { x, y, width: w, height: h } = this.searchRect;
    const editing = !!this.searchInput;
    const g = sc.add.graphics();
    g.fillStyle(0x101215, 0.95); g.fillRect(x, y, w, h);
    g.lineStyle(1.2, editing ? 0xe5a93b : 0x424958, 0.95); g.strokeRect(x, y, w, h);
    // 돋보기(절차 그림 — 이모지 금지)
    g.lineStyle(1.6, editing ? 0x9fe8ff : 0x6f93ad, 1);
    g.strokeCircle(x + 11, y + h / 2 - 1, 4.5);
    g.lineBetween(x + 14.5, y + h / 2 + 2.5, x + 18, y + h / 2 + 6);
    this.searchC.add(g);
    const hasQ = this.query.length > 0;
    const txt = sc.add.text(x + 24, y + h / 2, (hasQ ? this.query : editing ? '' : '이름으로 찾기') + (editing ? '|' : ''), {
      fontFamily: FONT, fontSize: '11px', color: hasQ || editing ? '#F0ECE1' : '#636C7D',
    }).setOrigin(0, 0.5);
    clampTextWidth(txt, w - 24 - (hasQ ? 22 : 6));
    const hit = sc.add.rectangle(x + w / 2, y + h / 2, w, h, 0xffffff, 0.001).setInteractive({ useHandCursor: true });
    hit.on('pointerdown', () => { if (!this.searchInput) this.startSearch(); });
    this.searchC.add([txt, hit]);
    if (hasQ) {
      const cx = sc.add.text(x + w - 11, y + h / 2, '✕', { fontFamily: 'sans-serif', fontSize: '11px', color: '#9CA3B2' })
        .setOrigin(0.5).setInteractive({ useHandCursor: true });
      cx.on('pointerdown', () => { this.query = ''; this.searchInput?.setValue(''); this.listScroll = 0; this.renderSearch(); this.drawMarkers(); });
      this.searchC.add(cx);
    }
    applyScreenFixed(this);
  }

  private startSearch(): void {
    this.searchInput = new TextInput(this.scene, {
      value: this.query,
      maxLength: 20,
      filter: (v) => v.replace(/[\r\n\t]/g, ''),
      onChange: (v) => { this.query = v; this.listScroll = 0; this.renderSearch(); this.drawMarkers(); },
      onSubmit: () => { this.stopSearch(); if (this.results[0]) this.pickResult(this.results[0]); },
      onCancel: () => this.stopSearch(),
    });
    this.renderSearch();
  }

  private stopSearch(): void {
    if (!this.searchInput) return;
    this.searchInput.close();
    this.searchInput = undefined;
    if (this.scene) this.renderSearch();
  }
}
