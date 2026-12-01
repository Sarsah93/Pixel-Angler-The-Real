/**
 * @file ui_palette_codemod.cjs
 * @description UI 파일의 옛 남색 계열 색 · 둥근 사각형을 335 규격(중성 남회색 · 황동 강조 · 각진 틀)으로 옮기는 일괄 변환 (336차)
 *
 * 쓰는 법:  node tools/ui_palette_codemod.cjs [--apply]      (없으면 세기만 한다)
 *
 * 규칙(색 값은 그대로 값으로 바꾼다 — 토큰 import는 창을 손볼 때 따로):
 *  1) 숫자색 `0xRRGGBB` — 색상 190° ~ 240°(파랑 · 남색) · 채도(HSL) ≥ 0.22 · 밝기 ≤ 0.45 인 「남색 바탕 · 테」는
 *     같은 밝기의 중성 남회색(색상 220° · 채도 0.14)으로. 밝은 선택 하늘색(5cd0ff · 7fd0ff)은 황동으로.
 *  2) 글자색 `'#rrggbb'` — 푸른 흰색(밝기 ≥ 0.85) → 본문색 F0ECE1 · 옅은 하늘색 → 한 단 어두운 본문 · 중간 푸른 회색 → 같은 밝기의 중성 회색 ·
 *     채도 높은 하늘색(선택 · 강조) → 밝은 황동 F6D58A.
 *  3) 민트(4af2a1) — 「고름 ? 민트 : …」 꼴은 황동(e5a93b / '#E5A93B'), 그 밖은 팔레트 초록(52b788 / '#7FD6A8').
 *  4) 그림 함수(SKIP_FUNCS) · 그림 색(HEX_SKIP) · 지도 핀(NO_FIXED)은 그대로 둔다.
 *  4-b) `cv(…)` · `cvCss(…)` 안의 색은 건드리지 않는다 — 색 구분 보정 표(ColorAssist)가 그 값으로 찾는다.
 *  5) `fillRoundedRect` · `strokeRoundedRect` → `fillRect` · `strokeRect`(반지름 인자 뺌). 도마 · 놀이판처럼 그림인 파일은 SHAPE_SKIP.
 *
 * ⚠ 그림을 그리는 모듈(아이콘 · 캐릭터 · 손질 그림 · 지도 색)은 대상이 아니다 — FILES에 넣지 않는다.
 */
const fs = require('fs');
const path = require('path');
const ts = require(path.join(__dirname, '..', 'packages', 'client-pc', 'node_modules', 'typescript'));

const ROOT = path.join(__dirname, '..', 'packages', 'client-pc', 'src');
const UI = ['AdvancedCraftPanel', 'AquariumPanel', 'AuctionHousePanel', 'ButcheryPanel', 'CollapseOverlay', 'ConsignListPanel', 'ContextMenu',
  'CookingPanel', 'CoolerPanel', 'CoolerSwapPanel', 'CraftBoard', 'CraftResultDialog', 'CurePanel', 'DayReportPanel', 'Dialogs', 'DialoguePanel',
  'DraggablePanel', 'EquipmentPanel', 'FarmPanel', 'FarmWorkPanel', 'FieldEventManager', 'FridgePanel', 'FullMapPanel',
  'GeneralMeetingPanel', 'GiftPickerPanel', 'GuidePanel', 'HelpLibraryPanel', 'HomeDecorMode', 'HomeInfoPanels', 'HomeStoragePanel',
  'InteractChoicePanel', 'InventoryPanel', 'ItemDetailPanel', 'JournalPanel', 'LicensePanel', 'MailboxPanel', 'MapMarkerTip', 'MillPanel',
  'MonologuePanel', 'PauseMenu', 'PeerInfoPanel', 'ProcessPanel', 'RegionHud', 'SashimiPanel', 'ScreenToast', 'ShopCartDialog', 'ShopPanel',
  'SignboardPanel', 'StatusPanel', 'StoryCinematicPanel', 'StoveDeployPanel', 'TradePanel', 'TrapDeployPanel', 'TrayPullPanel', 'UtilizationPanel'];
