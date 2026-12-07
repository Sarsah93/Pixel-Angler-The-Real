#!/usr/bin/env node
/**
 * @file pack_boot_images.cjs
 * @description 371 앞 — 켤 때 싣는 작은 그림 수천 장을 큰 판(4096px) 몇 장으로 묶는다(배포 빌드 뒤에 dist에서 돈다).
 *
 * 배경: GitHub Pages가 IP마다 요청 수를 막는다(QA 「Rate limit exceeded」). 실측 — 켜서 메인 메뉴까지 PNG 3,523장 · 요청 3,534번.
 * 묶은 판과 목록(`packed/manifest.json`)을 쓰면 BootScene이 판만 받고 원래 텍스처 키로 잘라 등록한다(`src/boot/PackedImages.ts`).
 * 원본 파일은 dist에 그대로 둔다 — 판을 못 받으면 낱개로 받는 길(폴백)이 남는다.
 *
 * 쓰는 법: `node tools/pack_boot_images.cjs <dist 폴더>` (client-pc `build`가 vite build 뒤에 부른다)
 * 순수 Node(zlib) — CI 러너에 브라우저가 없어도 돈다. 8비트 · 비인터레이스 PNG만 묶고 나머지는 낱개로 남긴다.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

/** 켤 때 통째로 싣는 폴더(실측 — 거의 전부가 BootScene에서 실린다) · 일부만 싣는 폴더는 파일 이름 규칙 */
const RULES = [
  { dir: 'prerender/buildings' }, { dir: 'prerender/props' }, { dir: 'prerender/fixtures' }, { dir: 'prerender/furniture' },
  { dir: 'prerender/trees' }, { dir: 'prerender/flora' }, { dir: 'prerender/vehicles' },
  { dir: 'items' }, { dir: 'items/icon' }, { dir: 'items/clothing' }, { dir: 'items/clothing/icon' },
  { dir: 'tackle' }, { dir: 'tackle/icon' }, { dir: 'fish' }, { dir: 'fish/icon' },
  { dir: 'crops', match: /_(card|icon)\.png$/ },
  { dir: 'trimmings' }, { dir: 'trimmings/sp' }, { dir: 'sashimi' }, { dir: 'sashimi/sp', match: /_piece\.png$/ },
  { dir: 'faces' }, { dir: 'faces/layers' }, { dir: 'guide' }, { dir: 'guide/help' },
  { dir: 'food' }, { dir: 'food/icon' }, { dir: 'forage' }, { dir: 'forage/icon' }, { dir: 'forage-board' }, { dir: 'forage-dot' },
  { dir: 'nuisance' }, { dir: 'pixelazed' },
];
const SHEET = 4096;          // 판 한 변(px)
const MAX_SIDE = 2048;       // 이보다 큰 그림은 낱개로 둔다
const OUT_DIR = 'packed';

