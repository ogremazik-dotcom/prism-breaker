import { GRID, LANG } from './config.js';
import { AudioFX } from './audio.js';
import { YandexSDK } from './sdk.js';

export function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function detectLowPerfDefault() {
  try {
    const mobile = /Android|iPhone|iPad|iPod/i.test(navigator.userAgent) || window.innerWidth <= 820;
    const lowCores = navigator.hardwareConcurrency && navigator.hardwareConcurrency <= 4;
    return !!(mobile || lowCores);
  } catch {
    return false;
  }
}

function defaultStats() {
  return {
    runs: 0,
    blocks: 0,
    bosses: 0,
    maxCombo: 0,
    totalCredits: 0,
    parries: 0,
    ults: 0,
    mythics: []
  };
}

function defaultMeta() {
  return {
    lang: 'ru',
    muted: false,
    theme: 'cyber', // 'cyber' | 'solar' | 'arctic'
    lowPerf: detectLowPerfDefault(),
    tutorialSeen: false,
    credits: 0,
    bestWave: 1,
    armory: { damage: 0, volley: 0, shields: 0, crit: 0, credits: 0 },
    stats: defaultStats()
  };
}

export const meta = defaultMeta();

export const THEMES = {
  cyber: {
    code: 'NEO',
    accent: '#00eeff',
    bgTop: '#070c1f',
    bgMid: '#040814',
    bgBot: '#090b1d',
    grid: 'rgba(55, 115, 200, 0.085)'
  },
  solar: {
    code: 'SOL',
    accent: '#ffb833',
    bgTop: '#160c06',
    bgMid: '#0c0704',
    bgBot: '#180a08',
    grid: 'rgba(255, 175, 65, 0.08)'
  },
  arctic: {
    code: 'ICE',
    accent: '#7cf0ff',
    bgTop: '#0c1b30',
    bgMid: '#081324',
    bgBot: '#0e1d33',
    grid: 'rgba(155, 225, 255, 0.095)'
  }
};

export function getThemePalette() {
  return THEMES[meta.theme] || THEMES.cyber;
}

export const game = {
  run: null,
  screenMode: 'title',
  systemPaused: false,
  hitstopTimer: 0,
  lastFrameTs: 0,
  shakeMag: 0,
  time: 0,
  warpBoost: 0,
  spaceDist: 0
};

export const metrics = {
  arenaW: 540,
  arenaH: 720,
  dpr: 1,
  gridPadX: 16,
  gridTopY: 50,
  cellGap: 6,
  cellW: 64,
  cellH: 42,
  dangerY: 540,
  paddleY: 630,
  turretY: 676
};

export const world = {
  blocks: [],
  portals: [],
  orbs: [],
  capsules: [],
  blasterBolts: [],
  enemyBolts: [],
  missiles: [],
  shrapnels: [],
  laserBeams: [],
  lightningArcs: [],
  shockwaves: [],
  vortices: [],
  debris: [],
  sparks: [],
  pickups: [],
  floatTexts: [],
  gridRipples: [],
  ambientDust: [],
  celestials: []
};

const CELESTIAL_KINDS = ['ringed', 'craterMoon', 'magma', 'quasar', 'iceGiant'];
let lastCelestialKind = '';

export function createCelestial(startY, avoidKind = '') {
  const candidates = CELESTIAL_KINDS.filter(k => k !== avoidKind && k !== lastCelestialKind);
  const kind = candidates[Math.floor(Math.random() * candidates.length)] || 'ringed';
  lastCelestialKind = kind;

  const sideLeft = Math.random() < 0.5;
  const x = sideLeft ? (0.14 + Math.random() * 0.24) : (0.64 + Math.random() * 0.24);
  const size = kind === 'quasar'
    ? (0.065 + Math.random() * 0.025)
    : kind === 'craterMoon'
      ? (0.068 + Math.random() * 0.028)
      : (0.088 + Math.random() * 0.036);

  const craters = [];
  for (let i = 0; i < 6; i++) {
    const a = Math.random() * Math.PI * 2;
    const d = 0.15 + Math.random() * 0.55;
    craters.push({ x: Math.cos(a) * d, y: Math.sin(a) * d, r: 0.1 + Math.random() * 0.14 });
  }

  return {
    kind,
    x,
    y: startY,
    vx: (sideLeft ? 1 : -1) * (0.0012 + Math.random() * 0.0018),
    vy: 0.014 + Math.random() * 0.007,
    size,
    tilt: (Math.random() < 0.5 ? -1 : 1) * (0.22 + Math.random() * 0.22),
    rot: Math.random() * Math.PI * 2,
    hueShift: Math.floor(Math.random() * 3),
    hasMoon: kind === 'ringed' || kind === 'iceGiant',
    moonPhase: Math.random() * Math.PI * 2,
    craters
  };
}

