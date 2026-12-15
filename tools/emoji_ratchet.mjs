#!/usr/bin/env node
/**
 * @file emoji_ratchet.mjs
 * @description 385 — 화면에 나가는 글의 이모지 · 장식 기호를 세고 **늘지 않게** 막는다(래칫 · 목표 0).
 *
 * 사용자 지시(385 — 「표현 규칙: 이모지 금지 (지키는 방법은 자동 검사로) … 목표는 0이다」):
 *  - 훑는 범위: U+1F000–1F2FF · U+1F300–1FAFF · U+2600–27BF · U+2B50 · U+2B06 · U+23E9–23FA
 *  - 허용 글리프(조작 기호 — AGENTS §4): `ALLOWED`에 적은 것만. 범위 밖 기호(◀ ▶ ◱ ◐ ▼)는 처음부터 세지 않는다.
 *  - 주석 줄(//, /* … *\/, *로 시작하는 줄)과 시험 파일(*.test.ts)은 세지 않는다 — 화면에 나가지 않는다.
 *  - 파일별 개수를 기준값(`tools/emoji_baseline.json`)과 견준다. 늘면 실패, 줄면 「기준을 낮추라」고 알린다.
 *
 * 쓰는 법:
 *   node tools/emoji_ratchet.mjs            # 검사(CI) — 늘어난 파일이 있으면 exit 1
 *   node tools/emoji_ratchet.mjs --list     # 남은 것 전부(파일:줄 · 글자)
 *   node tools/emoji_ratchet.mjs --lower    # 줄어든 만큼 기준값을 낮춘다(늘리지는 않는다)
 */
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const DIRS = ['packages/client-pc/src', 'packages/core/src', 'packages/server/src'];
const BASELINE = path.join(ROOT, 'tools/emoji_baseline.json');
const RE = /[\u{1F000}-\u{1F2FF}\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B50}\u{2B06}\u{23E9}-\u{23FA}]/gu;
/** 허용 글리프 — 닫기 단추 */
const ALLOWED = new Set(['✕']);

function walk(dir, out) {
  if (!fs.existsSync(dir)) return;
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isDirectory()) { if (f !== 'node_modules' && f !== 'dist') walk(p, out); }
    else if (/\.(ts|tsx|mjs|js)$/.test(f) && !/\.test\./.test(f)) out.push(p);
  }
}

/** 주석을 뺀 줄 — 줄 끝 주석은 따옴표 밖의 // 부터 자른다 */
function codeLines(src) {
  const res = [];
  let inBlock = false;
  src.split('\n').forEach((line, i) => {
    const t = line.trim();
    if (inBlock) { if (t.includes('*/')) inBlock = false; return; }
    if (t.startsWith('/*')) { if (!t.includes('*/')) inBlock = true; return; }
    if (t.startsWith('//') || t.startsWith('*')) return;
    let q = '', cut = line.length;
    for (let k = 0; k < line.length; k++) {
      const ch = line[k];
      if (q) { if (ch === '\\') k++; else if (ch === q) q = ''; continue; }
      if (ch === '"' || ch === "'" || ch === '`') q = ch;
      else if (ch === '/' && line[k + 1] === '/') { cut = k; break; }
    }
    res.push([i + 1, line.slice(0, cut)]);
  });
  return res;
}

function scan() {
  const files = [];
  for (const d of DIRS) walk(path.join(ROOT, d), files);
  const counts = {}, hits = [];
  for (const f of files) {
    const rel = path.relative(ROOT, f).split(path.sep).join('/');
    for (const [ln, code] of codeLines(fs.readFileSync(f, 'utf8'))) {
      for (const m of code.matchAll(RE)) {
        if (ALLOWED.has(m[0])) continue;
        counts[rel] = (counts[rel] ?? 0) + 1;
        hits.push(`${rel}:${ln}  ${m[0]}  U+${m[0].codePointAt(0).toString(16).toUpperCase()}`);
      }
    }
  }
  return { counts, hits };
}

const args = new Set(process.argv.slice(2));
const { counts, hits } = scan();
const total = Object.values(counts).reduce((a, b) => a + b, 0);
if (args.has('--list')) { console.log(hits.join('\n')); console.log(`\n합계 ${total} (파일 ${Object.keys(counts).length})`); process.exit(0); }

const base = fs.existsSync(BASELINE) ? JSON.parse(fs.readFileSync(BASELINE, 'utf8')) : {};
if (args.has('--lower') || args.has('--init')) {
  const next = {};
  for (const [f, n] of Object.entries(counts)) next[f] = args.has('--init') ? n : Math.min(n, base[f] ?? n);
  const sorted = Object.fromEntries(Object.entries(next).sort(([a], [b]) => a.localeCompare(b)));
  fs.writeFileSync(BASELINE, JSON.stringify(sorted, null, 2) + '\n');
  console.log(`기준값 ${Object.values(sorted).reduce((a, b) => a + b, 0)} (파일 ${Object.keys(sorted).length})로 적었습니다.`);
  process.exit(0);
}

const grew = [], shrank = [];
for (const [f, n] of Object.entries(counts)) { const b = base[f] ?? 0; if (n > b) grew.push(`${f}  ${b} → ${n}`); else if (n < b) shrank.push(`${f}  ${b} → ${n}`); }
for (const [f, b] of Object.entries(base)) if (!(f in counts) && b > 0) shrank.push(`${f}  ${b} → 0`);
const baseTotal = Object.values(base).reduce((a, b) => a + b, 0);
console.log(`이모지 · 장식 기호: 지금 ${total} / 기준 ${baseTotal}`);
if (shrank.length) console.log(`줄었습니다 — node tools/emoji_ratchet.mjs --lower 로 기준을 낮추세요:\n  ${shrank.join('\n  ')}`);
if (grew.length) {
  console.error(`늘었습니다 — 이모지 대신 픽셀 아이콘(ui/PixelIcon) · 그림을 쓰세요:\n  ${grew.join('\n  ')}`);
  console.error(hits.filter((h) => grew.some((g) => h.startsWith(g.split('  ')[0] + ':'))).map((h) => '  ' + h).join('\n'));
  process.exit(1);
}