const SCENES = ['MainMenuScene', 'MultiplayerLobbyScene', 'CharacterCreateScene', 'WorldMapScene', 'AnglerLogScene', 'CreditsScene'];
const FILES = [...UI.map((n) => `ui/${n}.ts`), ...SCENES.map((n) => `scenes/${n}.ts`)];
/** 모양(둥근 사각형)은 그대로 두는 파일 — 도마 · 놀이판 · 지도 그림이 섞여 있다 */
/** 그림을 그리는 함수 — 그 안의 색은 건드리지 않는다(메인 화면 바다 · 하늘 · 컷씬 도트 · 손질 유도선) */
const SKIP_FUNCS = {
  'scenes/MainMenuScene.ts': ['drawBackground'],
  'ui/StoryCinematicPanel.ts': ['drawFamilyPhoto'],
  'ui/ButcheryPanel.ts': ['strokeGuideLine'],
};
/** 그림 색이라 그대로 두는 값(파일별) — 블루베리 열매 */
const HEX_SKIP = { 'ui/FarmWorkPanel.ts': new Set(['3a4aa8']) };
/** 지도 핀 색(하늘색)은 그대로 두는 파일 */
const NO_FIXED = new Set(['ui/FullMapPanel.ts', 'ui/RegionHud.ts']);
const SHAPE_SKIP = new Set(['ui/ButcheryPanel.ts', 'ui/SashimiPanel.ts', 'ui/ForageGamePanel.ts', 'ui/FullMapPanel.ts', 'scenes/WorldMapScene.ts', 'ui/RegionHud.ts']);

