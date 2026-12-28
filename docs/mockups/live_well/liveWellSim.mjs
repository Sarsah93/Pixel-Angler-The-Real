/**
 * @file liveWellSim.mjs
 * @description 410 시안의 살림 규칙 — 시안 페이지(`live_well_preview.html`)만 쓴다. 게임의 정본은 core `simulation/LiveWell.ts`다(여기를 고쳐도 게임은 안 바뀐다).
 *
 * 시간은 실제 분이다(게임 시계 = 실제 시각). 산소는 mg/L로 센다.
 *  - 숨: 조피볼락 351g · 20℃에서 250.7 mg O₂/kg/h(koreascience JAKO200710103499787). 10℃ 오르면 두 배 · 작은 몸일수록 무게당 많이 쉰다
 *  - 바칸: 물 20 L에 든 산소를 나눠 쓴다. 기포기 · 물갈이가 채운다. 물 온도는 기온과 햇볕을 따라간다
 *  - 망태기 · 통발: 바닷물이 드나들어 산소 · 수온은 바다 그대로. 대신 물결에 쓸려 비늘이 상한다
 *  - 기력(0 ~ 100): 숨 · 수온 · 비좁음 · 상처가 깎고, 편안하면 천천히 돌아온다. 0이면 죽는다
 */

const lerp = (a, b, k) => a + (b - a) * k, clamp = (v, a, b) => Math.max(a, Math.min(b, v));

/** 바닷물(염분 33)이 품을 수 있는 산소 mg/L — 찬물일수록 많다 */
export function oxygenSat(tempC) {
  const T = [[0, 11.7], [5, 10.3], [10, 9.1], [15, 8.2], [20, 7.5], [25, 6.85], [30, 6.3], [35, 5.8]];
  if (tempC <= 0) return T[0][1];
  for (let i = 1; i < T.length; i++) if (tempC <= T[i][0]) return lerp(T[i - 1][1], T[i][1], (tempC - T[i - 1][0]) / 5);
  return T.at(-1)[1];
}

/** 그릇 — 물(L) · 바닷물이 드나드는가 · 물결에 쓸리는 몫 */
export const VESSELS = {
  bakkan: { volL: 20, open: false, rub: 0 },
  net: { volL: 105, open: true, rub: 0.6 },   // 뜸 달린 것은 게임에서 65L
  trap: { volL: 75, open: true, rub: 1 },
};

/**
 * 생물 성질 — o2 숨 가쁜 선(mg/L) · hot/cold 견디는 수온 · breath 숨쉬는 양 배수(게 · 고둥은 적다) · bladder 부레(죽으면 뜬다) ·
 * nip 다른 고기를 쪼는 힘 · hunts 잡아먹는 것 · hardy 물 밖에서도 버팀
 */
export const TRAITS = {
  black_seabream: { o2: 2.6, cold: 6, hot: 29, breath: 1, bladder: true },
  black_rockfish: { o2: 2.4, cold: 4, hot: 26, breath: 1, bladder: true },
  fat_greenling: { o2: 2.8, cold: 4, hot: 24, breath: 0.9, bladder: false },
  filefish: { o2: 2.8, cold: 9, hot: 29, breath: 1, bladder: true, nip: 0.5 },
  grass_puffer: { o2: 2.4, cold: 8, hot: 30, breath: 0.9, bladder: true, nip: 1 },
  flatfish: { o2: 1.8, cold: 4, hot: 27, breath: 0.6, bladder: false },
  frog_flounder: { o2: 1.8, cold: 4, hot: 26, breath: 0.6, bladder: false },
  horse_mackerel: { o2: 4.2, cold: 11, hot: 28, breath: 1.8, bladder: true, frail: 1.8 },
  conger_eel: { o2: 1.6, cold: 5, hot: 28, breath: 0.6, bladder: true, hunts: ['small'] },
  portunus_trituberculatus: { o2: 1.4, cold: 6, hot: 30, breath: 0.4, bladder: false, nip: 0.35, shell: true },
  charybdis_japonica: { o2: 1.2, cold: 4, hot: 30, breath: 0.4, bladder: false, nip: 0.5, shell: true },
  octopus_vulgaris: { o2: 3.0, cold: 9, hot: 27, breath: 1.1, bladder: false, hunts: ['crab'], climbs: true },
  cuttlefish: { o2: 3.4, cold: 9, hot: 28, breath: 1.4, bladder: true, ink: true },
  turbo_cornutus: { o2: 1.0, cold: 5, hot: 29, breath: 0.15, bladder: false, shell: true },
};