export function tr(key) {
  return LANG[meta.lang][key];
}

function mergeMetaData(src) {
  if (!src || typeof src !== 'object') return;
  if (src.lang === 'ru' || src.lang === 'en') meta.lang = src.lang;
  if (typeof src.muted === 'boolean') meta.muted = src.muted;
  if (src.theme && THEMES[src.theme]) meta.theme = src.theme;
  if (typeof src.lowPerf === 'boolean') meta.lowPerf = src.lowPerf;
  if (typeof src.tutorialSeen === 'boolean') meta.tutorialSeen = meta.tutorialSeen || src.tutorialSeen;
  meta.credits = Math.max(meta.credits, Number(src.credits) || 0);
  meta.bestWave = Math.max(meta.bestWave, Number(src.bestWave) || 1);

  if (src.armory) {
    for (const k of Object.keys(meta.armory)) {
      meta.armory[k] = Math.max(meta.armory[k], Number(src.armory[k]) || 0);
    }
  }
  if (src.stats) {
    for (const k of ['runs', 'blocks', 'bosses', 'maxCombo', 'totalCredits', 'parries', 'ults']) {
      meta.stats[k] = Math.max(meta.stats[k], Number(src.stats[k]) || 0);
    }
    if (Array.isArray(src.stats.mythics)) {
      meta.stats.mythics = Array.from(new Set([...meta.stats.mythics, ...src.stats.mythics]));
    }
  }
}

export async function loadMeta() {
  const local = YandexSDK.load();
  if (local) {
    mergeMetaData(local);
  } else {
    meta.lang = YandexSDK.detectLang();
  }

  const cloud = await YandexSDK.loadCloud();
  if (cloud) {
    mergeMetaData(cloud);
  }

  if (YandexSDK.isLiveEnv()) {
    meta.lang = YandexSDK.detectLang();
  }

  AudioFX.setMuted(meta.muted);
}

export function saveMeta() {
  YandexSDK.save(meta);
}

export function getArmoryCost(cfg) {
  const lvl = meta.armory[cfg.id] || 0;
  return Math.floor(cfg.baseCost * Math.pow(cfg.mult, lvl));
}

export function setSystemPause(val) {
  game.systemPaused = val;
  if (val) {
    AudioFX.pause();
  } else {
    game.lastFrameTs = performance.now();
    AudioFX.resume();
  }
}

export function resetWorld() {
  world.blocks.length = 0;
  world.portals.length = 0;
  world.orbs.length = 0;
  world.capsules.length = 0;
  world.blasterBolts.length = 0;
  world.enemyBolts.length = 0;
  world.missiles.length = 0;
  world.shrapnels.length = 0;
  world.laserBeams.length = 0;
  world.lightningArcs.length = 0;
  world.shockwaves.length = 0;
  world.vortices.length = 0;
  world.debris.length = 0;
  world.sparks.length = 0;
  world.pickups.length = 0;
  world.floatTexts.length = 0;
  world.gridRipples.length = 0;
  game.shakeMag = 0;
  game.hitstopTimer = 0;
}

export function createFreshRun() {
  const startShields = 2 + meta.armory.shields;
  return {
    wave: 1,
    phase: 'aim',
    shields: startShields,
    maxShields: startShields,
    reviveUsed: false,
    xp: 0,
    xpNeed: 95,
    level: 1,
    pendingDrafts: 0,
    runCredits: 0,
    blocksBroken: 0,
    combo: 0,
    maxCombo: 0,
    comboDecay: 0,
    speedMult: 1,
    overclockWaves: 0,
    perks: {},
    turretX: 0.5,
    nextTurretX: null,
    aimAngle: -Math.PI / 2,
    isPointerAiming: false,
    orbsToFire: 0,
    fireCooldown: 0,
    firedIndex: 0,
    paddleX: 0.5,
    paddleTargetX: 0.5,
    parryCooldown: 0,
    parryWindow: 0,
    parryFlash: 0,
    paddleStunTimer: 0,
    blasterTimer: 0,
    blasterFireAcc: 0,
    wideTimer: 0,
    slowTimer: 0,
    ultCharge: 0,
    ultTimer: 0,
    ultTickAcc: 0,
    ultAngle: -Math.PI / 2,
    rallyTimer: 0,
    capsulePity: 0,
    pressureInterval: 18,
    droneAngle: 0,
    droneFireTimer: 0.6,
    advanceTimer: 0,
    banner: null,
    ionSweep: null
  };
}

export function addUltCharge(amount) {
  const run = game.run;
  if (!run || run.ultTimer > 0) return;
  run.ultCharge = Math.min(100, run.ultCharge + amount);
}