function hsl(hex) {
  const r = parseInt(hex.slice(0, 2), 16) / 255, g = parseInt(hex.slice(2, 4), 16) / 255, b = parseInt(hex.slice(4, 6), 16) / 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  let h = 0; const s = d === 0 ? 0 : d / (1 - Math.abs(2 * l - 1));
  if (d !== 0) { if (mx === r) h = ((g - b) / d) % 6; else if (mx === g) h = (b - r) / d + 2; else h = (r - g) / d + 4; h *= 60; if (h < 0) h += 360; }
  return { h, s, l, chroma: d * 255 };
}
function fromHsl(h, s, l) {
  const c = (1 - Math.abs(2 * l - 1)) * s, x = c * (1 - Math.abs(((h / 60) % 2) - 1)), m = l - c / 2;
  const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
  return [r, g, b].map((v) => Math.round((v + m) * 255).toString(16).padStart(2, '0')).join('');
}
const NUM_FIXED = { '5cd0ff': 'e5a93b', '7fd0ff': 'f6d58a' };
function mapNum(hex, rel) {
  if (NUM_FIXED[hex]) return NO_FIXED.has(rel) ? null : NUM_FIXED[hex];
  const { h, s, l } = hsl(hex);
  if (h >= 190 && h <= 240 && s >= 0.22 && l <= 0.45 && l > 0.02) return fromHsl(220, 0.14, l);
  return null;
}
function mapCss(hex) {
  const { h, s, l, chroma } = hsl(hex);
  if (!(h >= 185 && h <= 235) || s < 0.12) return null;
  if (chroma >= 75 && l >= 0.6) return 'F6D58A';                 // 채도 높은 하늘색 = 고름 · 강조
  if (l >= 0.85) return 'F0ECE1';
  if (l >= 0.76) return 'DCD8CE';
  if (l >= 0.3) return fromHsl(220, 0.12, l).toUpperCase();
  return null;
}
const SEL = /(?:\b(?:selected|isSelected|sel|isSel|active|isActive|hover|hovered|on|isOn|cur|isCur|current|picked|chosen|focused|open|checked)\b|===\s*[\w.'"[\]]+)\s*\?\s*$/;

let total = { num: 0, css: 0, mint: 0, shape: 0, files: 0 };
const APPLY = process.argv.includes('--apply');
const SHOW = (() => { const i = process.argv.indexOf('--show'); return i > 0 ? process.argv[i + 1] : ''; })();
for (const rel of FILES) {
  const file = path.join(ROOT, rel);
  if (!fs.existsSync(file)) { console.log('없음', rel); continue; }
  const src = fs.readFileSync(file, 'utf8');
  const sf = ts.createSourceFile(rel, src, ts.ScriptTarget.Latest, true);
  const protect = []; const edits = [];
  const skipFuncs = new Set(SKIP_FUNCS[rel] || []);
  const hexSkip = HEX_SKIP[rel] || new Set();
  const visit = (n) => {
    if ((ts.isMethodDeclaration(n) || ts.isFunctionDeclaration(n)) && n.name && skipFuncs.has(n.name.getText(sf))) {
      protect.push([n.getStart(sf), n.getEnd()]);
      return;                                                     // 그림 함수 안은 모양도 그대로
    }
    if (ts.isCallExpression(n)) {
      const callee = n.expression;
      if (ts.isIdentifier(callee) && (callee.text === 'cv' || callee.text === 'cvCss')) protect.push([n.getStart(sf), n.getEnd()]);
      if (!SHAPE_SKIP.has(rel) && ts.isPropertyAccessExpression(callee) && /^(fill|stroke)RoundedRect$/.test(callee.name.text) && n.arguments.length >= 4) {
        const name = callee.name;
        edits.push({ s: name.getStart(sf), e: name.getEnd(), t: callee.name.text.replace('RoundedRect', 'Rect'), k: 'shape' });
        if (n.arguments.length > 4) edits.push({ s: n.arguments[3].getEnd(), e: n.arguments[n.arguments.length - 1].getEnd(), t: '', k: 'arg' });
      }
    }
    ts.forEachChild(n, visit);
  };
  visit(sf);
  const isProtected = (pos) => protect.some(([a, b]) => pos >= a && pos < b);
  const re = /0x([0-9a-fA-F]{6})\b|'#([0-9a-fA-F]{6})'/g;
  let m;
  while ((m = re.exec(src))) {
    if (isProtected(m.index)) continue;
    const before = src.slice(Math.max(0, m.index - 60), m.index);
    if (m[1]) {
      const hex = m[1].toLowerCase();
      if (hex === '4af2a1') { edits.push({ s: m.index, e: m.index + m[0].length, t: SEL.test(before) ? '0xe5a93b' : '0x52b788', k: 'mint' }); continue; }
      if (hexSkip.has(hex)) continue;
      const to = mapNum(hex, rel);
      if (to && to !== hex) edits.push({ s: m.index, e: m.index + m[0].length, t: `0x${to}`, k: 'num' });
    } else {
      const hex = m[2].toLowerCase();
      if (hex === '4af2a1') { edits.push({ s: m.index, e: m.index + m[0].length, t: SEL.test(before) ? "'#E5A93B'" : "'#7FD6A8'", k: 'mint' }); continue; }
      const to = mapCss(hex);
      if (to && to.toLowerCase() !== hex) edits.push({ s: m.index, e: m.index + m[0].length, t: `'#${to}'`, k: 'css' });
    }
  }
  if (SHOW && rel.includes(SHOW)) {
    for (const e of edits.filter((x) => x.k === 'num' || x.k === 'mint')) {
      const ls = src.lastIndexOf('\n', e.s) + 1, le = src.indexOf('\n', e.s);
      console.log(`  L${src.slice(0, e.s).split('\n').length} ${src.slice(e.s, e.e)} → ${e.t} | ${src.slice(ls, le).trim().slice(0, 120)}`);
    }
  }
  if (!edits.length) continue;
  const c = { num: 0, css: 0, mint: 0, shape: 0 };
  for (const e of edits) if (c[e.k] !== undefined) c[e.k]++;
  total.files++; for (const k of Object.keys(c)) total[k] += c[k];
  console.log(rel.padEnd(34), `색 ${c.num}`.padEnd(8), `글자색 ${c.css}`.padEnd(10), `민트 ${c.mint}`.padEnd(8), `모양 ${c.shape}`);
  if (APPLY) {
    let out = src;
    for (const e of edits.sort((a, b) => b.s - a.s)) out = out.slice(0, e.s) + e.t + out.slice(e.e);
    fs.writeFileSync(file, out);
  }
}
console.log(APPLY ? '적용함' : '세기만 함(--apply로 적용)', JSON.stringify(total));