export function createLiveWell(kind, env = {}, rng = Math.random) {
  const V = VESSELS[kind];
  const S = {
    kind, volL: V.volL, open: V.open,
    seaC: env.seaC ?? 18, airC: env.airC ?? 21, sun: env.sun ?? 0, waveM: env.waveM ?? 0.3,
    tempC: env.seaC ?? 18, o2: oxygenSat(env.seaC ?? 18) * 0.95, ink: 0, foul: 0, bubbler: false, lid: false,
    /** 망태기 — 물에 잠긴 몫(0 ~ 1). 들어 올리거나 물이 빠지면 줄어든다 */
    depth: 1,
    minutes: 0, fish: [],
  };
  let uid = 0;
  const events = [];
  /** 넣는다 — vigor는 잡을 때 얼마나 지쳤는지 */
  function add(id, o) {
    const T = TRAITS[id];
    const f = { uid: 'f' + uid++, id, kind: o.kind, cm: o.cm, g: o.g, vigor: o.vigor ?? 85, skin: 100, dead: false, deadMin: 0, eaten: false, why: null, T };
    S.fish.push(f); return f;
  }
  const alive = () => S.fish.filter((f) => !f.dead);
  const loadKg = () => S.fish.reduce((s, f) => s + (f.eaten ? 0 : f.g / 1000), 0);
  /** 그 몸이 한 시간에 쓰는 산소(mg) */
  function breathMgH(f) {
    const kg = f.g / 1000;
    return kg * 250.7 * f.T.breath * 2 ** ((S.tempC - 20) / 10) * (0.351 / kg) ** 0.2 * (1 + 0.5 * f.panic) * clamp(S.o2 / 1.5, 0.05, 1);   // 물에 남은 것이 적으면 그만큼만 쉰다
  }
  /** 물갈이 — 두레박으로 바닷물을 새로 채운다. 물 온도가 크게 다르면 놀란다 */
  function changeWater() {
    if (S.open) return;
    const jump = Math.abs(S.seaC - S.tempC);
    if (jump > 4) for (const f of alive()) f.vigor -= (jump - 4) * 3;
    S.tempC = S.seaC; S.o2 = oxygenSat(S.seaC) * 0.95; S.ink = 0; S.foul = 0;
  }
  function inkOut(f) { S.ink = 1; f.inked = true; events.push({ type: 'ink', uid: f.uid }); }

  function die(f, why) { f.dead = true; f.vigor = 0; f.why = why; f.deadMin = 0; events.push({ type: 'dead', uid: f.uid, why }); }

  function sub(m) {
    const h = m / 60, live = alive();
    S.minutes += m;
    const litres = S.volL * (S.open ? S.depth : 1), dens = loadKg() * 1000 / Math.max(1, litres);   // g/L
    S.dens = dens;
    // 물
    const sat = oxygenSat(S.tempC);
    let use = 0; for (const f of live) { f.panic = clamp(1 - S.o2 / (f.T.o2 * 1.5), 0, 1); use += breathMgH(f); }
    use += S.foul * 200;   // 죽은 것이 상하며 먹는 산소
    if (S.open) {
      S.tempC = S.seaC;
      const flow = (S.kind === 'trap' ? 14 : 30) * (0.5 + S.waveM);   // 시간당 몇 번 물이 바뀌나
      S.o2 += (sat * 0.95 - S.o2) * (1 - Math.exp(-flow * h)) - use / Math.max(1, litres) * h;
      S.ink *= Math.exp(-flow * h);
    } else {
      S.tempC += (S.airC - S.tempC) * (1 - Math.exp(-0.25 * h)) + S.sun * (S.lid ? 1.0 : 3.8) * h;   // 볕 = 물 20 L가 한 시간에 3.8℃
      const mix = 0.35 + (S.bubbler ? 6 : 0);   // 물낯 + 기포기
      S.o2 += (sat - S.o2) * (1 - Math.exp(-mix * h)) - use / litres * h;
    }
    S.o2 = clamp(S.o2, 0, sat);
    S.useMgH = use;
    // 몸
    for (const f of live) {
      const T = f.T, frail = T.frail ?? 1; let d = 0, why = null, worst = 0;
      const hit = (v, w) => { d -= v; if (v > worst) { worst = v; why = w; } };
      if (S.o2 < T.o2) hit(9 * (T.o2 - S.o2) / T.o2 * frail, 'air');
      if (S.tempC > T.hot) hit(0.35 * (S.tempC - T.hot) * frail, 'hot');
      if (S.tempC < T.cold) hit(0.25 * (T.cold - S.tempC), 'cold');
      const room = S.kind === 'bakkan' ? 70 : 45; if (dens > room && !T.shell) hit(0.12 * (dens / room - 1) * 3 * frail, 'crowd');
      if (S.ink > 0.2) hit(1.4 * S.ink * (T.ink ? 0.6 : 1), 'ink');
      // 물결 · 그물코에 쓸린 비늘
      if (V.rub && !T.shell) f.skin = Math.max(0, f.skin - V.rub * (S.rubK ?? 1) * (0.4 + S.waveM * S.waveM * 14) * h * (1 + dens / 40) * frail * (S.depth < 0.5 ? 3 : 1));
      if (f.skin < 55) hit((55 - f.skin) / 55 * 0.35, 'skin');
      if (!worst) d += 0.22 * (f.skin / 100);   // 편안하면 돌아온다(지친 고기가 한두 시간에)
      f.trend = d; f.cause = why;
      f.vigor = clamp(f.vigor + d * m, 0, 100);
      if (T.ink && !f.inked && f.vigor < 45) inkOut(f);
      if (f.vigor <= 0) die(f, why);
    }
    // 서로
    for (const a of live) {
      if (a.dead) continue;
      if (a.T.hunts) for (const b of S.fish) {
        if (b === a || b.eaten) continue;
        const prey = (a.T.hunts.includes('crab') && b.kind === 'crab' && b.cm < a.cm * 1.6) || (a.T.hunts.includes('small') && b.kind === 'fish' && b.cm < a.cm * 0.22);
        if (prey && rng() < m / 9) { b.eaten = true; if (!b.dead) die(b, 'eaten'); b.by = a.uid; a.fed = 6; events.push({ type: 'eaten', uid: b.uid, by: a.uid }); break; }
      }
      if (a.T.nip && a.vigor > 30) for (const b of live) {
        if (b === a || b.dead || b.T.shell || b.kind === 'octopus' || b.id === a.id) continue;
        if (rng() < m * a.T.nip * (dens / 90) * (b.vigor < 40 ? 2 : 1) / 10) { b.skin = Math.max(0, b.skin - 7); b.vigor = Math.max(1, b.vigor - 3); events.push({ type: 'nip', uid: b.uid, by: a.uid }); }
      }
    }
    for (const f of S.fish) if (f.dead && !f.eaten) { f.deadMin += m; if (f.deadMin > 30) S.foul = Math.min(3, S.foul + h * 0.6 * f.g / 500); }
    S.fish = S.fish.filter((f) => !f.eaten || f.keepT !== 0);
  }
  return {
    S, add, changeWater, loadKg,
    remove(id) { S.fish = S.fish.filter((f) => f.uid !== id); },
    /** 분을 흘린다 — 0.25분씩 끊는다 */
    step(min) { while (min > 1e-6) { const m = Math.min(0.25, min); sub(m); min -= m; } return events.splice(0); },
    /** 산소가 몇 분 뒤 숨 가쁜 선에 닿나(바칸 · 지금 이대로) */
    airMinutes() {
      if (S.open || !alive().length) return Infinity;
      const need = Math.max(...alive().map((f) => f.T.o2)), sat = oxygenSat(S.tempC), use = S.useMgH ?? 0, mix = 0.35 + (S.bubbler ? 6 : 0);
      let o = S.o2; for (let t = 0; t < 600; t++) { if (o < need) return t; o += ((sat - o) * mix - use / S.volL) / 60; } return Infinity;
    },
  };
}
