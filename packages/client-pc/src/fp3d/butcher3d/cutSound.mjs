/**
 * @file cutSound.mjs
 * @description 415 손질 3D — 칼 소리. 녹음 없이 그 자리에서 빚는다(칼 빠르기 · 닿은 것에 따라 바뀌어야 해서).
 * 긋는 동안 이어지는 소리 셋(껍질 · 살 · 뼈 긁기)의 크기를 매 틀 바꾸고, 가시 · 갈빗대 · 등뼈는 닿는 순간마다 한 번씩 울린다.
 */
export function createCutSound() {
  let ac = null, out, noise, L = {}, on = true, moist = 0.5;
  const start = () => {
    if (ac) { if (ac.state === 'suspended') ac.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext; if (!AC) return; ac = new AC();
    const comp = ac.createDynamicsCompressor(); comp.threshold.value = -16; comp.ratio.value = 3; out = ac.createGain(); out.gain.value = on ? 0.9 : 0; out.connect(comp); comp.connect(ac.destination);
    // 작은 부엌의 울림
    const ir = ac.createBuffer(2, ac.sampleRate * 0.35, ac.sampleRate); for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length) ** 3.4; } const rv = ac.createConvolver(); rv.buffer = ir; const rg = ac.createGain(); rg.gain.value = 0.16; out.connect(rv); rv.connect(rg); rg.connect(comp);
    // 거친 잡음 — 낱알이 섞여 있어 결이 느껴진다
    noise = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate); { const d = noise.getChannelData(0); let g = 0; for (let i = 0; i < d.length; i++) { if (Math.random() < 0.004) g = 0.6 + Math.random() * 1.2; g *= 0.994; d[i] = (Math.random() * 2 - 1) * (0.32 + g); } }
    // 매끈한 잡음 — 살은 낱알 없이 축축하게 갈린다(낱알이 섞이면 스티로폼 긁는 소리가 된다)
    const soft = ac.createBuffer(1, ac.sampleRate * 3, ac.sampleRate); { const d = soft.getChannelData(0); let a = 0; for (let i = 0; i < d.length; i++) { a += (Math.random() * 2 - 1 - a) * 0.22; d[i] = a * 2.1; } }
    const layer = (type, f, q, lp, buf = noise) => { const s = ac.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = Math.random(); const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const h = ac.createBiquadFilter(); h.type = 'lowpass'; h.frequency.value = lp; const g = ac.createGain(); g.gain.value = 0; s.connect(b); b.connect(h); h.connect(g); g.connect(out); s.start(); return { s, b, g }; };
    L = { skin: layer('bandpass', 2600, 0.8, 7000), flesh: layer('bandpass', 520, 0.6, 1000, soft), wet: layer('bandpass', 950, 1.1, 1500, soft), bone: layer('bandpass', 3400, 2.2, 8000), water: layer('highpass', 900, 0.4, 9000) };
  };
  const set = (p, v, t = 0.03) => p.setTargetAtTime(v, ac.currentTime, t);
  const hit = (f, d, vol, type = 'bandpass', q = 6, at = 0) => { if (!ac) return; const t = ac.currentTime + at, s = ac.createBufferSource(); s.buffer = noise; const b = ac.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; const g = ac.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.0015); g.gain.exponentialRampToValueAtTime(0.0008, t + d); s.connect(b); b.connect(g); g.connect(out); s.start(t, Math.random() * 2, d + 0.05); };
  const tone = (f0, f1, d, vol, type = 'sine', at = 0) => { if (!ac) return; const t = ac.currentTime + at, o = ac.createOscillator(), g = ac.createGain(); o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d); g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0008, t + d); o.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.02); };
  return {
    start, get ready() { return !!ac; }, mute: (m) => { on = !m; if (ac) set(out.gain, on ? 0.9 : 0); },
    /** 긋는 동안 — v = 칼 빠르기(cm/초), 닿은 몫 0 ~ 1 */
    slice(v, skin, flesh, bone) {
      if (!ac) return; const k = Math.min(1, v / 26), j = 0.75 + Math.random() * 0.5;
      set(L.skin.g.gain, 0.30 * skin * k * j); set(L.skin.b.frequency, 1900 + 1500 * k, 0.05); set(L.flesh.g.gain, 0.50 * flesh * k, 0.05); set(L.flesh.b.frequency, 360 + 300 * k, 0.08);
      moist += (Math.random() - moist) * 0.12; set(L.wet.g.gain, 0.30 * flesh * k * moist, 0.06); if (flesh * k > 0.12 && Math.random() < 0.05) { const f = 220 + Math.random() * 160; tone(f, f * 1.6, 0.045, 0.035 * k); } /* 물기가 붙었다 떨어진다 */ set(L.bone.g.gain, 0.24 * bone * k * j); set(L.bone.b.frequency, 2700 + 1500 * k, 0.05);
    },
    /** 가시 하나를 넘는다 · 갈빗대 뿌리가 끊긴다 */
    spineTick(p = 1) { hit(3000 + Math.random() * 700, 0.034, 2.6 * p, 'bandpass', 6); hit(1500, 0.024, 1.6 * p, 'bandpass', 4); tone(1250 + Math.random() * 200, 900, 0.018, 0.10 * p, 'triangle'); },
    ribTick(p = 1) { hit(2300 + Math.random() * 400, 0.05, 2.4 * p, 'bandpass', 6); tone(460, 190, 0.06, 0.34 * p, 'triangle'); hit(700, 0.05, 1.1 * p, 'lowpass', 1, 0.004); },
    poke() { hit(1400, 0.06, 0.4, 'bandpass', 2); tone(150, 90, 0.07, 0.18); },
    /** 등뼈가 끊긴다 — 뚝, 이어서 날이 도마를 친다 */
    crack() { hit(2600, 0.03, 1.3, 'bandpass', 3); hit(900, 0.09, 1.2, 'bandpass', 2); tone(210, 70, 0.12, 0.6, 'triangle'); tone(120, 62, 0.22, 0.9, 'sine', 0.035); hit(420, 0.12, 0.9, 'lowpass', 1, 0.035); },
    creak(k) { hit(700 + 600 * k + Math.random() * 200, 0.03, 0.10 + 0.22 * k, 'bandpass', 12); },
    lift() { hit(900, 0.18, 1.1, 'bandpass', 1.5); hit(2200, 0.12, 0.7, 'bandpass', 3, 0.05); tone(240, 430, 0.12, 0.10, 'sine', 0.02); },
    squish() { hit(500, 0.13, 1.3, 'lowpass', 2); hit(1500, 0.09, 0.9, 'bandpass', 4, 0.04); hit(1100, 0.11, 0.8, 'bandpass', 5, 0.09); },
    slap() { hit(320, 0.1, 1.1, 'lowpass', 1); hit(1800, 0.05, 0.4, 'bandpass', 1.5); tone(130, 70, 0.1, 0.45); },
    /** 회 한 점이 떨어졌다 — 칼끝이 도마에 톡, 살이 찰싹 */
    portion() { hit(430, 0.06, 0.55, 'lowpass', 0.8); tone(165, 108, 0.08, 0.18); hit(700, 0.09, 0.32, 'lowpass', 0.8, 0.09); },
    clink() { tone(3300, 3250, 0.35, 0.05); tone(5120, 5080, 0.22, 0.03); hit(500, 0.06, 0.4, 'lowpass', 1); },
    pour(k) { if (!ac) return; set(L.water.g.gain, 0.16 * k * (0.8 + Math.random() * 0.4), 0.06); if (k > 0.1 && Math.random() < 0.3) tone(500 + Math.random() * 900, 900 + Math.random() * 900, 0.05, 0.025); },
    /** 튜브에서 짜여 나온다 */ squeeze(k) { if (ac && (k || this.sq)) { set(L.wet.g.gain, 0.13 * k * (0.6 + Math.random() * 0.8), 0.06); this.sq = k; } },
    done() { [523, 659, 784].forEach((f, i) => tone(f, f, 0.5, 0.05, 'sine', i * 0.09)); },
  };
}
