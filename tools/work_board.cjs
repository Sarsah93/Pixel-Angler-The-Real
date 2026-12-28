#!/usr/bin/env node
/**
 * @file work_board.cjs
 * @description 작업 현황판(claude.ai 아티팩트)에 올릴 기록을 만든다 — 하위 에이전트 · 백그라운드 명령 · 직접 하는 일.
 *
 * 기록 파일 하나(`BOARD_JSON` · 기본 `/tmp/work_board.json`)를 고치고, 에이전트가 그 파일을 ArtifactData `set`(board/now)으로 올린다.
 * 주소와 언제 고치는지는 `docs/artifacts/README.md` 「작업 현황판」.
 *
 *   node tools/work_board.cjs start <id> --title "…" [--kind agent|cmd|main] [--min 20] [--total 7 --unit " 단계"] [--steps "가|나|다"] [--now "…"] [--after "…"] [--log 파일]
 *   node tools/work_board.cjs step <id> [--done 3] [--now "…"] [--min 남은분]      진행을 고친다(--done이면 지금까지 빠르기로 끝날 시각을 다시 셈한다)
 *   node tools/work_board.cjs end <id> [--result "…"] [--fail]                    끝난 작업으로 옮긴다
 *   node tools/work_board.cjs set [--round "…"] [--note "…"] [--ask "가|나"] [--next "가|나"]
 *   node tools/work_board.cjs sync                                                --log가 있는 작업의 마지막 「[3/15] 하는 일」 줄을 읽는다(다른 명령도 함께 읽는다)
 */
const fs = require('fs');
const FILE = process.env.BOARD_JSON || '/tmp/work_board.json';
const [cmd, ...rest] = process.argv.slice(2), opt = {}, pos = [];
for (let i = 0; i < rest.length; i++) {
  if (!rest[i].startsWith('--')) { pos.push(rest[i]); continue; }
  const k = rest[i].slice(2); opt[k] = k === 'fail' ? true : rest[++i];
}
const now = Date.now(), iso = (t) => new Date(t).toISOString(), list = (s) => s.split('|').map((x) => x.trim()).filter(Boolean);
const B = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, 'utf8')) : { round: '', note: '', ask: [], next: [], jobs: [], history: [] };
const job = () => { const j = B.jobs.find((x) => x.id === pos[0]); if (!j) throw new Error(`그런 작업이 없다: ${pos[0]} (있는 것: ${B.jobs.map((x) => x.id).join(', ') || '없음'})`); return j; };

/** 진행을 적고, 마지막 진행 때까지의 빠르기로 끝날 시각을 다시 셈한다 */
function progress(j, done) {
  if (done === j.done) return;
  j.done = done;
  if (j.total && done > 0) j.etaAt = iso(now + (now - Date.parse(j.startedAt)) / done * (j.total - done));
}
function readLog(j) {
  if (!j.log || !fs.existsSync(j.log)) return;
  const m = [...fs.readFileSync(j.log, 'utf8').matchAll(/\[(\d+)\/(\d+)\]\s*([^\n\r]*)/g)].at(-1);
  if (!m) return;
  j.total = +m[2]; progress(j, +m[1]); if (m[3].trim()) j.now = m[3].trim();
}

if (cmd === 'start') {
  if (!opt.title) throw new Error('--title이 있어야 한다');
  const steps = opt.steps ? list(opt.steps) : [], total = +(opt.total ?? steps.length) || 0;
  B.jobs = B.jobs.filter((x) => x.id !== pos[0]);
  B.jobs.push({ id: pos[0], kind: opt.kind ?? 'cmd', title: opt.title, state: 'run', startedAt: iso(now), etaAt: opt.min ? iso(now + opt.min * 6e4) : '', done: 0, total, unit: opt.unit ?? (steps.length ? ' 단계' : ''), steps, now: opt.now ?? '', after: opt.after ?? '', log: opt.log ?? '' });
} else if (cmd === 'step') {
  const j = job(); if (opt.done !== undefined) progress(j, +opt.done); if (opt.now !== undefined) j.now = opt.now; if (opt.min) j.etaAt = iso(now + opt.min * 6e4);
} else if (cmd === 'end') {
  const j = job(); B.jobs = B.jobs.filter((x) => x !== j);
  B.history = [{ title: j.title, startedAt: j.startedAt, endedAt: iso(now), ok: !opt.fail, result: opt.result ?? '' }, ...B.history].slice(0, 15);
} else if (cmd === 'set') {
  for (const k of ['round', 'note']) if (opt[k] !== undefined) B[k] = opt[k];
  for (const k of ['ask', 'next']) if (opt[k] !== undefined) B[k] = list(opt[k]);
} else if (cmd !== 'sync') { console.error('쓰는 법: start · step · end · set · sync (파일 머리말)'); process.exit(1); }
for (const j of B.jobs) readLog(j);
B.updatedAt = iso(now);
fs.writeFileSync(FILE, JSON.stringify(B, null, 1));
console.log(`${FILE} — 도는 작업 ${B.jobs.length} · 끝난 작업 ${B.history.length}`);