export function initAmbientDust() {
  world.ambientDust.length = 0;
  const count = meta.lowPerf ? 38 : 78;
  for (let i = 0; i < count; i++) {
    const layer = i < count * 0.5 ? 0 : i < count * 0.82 ? 1 : 2;
    world.ambientDust.push({
      x: Math.random(),
      y: Math.random(),
      layer,
      r: layer === 0 ? (0.55 + Math.random() * 0.7) : layer === 1 ? (1.0 + Math.random() * 0.8) : (1.5 + Math.random() * 1.1),
      vy: layer === 0 ? (0.006 + Math.random() * 0.008) : layer === 1 ? (0.018 + Math.random() * 0.014) : (0.042 + Math.random() * 0.025),
      a: layer === 0 ? (0.18 + Math.random() * 0.28) : layer === 1 ? (0.34 + Math.random() * 0.34) : (0.52 + Math.random() * 0.38),
      phase: Math.random() * Math.PI * 2,
      twinkle: 1.4 + Math.random() * 3.4,
      tint: Math.random() < 0.18 ? '#ffd8a8' : Math.random() < 0.36 ? '#cca8ff' : '#a8eeff',
      sparkle: !meta.lowPerf && layer === 2 && Math.random() < 0.38
    });
  }

  world.celestials.length = 0;
  const first = createCelestial(0.32);
  const second = createCelestial(-0.48, first.kind);
  world.celestials.push(first, second);
}

export function cellRect(col, row, colSpan = 1, rowSpan = 1) {
  return {
    x: metrics.gridPadX + col * (metrics.cellW + metrics.cellGap),
    y: metrics.gridTopY + row * (metrics.cellH + metrics.cellGap),
    w: metrics.cellW * colSpan + metrics.cellGap * (colSpan - 1),
    h: metrics.cellH * rowSpan + metrics.cellGap * (rowSpan - 1)
  };
}

export function syncBlockRects() {
  for (const b of world.blocks) {
    const r = cellRect(b.col, b.row, b.colSpan, b.rowSpan);
    b.x = r.x;
    b.y = r.y + (b.animYOffset || 0);
    b.w = r.w;
    b.h = r.h;
  }
  for (const p of world.portals) {
    const r = cellRect(p.col, p.row, 1, 1);
    p.x = r.x + r.w / 2;
    p.y = r.y + r.h / 2 + (p.animYOffset || 0);
    p.r = Math.min(r.w, r.h) * 0.42;
  }
}

export function computeArenaMetrics(canvas, ctx, arenaFrame) {
  const rect = arenaFrame.getBoundingClientRect();
  const prevW = metrics.arenaW || rect.width;
  const prevH = metrics.arenaH || rect.height;

  metrics.arenaW = Math.max(260, Math.floor(rect.width));
  metrics.arenaH = Math.max(340, Math.floor(rect.height));
  const rawDpr = window.devicePixelRatio || 1;
  metrics.dpr = meta.lowPerf ? Math.min(rawDpr, 1.25) : Math.min(rawDpr, 2);

  canvas.width = Math.floor(metrics.arenaW * metrics.dpr);
  canvas.height = Math.floor(metrics.arenaH * metrics.dpr);
  ctx.setTransform(metrics.dpr, 0, 0, metrics.dpr, 0, 0);

  metrics.gridPadX = Math.max(10, Math.floor(metrics.arenaW * 0.032));
  metrics.gridTopY = Math.max(44, Math.floor(metrics.arenaH * 0.072));
  metrics.cellGap = Math.max(4, Math.min(8, Math.floor(metrics.arenaW * 0.013)));
  metrics.cellW = (metrics.arenaW - metrics.gridPadX * 2 - metrics.cellGap * (GRID.COLS - 1)) / GRID.COLS;

  const playHeight = metrics.arenaH - metrics.gridTopY - Math.max(106, metrics.arenaH * 0.175);
  metrics.cellH = Math.max(24, Math.min(52, (playHeight - metrics.cellGap * (GRID.ROWS - 1)) / GRID.ROWS));

  metrics.dangerY = metrics.gridTopY + (GRID.ROWS - 1) * (metrics.cellH + metrics.cellGap) + metrics.cellH * 0.55;
  metrics.paddleY = Math.min(metrics.arenaH - 52, metrics.dangerY + Math.max(26, metrics.arenaH * 0.055));
  metrics.turretY = metrics.arenaH - 22;

  syncBlockRects();

  if (game.run && prevW > 0 && prevH > 0) {
    const sx = metrics.arenaW / prevW;
    const sy = metrics.arenaH / prevH;
    for (const o of world.orbs) {
      o.x = clamp(o.x * sx, o.r + 2, metrics.arenaW - o.r - 2);
      o.y = clamp(o.y * sy, o.r + 2, metrics.arenaH - o.r - 2);
      o.trail.length = 0;
    }
  }
}