// ── PNG 읽기(8비트 · 비인터레이스 — 그 밖은 null) ──
function decode(file) {
  const b = fs.readFileSync(file);
  if (b.readUInt32BE(0) !== 0x89504e47) return null;
  let p = 8, w = 0, h = 0, bd = 0, ct = 0, il = 0, plte = null, trns = null, color = false;
  const idat = [];
  while (p + 8 <= b.length) {
    const len = b.readUInt32BE(p), type = b.toString('ascii', p + 4, p + 8), d = b.subarray(p + 8, p + 8 + len);
    if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); bd = d[8]; ct = d[9]; il = d[12]; }
    else if (type === 'IDAT') idat.push(d);
    else if (type === 'PLTE') plte = d;
    else if (type === 'tRNS') trns = d;
    else if (type === 'gAMA' || type === 'iCCP' || type === 'cHRM') color = true;   // 브라우저가 색을 바꿔 읽는 그림 — 묶으면 색이 달라진다
    if (type === 'IEND') break;
    p += 12 + len;
  }
  if (bd !== 8 || il || color) return null;
  const ch = ct === 6 ? 4 : ct === 2 ? 3 : ct === 4 ? 2 : 1, stride = w * ch;
  const raw = zlib.inflateSync(Buffer.concat(idat)), out = Buffer.alloc(w * h * 4);
  let prev = Buffer.alloc(stride), cur = Buffer.alloc(stride), rp = 0;
  for (let y = 0; y < h; y++) {
    const f = raw[rp++]; raw.copy(cur, 0, rp, rp + stride); rp += stride;
    for (let i = 0; i < stride; i++) {
      const a = i >= ch ? cur[i - ch] : 0, bb = prev[i], c = i >= ch ? prev[i - ch] : 0; let v = cur[i];
      if (f === 1) v += a; else if (f === 2) v += bb; else if (f === 3) v += (a + bb) >> 1;
      else if (f === 4) { const pp = a + bb - c, pa = Math.abs(pp - a), pb = Math.abs(pp - bb), pc = Math.abs(pp - c); v += (pa <= pb && pa <= pc) ? a : (pb <= pc ? bb : c); }
      cur[i] = v & 255;
    }
    for (let x = 0; x < w; x++) {
      const o = (y * w + x) * 4;
      if (ct === 6) { out[o] = cur[x * 4]; out[o + 1] = cur[x * 4 + 1]; out[o + 2] = cur[x * 4 + 2]; out[o + 3] = cur[x * 4 + 3]; }
      else if (ct === 2) { out[o] = cur[x * 3]; out[o + 1] = cur[x * 3 + 1]; out[o + 2] = cur[x * 3 + 2]; out[o + 3] = trns && cur[x * 3] === trns.readUInt16BE(0) && cur[x * 3 + 1] === trns.readUInt16BE(2) && cur[x * 3 + 2] === trns.readUInt16BE(4) ? 0 : 255; }
      else if (ct === 0) { out[o] = out[o + 1] = out[o + 2] = cur[x]; out[o + 3] = trns && cur[x] === trns.readUInt16BE(0) ? 0 : 255; }
      else if (ct === 4) { out[o] = out[o + 1] = out[o + 2] = cur[x * 2]; out[o + 3] = cur[x * 2 + 1]; }
      else { const i = cur[x]; if (!plte || i * 3 + 2 >= plte.length) return null; out[o] = plte[i * 3]; out[o + 1] = plte[i * 3 + 1]; out[o + 2] = plte[i * 3 + 2]; out[o + 3] = trns && i < trns.length ? trns[i] : 255; }
    }
    const t = prev; prev = cur; cur = t;
  }
  return { w, h, data: out };
}

// ── PNG 쓰기(RGBA · 줄마다 가장 작은 필터) ──
const CRC = (() => { const t = new Uint32Array(256); for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; } return t; })();
function crc32(buf) { let c = 0xffffffff; for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; }
function encode(w, h, data) {
  const stride = w * 4, raw = Buffer.alloc((stride + 1) * h), cand = [0, 1, 2, 3, 4].map(() => Buffer.alloc(stride));
  for (let y = 0; y < h; y++) {
    const row = data.subarray(y * stride, (y + 1) * stride), up = y ? data.subarray((y - 1) * stride, y * stride) : null;
    let best = 0, bestSum = Infinity;
    for (let f = 0; f < 5; f++) {
      const o = cand[f]; let sum = 0;
      for (let i = 0; i < stride; i++) {
        const a = i >= 4 ? row[i - 4] : 0, b = up ? up[i] : 0, c = up && i >= 4 ? up[i - 4] : 0;
        let pr = 0;
        if (f === 1) pr = a; else if (f === 2) pr = b; else if (f === 3) pr = (a + b) >> 1;
        else if (f === 4) { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); pr = (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c); }
        const v = (row[i] - pr) & 255; o[i] = v; sum += v < 128 ? v : 256 - v;
        if (sum >= bestSum) break;
      }
      if (sum < bestSum) { bestSum = sum; best = f; }
    }
    raw[y * (stride + 1)] = best;
    if (best === 0) row.copy(raw, y * (stride + 1) + 1);
    else {   // 가장 작은 필터로 다시 (중간에 끊었을 수 있다)
      const o = cand[best];
      for (let i = 0; i < stride; i++) {
        const a = i >= 4 ? row[i - 4] : 0, b = up ? up[i] : 0, c = up && i >= 4 ? up[i - 4] : 0;
        let pr = 0;
        if (best === 1) pr = a; else if (best === 2) pr = b; else if (best === 3) pr = (a + b) >> 1;
        else { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); pr = (pa <= pb && pa <= pc) ? a : (pb <= pc ? b : c); }
        o[i] = (row[i] - pr) & 255;
      }
      o.copy(raw, y * (stride + 1) + 1);
    }
  }
  const chunk = (type, d) => { const len = Buffer.alloc(4); len.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(type, 'ascii'), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc32(td)); return Buffer.concat([len, td, c]); };
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

