#!/usr/bin/env node
/**
 * @file guide_shots.cjs
 * @description 385 — 가이드 **자동 촬영**(Gapday 가이드 규칙 「자동 실행 스크린샷 모드」).
 *
 * dev 서버(5173)에 붙어 새 게임으로 속초에 들어간 뒤, 창을 하나씩 열어 그 창의 첫 가이드를
 * 단계마다 찍는다(대기 단계는 건너뛰어 다음 단계로). 끝에 단계별 메타(JSON)와 묶음 시트(PNG)를 남긴다.
 * 가이드를 고친 뒤 「모든 단계가 대상을 가리고 있지 않은가 · 손 · 테 · 상자가 제자리인가」를 한눈에 본다.
 *
 *   node tools/guide_shots.cjs [출력 폴더] [창 키 …]
 *   창 키: fullmap(M) · inventory(I) · equipment(E) · journal(J) · status(S)  — 생략하면 전부
 *
 * ⚠ 헤드리스 rAF는 느리다 — 단계마다 `completeTyping()` 뒤 잠깐 기다려 찍는다(verify-render 스킬).
 * ⚠ 세이브 슬롯 3을 새 게임으로 덮는다(하네스 전용 슬롯).
 */
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

function resolvePlaywright() {
  try { return require('playwright'); } catch { /* npx 캐시 */ }
  const base = path.join(process.env.LOCALAPPDATA || '', 'npm-cache', '_npx');
  for (const d of fs.existsSync(base) ? fs.readdirSync(base) : []) {
    const p = path.join(base, d, 'node_modules', 'playwright');
    if (fs.existsSync(p)) return require(p);
  }
  throw new Error('playwright not found');
}

const OUT = path.resolve(process.argv[2] || 'guide_shots');
const PANELS = {
  fullmap: { open: 'toggleFullMap', tour: 'fullmap' },
  inventory: { open: 'toggleInventory', tour: 'inventory' },
  equipment: { open: 'toggleEquipment', tour: 'equipment' },
  journal: { open: 'togglePanel', arg: 'journal', tour: 'journal' },
  status: { open: 'toggleStatus', tour: 'status' },
};
const want = process.argv.slice(3).length ? process.argv.slice(3) : Object.keys(PANELS);

(async () => {
  fs.mkdirSync(OUT, { recursive: true });
  const { chromium } = resolvePlaywright();
  const browser = await chromium.launch({ args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await (await browser.newContext({ viewport: { width: 1280, height: 720 } })).newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.addInitScript(() => localStorage.setItem('tra_fp_guide_seen', '1'));
  await page.goto(process.env.GAME_URL || 'http://localhost:5173/', { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => globalThis.__PIXEL_ANGLER_GAME?.scene.isActive('MainMenuScene'), null, { timeout: 180000 });
  await page.evaluate(() => {
    const g = globalThis.__PIXEL_ANGLER_GAME;
    globalThis.__GS.startNewGameInSlot(3);
    for (const s of g.scene.getScenes(true)) if (s.scene.key !== 'RegionFieldScene') g.scene.stop(s.scene.key);
    g.scene.start('RegionFieldScene', { region: 'gangwon_sokcho' });
  });
  await page.waitForFunction(() => { const s = globalThis.__PIXEL_ANGLER_GAME.scene.getScene('RegionFieldScene'); return s?.playerBody && s.chunks; }, null, { timeout: 240000 });
  await page.waitForTimeout(8000);

  const meta = [];
  for (const key of want) {
    const p = PANELS[key];
    if (!p) { console.warn('[guide_shots] 모르는 창', key); continue; }
    const opened = await page.evaluate(({ open, arg, tour }) => {
      const s = globalThis.__PIXEL_ANGLER_GAME.scene.getScene('RegionFieldScene');
      globalThis.__TOUR?.dismissAll?.();
      globalThis.__GS.setFlag(`tour.${tour}`, false);
      if (typeof s[open] !== 'function') return false;
      s[open](arg);
      return true;
    }, p);
    if (!opened) { console.warn('[guide_shots] 열 수 없음', key); continue; }
    await page.waitForTimeout(1500);
    for (let i = 0; i < 20; i++) {
      const info = await page.evaluate(() => {
        const a = globalThis.__TOUR?.active; if (!a) return null;
        a.completeTyping();
        const st = a.opts.steps[a.index], r = st?.target?.(), b = a.bubble.getBounds();
        // 창 전체처럼 화면 1/4을 넘는 대상은 말풍선이 그 안에 설 수밖에 없다 — 작은 대상만 가림으로 센다
        const big = r ? r.width * r.height > 0.25 * a.scene.scale.width * a.scene.scale.height : false;
        const cover = r && !big ? Math.max(0, Math.min(r.right, b.right) - Math.max(r.x, b.x)) * Math.max(0, Math.min(r.bottom, b.bottom) - Math.max(r.y, b.y)) / Math.max(1, r.width * r.height) : 0;
        return { id: a.opts.id, index: a.index, total: a.opts.steps.length, text: a.fullText, wait: !!st?.wait, gesture: a.gestureFor(st), cover: Math.round(cover * 100), big };
      });
      if (!info) break;
      await page.waitForTimeout(500);
      const file = `${key}_${info.id}_${String(info.index + 1).padStart(2, "0")}.png`;
      await page.screenshot({ path: path.join(OUT, file) });
      meta.push({ file, ...info });
      console.log(`[guide_shots] ${file}  ${info.text.replace(/\n/g, ' / ')}  손=${info.gesture}  가림=${info.cover}%`);
      await page.evaluate(() => { const a = globalThis.__TOUR?.active; if (a) a.go(a.index + 1); });
    }
    await page.evaluate(() => { const s = globalThis.__PIXEL_ANGLER_GAME.scene.getScene('RegionFieldScene'); s.closeAllPopups?.(); globalThis.__TOUR?.dismissAll?.(); });
    await page.keyboard.press('Escape');
    await page.waitForTimeout(600);
  }
  fs.writeFileSync(path.join(OUT, 'guide_shots.json'), JSON.stringify(meta, null, 1));
  const files = meta.map((m) => path.join(OUT, m.file));
  if (files.length) {
    try {
      execFileSync('montage', [...files, '-tile', '4x', '-geometry', '480x270+4+4', '-background', '#20242c', path.join(OUT, 'contact.png')]);
    } catch { console.warn('[guide_shots] montage(ImageMagick)가 없어 묶음 시트는 건너뜀'); }
  }
  const covered = meta.filter((m) => m.cover > 0);
  console.log(`[guide_shots] ${meta.length}장 · 대상을 가린 단계 ${covered.length} · pageerror ${errors.length}`);
  await browser.close();
  process.exit(errors.length || covered.length ? 1 : 0);
})().catch((e) => { console.error(e); process.exit(1); });