export function addGridRipple(x, y, color, radius = 150) {
  const maxRipples = meta.lowPerf ? 5 : 14;
  if (world.gridRipples.length >= maxRipples) world.gridRipples.shift();
  world.gridRipples.push({ x, y, r: 10, maxR: radius, color, life: 0.45, maxLife: 0.45 });
}

export function perkStacks(id) {
  return (game.run && game.run.perks[id]) || 0;
}

export function getVolleyCount() {
  return 6 + meta.armory.volley + perkStacks('volley') * 2;
}

export function getBaseOrbDamage() {
  const run = game.run;
  const armoryMult = 1 + meta.armory.damage * 0.15;
  const levelMult = run ? 1 + (run.level - 1) * 0.07 : 1;
  const ocMult = run && run.overclockWaves > 0 ? 2 : 1;
  return Math.max(2, Math.round(5 * armoryMult * levelMult * ocMult));
}

export function getCritChance() {
  return Math.min(0.75, 0.08 + meta.armory.crit * 0.04 + perkStacks('optics') * 0.15);
}

export function getCritMult() {
  return 2.0 + meta.armory.crit * 0.2 + perkStacks('optics') * 0.5;
}

export function getStyleRank(combo) {
  if (combo >= 85) return { code: 'OVERDRIVE', cls: 'OVERDRIVE', creditBonus: 1.2,  next: 120, prev: 85, color: '#ff2e88' };
  if (combo >= 55) return { code: 'SS',        cls: 'SS',        creditBonus: 0.85, next: 85,  prev: 55, color: '#ff5522' };
  if (combo >= 35) return { code: 'S',         cls: 'S',         creditBonus: 0.6,  next: 55,  prev: 35, color: '#ffcc33' };
  if (combo >= 20) return { code: 'A',         cls: 'A',         creditBonus: 0.4,  next: 35,  prev: 20, color: '#00f090' };
  if (combo >= 10) return { code: 'B',         cls: 'B',         creditBonus: 0.25, next: 20,  prev: 10, color: '#00eeff' };
  if (combo >= 4)  return { code: 'C',         cls: 'C',         creditBonus: 0.1,  next: 10,  prev: 4,  color: '#2d8cff' };
  return                  { code: 'D',         cls: 'D',         creditBonus: 0,    next: 4,   prev: 0,  color: '#7e94b8' };
}

export function getCreditMult() {
  const run = game.run;
  const rankBonus = getStyleRank(run ? run.combo : 0).creditBonus;
  const ocMult = run && run.overclockWaves > 0 ? 2 : 1;
  return (1 + meta.armory.credits * 0.2 + rankBonus) * ocMult;
}

export function getTierDmgMult(tier) {
  const stacks = perkStacks('overdrive');
  if (tier >= 3) return 3.2 + stacks * 0.95;
  if (tier === 2) return 2.2 + stacks * 0.65;
  if (tier === 1) return 1.55 + stacks * 0.45;
  return 1;
}

export function getMaxOverdriveBounces() {
  return 999;
}

export function getOverdriveDmgMult() {
  return getTierDmgMult(1);
}

export function getPaddleWidthPx() {
  const base = Math.max(72, Math.min(122, metrics.arenaW * 0.21));
  const wideMult = game.run && game.run.wideTimer > 0 ? 1.45 : 1;
  return Math.min(metrics.arenaW * 0.62, base * (1 + perkStacks('deflector') * 0.22) * wideMult);
}

export function getParryCooldownMax() {
  return Math.max(1.4, 4.4 * Math.pow(0.78, perkStacks('deflector')));
}

export function getBlockCoreColor(b) {
  if (b.type === 'boss') return '#ff3860';
  if (b.type === 'turret') return '#ff3b5c';
  if (b.type === 'shielder') return '#38b6ff';
  if (b.type === 'vault') return '#ffd23f';
  if (b.type === 'bomb') return '#ff8822';
  if (b.type === 'prism') return '#00f2ff';
  if (b.type === 'armored') return '#c56bff';
  if (b.frozen) return '#7bf3ff';

  const w = Math.max(1, game.run?.wave || 1);
  const waveRef = Math.max(22, Math.round(24 * Math.pow(1.27, w - 1) + (w - 1) * 14));
  const ratio = b.hp / waveRef;
  if (ratio >= 1.25) return '#b64dff';
  if (ratio >= 0.8) return '#3b9eff';
  if (ratio >= 0.42) return '#00e5ff';
  return '#00f59b';
}