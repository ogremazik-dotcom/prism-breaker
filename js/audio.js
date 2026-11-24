let ctx = null;
let master = null;
let muted = false;
let sysPaused = false;
let lastHitMs = 0;
let lastZapMs = 0;
let lastUltMs = 0;

const SCALE = [261.63, 293.66, 329.63, 392.0, 440.0, 523.25, 587.33, 659.25, 783.99, 880.0, 1046.5, 1174.66];

function boot() {
  try {
    if (!ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      ctx = new AC();
      master = ctx.createGain();
      master.gain.value = muted ? 0 : 0.34;
      master.connect(ctx.destination);
    }
    if (ctx.state === 'suspended' && !sysPaused) {
      ctx.resume().catch(() => {});
    }
    return ctx;
  } catch {
    return null;
  }
}

export const AudioFX = {
  boot,

  setMuted(v) {
    muted = !!v;
    if (master && ctx) {
      master.gain.setTargetAtTime(muted ? 0 : 0.34, ctx.currentTime, 0.02);
    }
  },

  pause() {
    sysPaused = true;
    if (ctx && ctx.state === 'running') ctx.suspend().catch(() => {});
  },

  resume() {
    sysPaused = false;
    if (ctx && ctx.state === 'suspended') ctx.resume().catch(() => {});
  },

  hit(combo = 0, isCrit = false, isOverdrive = false) {
    if (muted || sysPaused) return;
    const nowMs = performance.now();
    if (nowMs - lastHitMs < 30) return;
    lastHitMs = nowMs;
    const ac = boot();
    if (!ac) return;

    const t = ac.currentTime;
    const idx = Math.min(SCALE.length - 1, Math.floor(combo / 3));
    const freq = SCALE[idx] * (isCrit ? 1.5 : isOverdrive ? 1.25 : 1);

    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = isCrit ? 'triangle' : isOverdrive ? 'sawtooth' : 'sine';
    osc.frequency.setValueAtTime(freq, t);
    osc.frequency.exponentialRampToValueAtTime(freq * 0.72, t + 0.08);
    g.gain.setValueAtTime(isCrit ? 0.22 : 0.12, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.085);

    if (isOverdrive) {
      const flt = ac.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(2200, t);
      osc.connect(flt);
      flt.connect(g);
    } else {
      osc.connect(g);
    }
    g.connect(master);
    osc.start(t);
    osc.stop(t + 0.09);
  },

  shoot() {
    if (muted || sysPaused) return;
    const ac = boot();
    if (!ac) return;
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(520, t);
    osc.frequency.exponentialRampToValueAtTime(190, t + 0.055);
    g.gain.setValueAtTime(0.08, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 0.065);
  },

  deflect(isHyper = false) {
    if (muted || sysPaused) return;
    const ac = boot();
    if (!ac) return;
    const t = ac.currentTime;
    const freqs = isHyper ? [523.25, 783.99, 1318.5] : [392.0, 587.33];
    freqs.forEach((f, i) => {
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = isHyper ? 'sawtooth' : 'triangle';
      osc.frequency.setValueAtTime(f, t + i * 0.02);
      osc.frequency.exponentialRampToValueAtTime(f * 1.35, t + 0.16);
      g.gain.setValueAtTime(isHyper ? 0.16 : 0.12, t + i * 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.19);
      const flt = ac.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(3000, t);
      osc.connect(flt);
      flt.connect(g);
      g.connect(master);
      osc.start(t + i * 0.02);
      osc.stop(t + 0.21);
    });
  },

  explode(big = false) {
    if (muted || sysPaused) return;
    const ac = boot();
    if (!ac) return;
    const t = ac.currentTime;
    const dur = big ? 0.45 : 0.22;

    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(big ? 130 : 155, t);
    osc.frequency.exponentialRampToValueAtTime(28, t + dur);
    g.gain.setValueAtTime(big ? 0.5 : 0.3, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);

    const bufLen = Math.floor(ac.sampleRate * dur);
    const buf = ac.createBuffer(1, bufLen, ac.sampleRate);
    const data = buf.getChannelData(0);
    for (let i = 0; i < bufLen; i++) {
      data[i] = (Math.random() * 2 - 1) * Math.exp(-i / (bufLen * 0.35));
    }
    const src = ac.createBufferSource();
    src.buffer = buf;
    const flt = ac.createBiquadFilter();
    flt.type = 'lowpass';
    flt.frequency.setValueAtTime(big ? 1100 : 1600, t);
    flt.frequency.exponentialRampToValueAtTime(160, t + dur);
    const ng = ac.createGain();
    ng.gain.setValueAtTime(big ? 0.32 : 0.16, t);
    ng.gain.exponentialRampToValueAtTime(0.001, t + dur);
    src.connect(flt);
    flt.connect(ng);
    ng.connect(master);
    src.start(t);
  },

  zap() {
    if (muted || sysPaused) return;
    const nowMs = performance.now();
    if (nowMs - lastZapMs < 55) return;
    lastZapMs = nowMs;
    const ac = boot();
    if (!ac) return;
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(1400 + Math.random() * 600, t);
    osc.frequency.exponentialRampToValueAtTime(240, t + 0.075);
    g.gain.setValueAtTime(0.11, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 0.085);
  },

  laser(heavy = false) {
    if (muted || sysPaused) return;
    const ac = boot();
    if (!ac) return;
    const t = ac.currentTime;
    const dur = heavy ? 0.75 : 0.16;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(heavy ? 320 : 880, t);
    osc.frequency.exponentialRampToValueAtTime(heavy ? 90 : 320, t + dur);
    const flt = ac.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(heavy ? 950 : 1800, t);
    g.gain.setValueAtTime(heavy ? 0.34 : 0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    osc.connect(flt);
    flt.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + dur + 0.02);
  },

  slam() {
    if (muted || sysPaused) return;
    const ac = boot();
    if (!ac) return;
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'triangle';
    osc.frequency.setValueAtTime(95, t);
    osc.frequency.exponentialRampToValueAtTime(34, t + 0.13);
    g.gain.setValueAtTime(0.24, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.14);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 0.15);
  },

  levelUp() {
    if (muted || sysPaused) return;
    const ac = boot();
    if (!ac) return;
    const t = ac.currentTime;
    [440, 554.37, 659.25, 880].forEach((f, idx) => {
      const osc = ac.createOscillator();
      const g = ac.createGain();
      const st = t + idx * 0.06;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, st);
      g.gain.setValueAtTime(0.001, st);
      g.gain.linearRampToValueAtTime(0.16, st + 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.38);
      osc.connect(g);
      g.connect(master);
      osc.start(st);
      osc.stop(st + 0.4);
    });
  },

  uiClick() {
    if (muted || sysPaused) return;
    const ac = boot();
    if (!ac) return;
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(760, t);
    osc.frequency.exponentialRampToValueAtTime(520, t + 0.04);
    g.gain.setValueAtTime(0.1, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.045);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 0.05);
  },

  powerup() {
    if (muted || sysPaused) return;
    const ac = boot();
    if (!ac) return;
    const t = ac.currentTime;
    [523.25, 659.25, 783.99, 1046.5].forEach((f, i) => {
      const osc = ac.createOscillator();
      const g = ac.createGain();
      const st = t + i * 0.045;
      osc.type = 'triangle';
      osc.frequency.setValueAtTime(f, st);
      osc.frequency.exponentialRampToValueAtTime(f * 1.12, st + 0.14);
      g.gain.setValueAtTime(0.001, st);
      g.gain.linearRampToValueAtTime(0.16, st + 0.015);
      g.gain.exponentialRampToValueAtTime(0.001, st + 0.16);
      osc.connect(g);
      g.connect(master);
      osc.start(st);
      osc.stop(st + 0.18);
    });
  },

  enemyFire() {
    if (muted || sysPaused) return;
    const ac = boot();
    if (!ac) return;
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(420, t);
    osc.frequency.exponentialRampToValueAtTime(110, t + 0.14);
    g.gain.setValueAtTime(0.14, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 0.16);
  },

  stun() {
    if (muted || sysPaused) return;
    const ac = boot();
    if (!ac) return;
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'square';
    osc.frequency.setValueAtTime(180, t);
    osc.frequency.linearRampToValueAtTime(75, t + 0.28);
    g.gain.setValueAtTime(0.2, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    osc.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 0.31);
  },

  ultStart() {
    if (muted || sysPaused) return;
    const ac = boot();
    if (!ac) return;
    const t = ac.currentTime;
    [220, 329.63, 440, 659.25].forEach((f, i) => {
      const osc = ac.createOscillator();
      const g = ac.createGain();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(f, t);
      osc.frequency.exponentialRampToValueAtTime(f * 1.5, t + 0.55);
      const flt = ac.createBiquadFilter();
      flt.type = 'lowpass';
      flt.frequency.setValueAtTime(2600, t);
      g.gain.setValueAtTime(0.001, t);
      g.gain.linearRampToValueAtTime(0.11, t + 0.05 + i * 0.02);
      g.gain.exponentialRampToValueAtTime(0.001, t + 0.62);
      osc.connect(flt);
      flt.connect(g);
      g.connect(master);
      osc.start(t);
      osc.stop(t + 0.65);
    });
  },

  ultTick() {
    if (muted || sysPaused) return;
    const nowMs = performance.now();
    if (nowMs - lastUltMs < 75) return;
    lastUltMs = nowMs;
    const ac = boot();
    if (!ac) return;
    const t = ac.currentTime;
    const osc = ac.createOscillator();
    const g = ac.createGain();
    osc.type = 'sawtooth';
    osc.frequency.setValueAtTime(190 + Math.random() * 140, t);
    osc.frequency.exponentialRampToValueAtTime(520 + Math.random() * 200, t + 0.07);
    const flt = ac.createBiquadFilter();
    flt.type = 'bandpass';
    flt.frequency.setValueAtTime(1400, t);
    g.gain.setValueAtTime(0.13, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.075);
    osc.connect(flt);
    flt.connect(g);
    g.connect(master);
    osc.start(t);
    osc.stop(t + 0.08);
  }
};