// ── 선반 쌓기(키 큰 것부터 · 판이 차면 다음 판) ──
function pack(items) {
  items.sort((a, b) => b.h - a.h || b.w - a.w);
  const sheets = [];
  let cur = null;
  const open = () => { cur = { shelves: [], h: 0, items: [] }; sheets.push(cur); };
  for (const it of items) {
    let placed = false;
    for (const sh of sheets) {   // 앞 판의 빈 선반부터
      for (const s of sh.shelves) if (it.h <= s.h && s.x + it.w <= SHEET) { it.sheet = sheets.indexOf(sh); it.x = s.x; it.y = s.y; s.x += it.w; sh.items.push(it); placed = true; break; }
      if (placed) break;
      if (sh.h + it.h <= SHEET) { const s = { y: sh.h, h: it.h, x: it.w }; sh.shelves.push(s); sh.h += it.h; it.sheet = sheets.indexOf(sh); it.x = 0; it.y = s.y; sh.items.push(it); placed = true; break; }
    }
    if (!placed) { open(); const s = { y: 0, h: it.h, x: it.w }; cur.shelves.push(s); cur.h = it.h; it.sheet = sheets.length - 1; it.x = 0; it.y = 0; cur.items.push(it); }
  }
  return sheets;
}

function main() {
  const dist = path.resolve(process.argv[2] || 'dist');
  const t0 = Date.now();
  const items = [];
  let skipped = 0;
  for (const r of RULES) {
    const d = path.join(dist, r.dir);
    if (!fs.existsSync(d)) continue;
    for (const f of fs.readdirSync(d).sort()) {
      if (!f.endsWith('.png') || (r.match && !r.match.test(f))) continue;
      const file = path.join(d, f);
      if (!fs.statSync(file).isFile()) continue;
      const img = decode(file);
      if (!img || img.w > MAX_SIDE || img.h > MAX_SIDE || !img.w || !img.h) { skipped++; continue; }
      items.push({ url: `${r.dir}/${f}`, w: img.w, h: img.h, data: img.data });
    }
  }
  const sheets = pack(items);
  const outDir = path.join(dist, OUT_DIR);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });
  const manifest = { v: 1, sheets: [], map: {} };
  let bytes = 0;
  sheets.forEach((sh, si) => {
    const W = Math.max(...sh.items.map((i) => i.x + i.w)), H = sh.h;
    const buf = Buffer.alloc(W * H * 4);
    for (const it of sh.items) {
      for (let y = 0; y < it.h; y++) it.data.copy(buf, ((it.y + y) * W + it.x) * 4, y * it.w * 4, (y + 1) * it.w * 4);
      manifest.map[it.url] = [si, it.x, it.y, it.w, it.h];
    }
    const png = encode(W, H, buf);
    // 내용 해시를 이름에 — GitHub Pages는 10분 캐시라 같은 이름이면 새 목록 + 옛 판이 섞여 엉뚱한 자리를 자른다
    const name = `p${si}-${crypto.createHash('sha1').update(png).digest('hex').slice(0, 10)}.png`;
    fs.writeFileSync(path.join(outDir, name), png);
    bytes += png.length;
    manifest.sheets.push({ f: `${OUT_DIR}/${name}`, w: W, h: H, n: sh.items.length });
  });
  fs.writeFileSync(path.join(outDir, 'manifest.json'), JSON.stringify(manifest));
  console.log(`[pack_boot_images] ${items.length}장 → 판 ${sheets.length}장 · ${(bytes / 1048576).toFixed(1)}MB · 낱개로 둔 것 ${skipped} · ${((Date.now() - t0) / 1000).toFixed(1)}초`);
}

main();
