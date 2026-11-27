import { GRID } from './config.js';
import { AudioFX } from './audio.js';
import { YandexSDK } from './sdk.js';
import {
  clamp,
  meta,
  game,
  metrics,
  world,
  tr,
  saveMeta,
  syncBlockRects,
  addGridRipple,
  addUltCharge,
  perkStacks,
  getVolleyCount,
  getBaseOrbDamage,
  getCritChance,
  getCritMult,
  getCreditMult,
  getPaddleWidthPx,
  getParryCooldownMax,
  getBlockCoreColor
} from './state.js';

const hooks = {
  onHudUpdate: () => {},
  onBossHudUpdate: () => {},
  onActionsUpdate: () => {},
  onOpenDraft: () => {},
  onGameOver: () => {}
};

export function registerCombatHooks(nextHooks) {
  Object.assign(hooks, nextHooks);
}

export function notifyHudUpdate() {
  hooks.onHudUpdate();
}

export function notifyActionsUpdate() {
  hooks.onActionsUpdate();
}

/* =========================================================================
   1. WAVE, SPECIAL ENEMIES & SHIELD NETWORK
   ========================================================================= */
export function getWaveBaseHP(wave) {
  return Math.max(22, Math.round(24 * Math.pow(1.27, wave - 1) + (wave - 1) * 14));
}

export function makeBlock({
  col,
  row,
  colSpan = 1,
  rowSpan = 1,
  hp,
  type = 'standard',
  prismAxis = 'H',
  bossTier = 1
}) {
  const cracks = [];
  for (let i = 0; i < 4; i++) {
    const edge = i % 4;
    const sx = edge === 0 ? 0.2 + Math.random() * 0.6 : edge === 1 ? 1 : edge === 2 ? 0.2 + Math.random() * 0.6 : 0;
    const sy = edge === 0 ? 0 : edge === 1 ? 0.2 + Math.random() * 0.6 : edge === 2 ? 1 : 0.2 + Math.random() * 0.6;
    const mx = sx + (0.5 - sx) * (0.4 + Math.random() * 0.25) + (Math.random() - 0.5) * 0.14;
    const my = sy + (0.5 - sy) * (0.4 + Math.random() * 0.25) + (Math.random() - 0.5) * 0.14;
    const ex = mx + (0.5 - mx) * 0.5 + (Math.random() - 0.5) * 0.2;
    const ey = my + (0.5 - my) * 0.5 + (Math.random() - 0.5) * 0.2;
    cracks.push([[sx, sy], [mx, my], [ex, ey]]);
  }

  return {
    col,
    row,
    colSpan,
    rowSpan,
    hp,
    maxHp: hp,
    type,
    prismAxis,
    bossTier,
    phase2: false,
    shielded: false,
    attackTimer: type === 'turret' ? (3.8 + Math.random() * 2.2) : 4.5,
    attackCharge: 0,
    vaultTurns: type === 'vault' ? 3 : 0,
    shieldAngle: 0,
    burnDmg: 0,
    burnTimer: 0,
    burnTickAcc: 0,
    frozen: false,
    flash: 0,
    scaleX: 1,
    scaleY: 1,
    animYOffset: 0,
    cracks,
    x: 0,
    y: 0,
    w: 0,
    h: 0
  };
}

export function refreshShieldedStates() {
  for (const b of world.blocks) b.shielded = false;
  const shielders = world.blocks.filter(b => b.type === 'shielder' && b.hp > 0);
  if (shielders.length === 0) return;

  for (const s of shielders) {
    for (const b of world.blocks) {
      if (b === s || b.type === 'shielder' || b.type === 'vault' || b.hp <= 0) continue;
      const colAdj = s.col >= b.col - 1 && s.col <= b.col + b.colSpan;
      const rowAdj = s.row >= b.row - 1 && s.row <= b.row + b.rowSpan;
      const sameRow = s.row >= b.row && s.row < b.row + b.rowSpan;
      const sameCol = s.col >= b.col && s.col < b.col + b.colSpan;
      if ((colAdj && sameRow) || (rowAdj && sameCol)) {
        b.shielded = true;
      }
    }
  }
}

export function setupInitialBoard() {
  world.blocks.length = 0;
  world.portals.length = 0;
  world.enemyBolts.length = 0;

  const baseHP = getWaveBaseHP(1);
  const layout = [
    { r: 0, c: 0, t: 'standard', m: 1.0 },
    { r: 0, c: 1, t: 'armored',  m: 1.5 },
    { r: 0, c: 2, t: 'standard', m: 1.1 },
    { r: 0, c: 3, t: 'bomb',     m: 0.85 },
    { r: 0, c: 4, t: 'standard', m: 1.1 },
    { r: 0, c: 5, t: 'armored',  m: 1.5 },
    { r: 0, c: 6, t: 'standard', m: 1.0 },

    { r: 1, c: 1, t: 'standard', m: 0.95 },
    { r: 1, c: 2, t: 'prism',    m: 0.9, ax: 'H' },
    { r: 1, c: 3, t: 'shielder', m: 1.0 },
    { r: 1, c: 4, t: 'standard', m: 0.95 },
    { r: 1, c: 5, t: 'turret',   m: 1.05 },

    { r: 2, c: 0, t: 'standard', m: 0.8 },
    { r: 2, c: 2, t: 'standard', m: 0.85 },
    { r: 2, c: 4, t: 'standard', m: 0.85 },
    { r: 2, c: 6, t: 'standard', m: 0.8 }
  ];

  for (const item of layout) {
    world.blocks.push(makeBlock({
      col: item.c,
      row: item.r,
      hp: Math.max(10, Math.round(baseHP * item.m)),
      type: item.t,
      prismAxis: item.ax || 'H'
    }));
  }

  syncBlockRects();
  refreshShieldedStates();
  hooks.onBossHudUpdate();
}

export function spawnWaveRow(wave) {
  const baseHP = getWaveBaseHP(wave);
  const isBossWave = wave % 5 === 0;
  const activeBoss = world.blocks.find(b => b.type === 'boss');

  if (isBossWave && !activeBoss) {
    for (let i = world.blocks.length - 1; i >= 0; i--) {
      if (world.blocks[i].row < 2) world.blocks.splice(i, 1);
    }
    for (let i = world.portals.length - 1; i >= 0; i--) {
      if (world.portals[i].row < 2) world.portals.splice(i, 1);
    }

    const bossHP = Math.round(baseHP * (13 + wave * 0.55));
    world.blocks.push(makeBlock({
      col: 2, row: 0, colSpan: 3, rowSpan: 2,
      hp: bossHP, type: 'boss', bossTier: Math.floor(wave / 5)
    }));

    world.blocks.push(makeBlock({ col: 0, row: 0, hp: Math.round(baseHP * 1.35), type: 'turret' }));
    world.blocks.push(makeBlock({ col: 6, row: 0, hp: Math.round(baseHP * 1.35), type: 'turret' }));
    world.blocks.push(makeBlock({ col: 1, row: 1, hp: Math.round(baseHP * 0.9), type: 'bomb' }));
    world.blocks.push(makeBlock({ col: 5, row: 1, hp: Math.round(baseHP * 1.15), type: 'shielder' }));

    syncBlockRects();
    refreshShieldedStates();
    hooks.onBossHudUpdate();
    return;
  }

  const countTarget = Math.min(GRID.COLS, 5 + Math.floor(wave / 3));
  const pattern = (wave - 1) % 5;
  const chosenCols = [];

  if (pattern === 0) {
    for (let c = 0; c < GRID.COLS; c++) chosenCols.push(c);
  } else if (pattern === 1) {
    const skip = 1 + Math.floor(Math.random() * (GRID.COLS - 2));
    for (let c = 0; c < GRID.COLS; c++) if (c !== skip) chosenCols.push(c);
  } else {
    const all = [0, 1, 2, 3, 4, 5, 6].sort(() => Math.random() - 0.5);
    chosenCols.push(...all.slice(0, countTarget));
  }

  const existingTurrets = world.blocks.filter(b => b.type === 'turret').length;
  const existingShielders = world.blocks.filter(b => b.type === 'shielder').length;
  const existingVault = world.blocks.some(b => b.type === 'vault');

  let placedSpecial = false;
  let placedTurret = false;
  let placedShielder = false;
  let placedVault = false;
  let placedArmor = 0;
  const maxArmor = wave >= 6 ? 3 : wave >= 3 ? 2 : 1;

  for (const c of chosenCols) {
    if (world.blocks.some(b => b.row === 0 && c >= b.col && c < b.col + b.colSpan)) continue;

    const roll = Math.random();
    let type = 'standard';
    let hpMult = 0.9 + Math.random() * 0.4;
    let prismAxis = 'H';

    if (!placedVault && !existingVault && wave >= 2 && roll < 0.045) {
      type = 'vault';
      hpMult = 1.15;
      placedVault = true;
    } else if (!placedTurret && existingTurrets < 3 && wave >= 2 && roll < 0.14) {
      type = 'turret';
      hpMult = 1.15;
      placedTurret = true;
    } else if (!placedShielder && existingShielders < 2 && wave >= 3 && roll < 0.22) {
      type = 'shielder';
      hpMult = 1.25;
      placedShielder = true;
    } else if (!placedSpecial && roll < 0.31) {
      type = 'bomb';
      hpMult = 0.8;
      placedSpecial = true;
    } else if (!placedSpecial && roll < 0.39) {
      type = 'prism';
      hpMult = 0.9;
      const axRoll = Math.random();
      prismAxis = axRoll < 0.45 ? 'H' : axRoll < 0.85 ? 'V' : 'X';
      placedSpecial = true;
    } else if (placedArmor < maxArmor && roll > 0.74) {
      type = 'armored';
      hpMult = 1.85;
      placedArmor++;
    }

    world.blocks.push(makeBlock({
      col: c, row: 0,
      hp: Math.max(12, Math.round(baseHP * hpMult)),
      type, prismAxis
    }));
  }

  if (activeBoss && activeBoss.row >= 1) {
    const escortRow = Math.max(0, activeBoss.row);
    for (const ec of [0, 6]) {
      const busy = world.blocks.some(b => ec >= b.col && ec < b.col + b.colSpan && escortRow >= b.row && escortRow < b.row + b.rowSpan);
      if (!busy) {
        world.blocks.push(makeBlock({ col: ec, row: escortRow, hp: Math.round(baseHP * 1.25), type: 'armored' }));
      }
    }
  }

  if (wave >= 2 && world.portals.length < 1 && Math.random() < 0.32) {
    const pRow = 2 + Math.floor(Math.random() * 2);
    const freeCols = [];
    for (let c = 1; c < GRID.COLS - 1; c++) {
      const busy = world.blocks.some(b => c >= b.col && c < b.col + b.colSpan && pRow >= b.row && pRow < b.row + b.rowSpan)
                || world.portals.some(p => p.col === c && p.row === pRow);
      if (!busy) freeCols.push(c);
    }
    if (freeCols.length > 0) {
      const pc = freeCols[Math.floor(Math.random() * freeCols.length)];
      world.portals.push({ col: pc, row: pRow, x: 0, y: 0, r: 18, uses: 4, rot: 0, animYOffset: 0, flash: 0 });
    }
  }

  syncBlockRects();
  refreshShieldedStates();
  hooks.onBossHudUpdate();
}

/* =========================================================================
   2. PREDICTIVE REFLECTIVE RAYCAST
   ========================================================================= */
export function computeAimRay(ox, oy, angle) {
  const orbR = 6.2;
  const pts = [{ x: ox, y: oy }];

  let cx = ox;
  let cy = oy;
  let vx = Math.cos(angle);
  let vy = Math.sin(angle);

  for (let bounce = 0; bounce < 2; bounce++) {
    let bestT = Infinity;
    let hitNormalX = 0;
    let hitNormalY = 0;
    let hitBlock = false;

    if (vx < -1e-5) {
      const t = (orbR - cx) / vx;
      if (t > 1 && t < bestT) { bestT = t; hitNormalX = 1; hitNormalY = 0; hitBlock = false; }
    } else if (vx > 1e-5) {
      const t = (metrics.arenaW - orbR - cx) / vx;
      if (t > 1 && t < bestT) { bestT = t; hitNormalX = -1; hitNormalY = 0; hitBlock = false; }
    }
    if (vy < -1e-5) {
      const t = (orbR - cy) / vy;
      if (t > 1 && t < bestT) { bestT = t; hitNormalX = 0; hitNormalY = 1; hitBlock = false; }
    }

    for (const b of world.blocks) {
      const minX = b.x - orbR;
      const maxX = b.x + b.w + orbR;
      const minY = b.y - orbR;
      const maxY = b.y + b.h + orbR;

      const t1 = (minX - cx) / (vx || 1e-9);
      const t2 = (maxX - cx) / (vx || 1e-9);
      const t3 = (minY - cy) / (vy || 1e-9);
      const t4 = (maxY - cy) / (vy || 1e-9);

      const tminX = Math.min(t1, t2);
      const tmaxX = Math.max(t1, t2);
      const tminY = Math.min(t3, t4);
      const tmaxY = Math.max(t3, t4);

      const tEnter = Math.max(tminX, tminY);
      const tExit = Math.min(tmaxX, tmaxY);

      if (tExit >= tEnter && tEnter > 1 && tEnter < bestT) {
        bestT = tEnter;
        hitBlock = true;
        if (tminX > tminY) {
          hitNormalX = vx > 0 ? -1 : 1;
          hitNormalY = 0;
        } else {
          hitNormalX = 0;
          hitNormalY = vy > 0 ? -1 : 1;
        }
      }
    }

    if (!Number.isFinite(bestT)) break;
    const segLen = bounce === 1 ? Math.min(bestT, 155) : bestT;
    const hx = cx + vx * segLen;
    const hy = cy + vy * segLen;
    pts.push({ x: hx, y: hy, hitBlock });

    if (bounce === 0) {
      const dot = vx * hitNormalX + vy * hitNormalY;
      vx -= 2 * dot * hitNormalX;
      vy -= 2 * dot * hitNormalY;
      cx = hx + hitNormalX * 0.5;
      cy = hy + hitNormalY * 0.5;
    }
  }
  return pts;
}

/* =========================================================================
   3. VFX, CAPSULES, ULTIMATE & COUNTER-PARRY
   ========================================================================= */
export function spawnSparks(x, y, color, count, maxSpeed) {
  const maxPool = meta.lowPerf ? 95 : 260;
  const actualCount = meta.lowPerf ? Math.max(2, Math.ceil(count * 0.45)) : count;
  for (let i = 0; i < actualCount; i++) {
    if (world.sparks.length >= maxPool) break;
    const ang = Math.random() * Math.PI * 2;
    const spd = 40 + Math.random() * maxSpeed;
    world.sparks.push({
      x, y,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd,
      color,
      size: 1.5 + Math.random() * 2.6,
      life: 0.22 + Math.random() * 0.3,
      maxLife: 0.52
    });
  }
}

export function spawnLightning(x1, y1, x2, y2, color) {
  const segs = 6;
  const pts = [{ x: x1, y: y1 }];
  for (let i = 1; i < segs; i++) {
    const t = i / segs;
    pts.push({
      x: x1 + (x2 - x1) * t + (Math.random() - 0.5) * 22,
      y: y1 + (y2 - y1) * t + (Math.random() - 0.5) * 22
    });
  }
  pts.push({ x: x2, y: y2 });
  world.lightningArcs.push({ pts, color, life: 0.16, maxLife: 0.16 });
}

export function showArenaBanner(text, color = '#00eeff') {
  if (!game.run) return;
  game.run.banner = { text, color, life: 1.5, maxLife: 1.5 };
}

export function spawnCapsule(x, y) {
  if (world.capsules.length >= 6) return;
  const roll = Math.random();
  let kind = 'split';
  if (roll < 0.28) kind = 'split';
  else if (roll < 0.56) kind = 'blaster';
  else if (roll < 0.78) kind = 'wide';
  else kind = 'slow';

  world.capsules.push({
    x: clamp(x, 28, metrics.arenaW - 28),
    y,
    vy: 118 + Math.random() * 24,
    kind,
    r: 15,
    pulse: Math.random() * Math.PI * 2
  });
}

export function triggerPlasmaSplash(x, y, baseDmg, excludeBlock) {
  const radius = Math.max(metrics.cellW, metrics.cellH) * 1.25;
  const splashDmg = Math.max(2, Math.round(baseDmg * 0.42));

  world.shockwaves.push({
    x, y, r: 6, maxR: radius * 0.85,
    color: '#ff7b1c', width: 3, life: 0.22, maxLife: 0.22
  });
  spawnSparks(x, y, '#ff9a3c', 6, 155);

  const snap = world.blocks.slice();
  for (const other of snap) {
    if (other === excludeBlock || other.hp <= 0) continue;
    const ox = other.x + other.w / 2;
    const oy = other.y + other.h / 2;
    if (Math.hypot(ox - x, oy - y) <= radius) {
      damageBlock(other, splashDmg, ox, oy, { noCrit: true, tag: 'burn' });
    }
  }
}

export function reflectEnemyBolt(bolt, originX) {
  if (!bolt.hostile) return;
  bolt.hostile = false;
  bolt.vx = clamp((bolt.x - originX) * 2.2, -240, 240);
  bolt.vy = -700;
  bolt.r = 9;
  bolt.dmg = Math.max(24, Math.round(getBaseOrbDamage() * 4.2));
  bolt.trail = [];

  meta.stats.parries++;
  addUltCharge(4.5);
  AudioFX.deflect(true);
  game.hitstopTimer = Math.max(game.hitstopTimer, 0.032);
  game.shakeMag = Math.min(18, game.shakeMag + 7);
  addGridRipple(bolt.x, bolt.y, '#ffcc33', 220);
  spawnSparks(bolt.x, bolt.y, '#ffcc33', 20, 290);
  world.shockwaves.push({
    x: bolt.x, y: bolt.y, r: 8, maxR: 112, color: '#ffcc33', width: 4.5, life: 0.28, maxLife: 0.28
  });
  world.floatTexts.push({
    x: bolt.x, y: bolt.y - 22, vy: -60,
    text: tr('counterParry'), color: '#ffcc33', size: 16, life: 0.95, maxLife: 0.95
  });
}

export function activateUlt() {
  const run = game.run;
  if (!run || game.screenMode !== 'playing') return;
  if (run.ultCharge < 100 || run.ultTimer > 0) return;

  AudioFX.boot();
  AudioFX.ultStart();
  meta.stats.ults++;
  run.ultCharge = 0;
  run.ultTimer = 3.6;
  run.ultTickAcc = 0;
  run.ultAngle = run.aimAngle || -Math.PI / 2;
  game.shakeMag = Math.min(20, game.shakeMag + 12);

  const tx = run.turretX * metrics.arenaW;
  world.shockwaves.push({
    x: tx, y: metrics.turretY - 10, r: 10, maxR: 210,
    color: '#ff2e88', width: 7, life: 0.42, maxLife: 0.42
  });
  addGridRipple(tx, metrics.turretY - 10, '#ffcc33', 260);
  showArenaBanner(tr('ultBanner'), '#ff4da6');
  hooks.onActionsUpdate();
  hooks.onHudUpdate();
}

/* =========================================================================
   4. DAMAGE, MYTHIC SYNERGIES & SHATTERING
   ========================================================================= */
export function registerComboHit(amount = 1) {
  const run = game.run;
  if (!run) return;
  run.combo += amount;
  run.comboDecay = 3.2;
  if (run.combo > run.maxCombo) run.maxCombo = run.combo;
  if (run.combo > meta.stats.maxCombo) meta.stats.maxCombo = run.combo;
}

function triggerTeslaChain(sourceBlock, sx, sy, baseDmg) {
  const stacks = perkStacks('tesla');
  const hasCryoStorm = perkStacks('cryoStorm') > 0;
  const chains = 1 + stacks + (hasCryoStorm ? 1 : 0);
  const stormMult = hasCryoStorm ? 1.65 : 1;
  const arcDmg = Math.max(2, Math.round(baseDmg * (0.35 + stacks * 0.14) * stormMult));
  const maxDistSq = (metrics.cellW * (hasCryoStorm ? 3.45 : 2.95)) ** 2;

  const candidates = world.blocks
    .filter(other => other !== sourceBlock && other.hp > 0)
    .map(other => {
      const ox = other.x + other.w / 2;
      const oy = other.y + other.h / 2;
      return { b: other, ox, oy, d2: (ox - sx) ** 2 + (oy - sy) ** 2 };
    })
    .filter(item => item.d2 <= maxDistSq)
    .sort((a, c) => a.d2 - c.d2)
    .slice(0, chains);

  if (candidates.length > 0) AudioFX.zap();

  for (const c of candidates) {
    spawnLightning(sx, sy, c.ox, c.oy, hasCryoStorm ? '#9ef7ff' : '#00eeff');
    if (hasCryoStorm && c.b.type !== 'boss' && !c.b.frozen) {
      c.b.frozen = true;
      spawnSparks(c.ox, c.oy, '#9ef7ff', 7, 130);
    }
    damageBlock(c.b, arcDmg, c.ox, c.oy, { noCrit: true, tag: 'tesla' });
  }
}

function triggerLaserPrism(prismBlock) {
  const cx = prismBlock.x + prismBlock.w / 2;
  const cy = prismBlock.y + prismBlock.h / 2;
  const beamDmg = Math.max(4, Math.round(getBaseOrbDamage() * 1.25));
  AudioFX.laser(false);
  game.shakeMag = Math.min(14, game.shakeMag + 2.8);
  addGridRipple(cx, cy, '#00eeff', 175);

  const fireH = prismBlock.prismAxis === 'H' || prismBlock.prismAxis === 'X';
  const fireV = prismBlock.prismAxis === 'V' || prismBlock.prismAxis === 'X';

  if (fireH) {
    world.laserBeams.push({ x1: 0, y1: cy, x2: metrics.arenaW, y2: cy, color: '#00eeff', width: 14, life: 0.22, maxLife: 0.22 });
    const snap = world.blocks.slice();
    for (const other of snap) {
      if (other === prismBlock || other.hp <= 0) continue;
      if (cy >= other.y - 4 && cy <= other.y + other.h + 4) {
        damageBlock(other, beamDmg, other.x + other.w / 2, cy, { noCrit: true, tag: 'tesla' });
      }
    }
  }

  if (fireV) {
    world.laserBeams.push({ x1: cx, y1: 0, x2: cx, y2: metrics.dangerY + 20, color: '#00eeff', width: 14, life: 0.22, maxLife: 0.22 });
    const snap = world.blocks.slice();
    for (const other of snap) {
      if (other === prismBlock || other.hp <= 0) continue;
      if (cx >= other.x - 4 && cx <= other.x + other.w + 4) {
        damageBlock(other, beamDmg, cx, other.y + other.h / 2, { noCrit: true, tag: 'tesla' });
      }
    }
  }
}

export function damageBlock(b, rawDmg, hitX, hitY, opts = {}) {
  if (!b || b.hp <= 0 || !game.run) return;

  let dmg = rawDmg;
  let isCrit = false;
  if (!opts.noCrit && Math.random() < getCritChance()) {
    isCrit = true;
    dmg *= getCritMult();
  }

  const shieldedHit = b.shielded && opts.tag !== 'ion';
  if (shieldedHit) {
    dmg *= 0.5;
  }

  dmg = Math.max(1, Math.round(dmg));
  b.hp -= dmg;
  b.flash = 1.0;
  b.scaleX = b.type === 'boss' ? 1.04 : 1.15;
  b.scaleY = b.type === 'boss' ? 0.96 : 0.87;

  registerComboHit(1);
  if (opts.fromOrb) addUltCharge(0.12);

  const maxTexts = meta.lowPerf ? 20 : 46;
  if (world.floatTexts.length < maxTexts || isCrit || b.type === 'boss') {
    let color = shieldedHit ? '#70c4ff' : '#eaf6ff';
    let size = shieldedHit ? 11 : 12;
    let label = String(dmg);
    if (opts.tag === 'tesla') { color = '#00eeff'; size = 12; }
    else if (opts.tag === 'burn') { color = '#ff8c2b'; size = 11; }
    else if (opts.tag === 'ion') { color = '#76ffff'; size = 14; }
    else if (isCrit) { color = '#ffcc33'; size = 15; label = `${tr('crit')} ${dmg}`; }
    else if (opts.overdrive) { color = '#ff72b6'; size = 13; }

    world.floatTexts.push({
      x: hitX + (Math.random() - 0.5) * 14,
      y: hitY - 6,
      vy: isCrit ? -62 : -42,
      text: label,
      color,
      size,
      life: 0.65,
      maxLife: 0.65
    });
  }

  if (b.type === 'boss' && !b.phase2 && b.hp > 0 && b.hp <= b.maxHp * 0.5) {
    b.phase2 = true;
    b.attackTimer = 2.4;
    AudioFX.explode(true);
    AudioFX.laser(true);
    game.hitstopTimer = 0.045;
    game.shakeMag = 18;
    showArenaBanner(tr('bossPhase2'), '#ff2a4b');
    const bx = b.x + b.w / 2;
    const by = b.y + b.h / 2;
    world.shockwaves.push({
      x: bx, y: by, r: 16, maxR: 260, color: '#ff2a4b', width: 7, life: 0.45, maxLife: 0.45
    });
    addGridRipple(bx, by, '#ff2a4b', 300);
  }

  if (b.type === 'prism' && opts.fromOrb) {
    triggerLaserPrism(b);
  }

  if (isCrit) {
    game.hitstopTimer = Math.max(game.hitstopTimer, 0.016);
    game.shakeMag = Math.min(14, game.shakeMag + 2.4);
    const singStacks = perkStacks('singularity');
    if (singStacks > 0 && world.vortices.length < 4 && !opts.fromVortex) {
      world.vortices.push({
        x: hitX,
        y: hitY,
        r: 64 + singStacks * 14,
        life: 1.75,
        maxLife: 1.75,
        tickAcc: 0,
        dmg: Math.round(getBaseOrbDamage() * (0.7 + singStacks * 0.45)),
        rot: 0
      });
    }
  }

  if (opts.fromOrb && perkStacks('thermal') > 0) {
    b.burnDmg = Math.max(b.burnDmg, Math.round(getBaseOrbDamage() * (0.35 + perkStacks('thermal') * 0.25)));
    b.burnTimer = 3.2;
  }

  if (opts.fromOrb && b.type !== 'boss' && !b.frozen && perkStacks('cryo') > 0) {
    if (Math.random() < 0.14 + perkStacks('cryo') * 0.1) {
      b.frozen = true;
      spawnSparks(hitX, hitY, '#7bf3ff', 8, 125);
    }
  }

  if (opts.fromOrb && perkStacks('tesla') > 0) {
    triggerTeslaChain(b, hitX, hitY, dmg);
  }

  if (b.hp <= 0) {
    shatterBlock(b);
  } else if (b.type === 'boss') {
    hooks.onBossHudUpdate();
  }
}

export function shatterBlock(b) {
  const idx = world.blocks.indexOf(b);
  if (idx === -1 || !game.run) return;
  world.blocks.splice(idx, 1);

  if (b.type === 'shielder') {
    refreshShieldedStates();
  }

  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const color = getBlockCoreColor(b);

  game.run.blocksBroken++;
  meta.stats.blocks++;
  if (b.type === 'boss') meta.stats.bosses++;

  // Редкий, ценный заряд Ульты
  addUltCharge(b.type === 'boss' ? 8 : b.type === 'vault' ? 4 : 0.65);

  const maxDebris = meta.lowPerf ? 55 : 165;
  const baseShards = b.type === 'boss' ? 30 : b.type === 'vault' || b.type === 'bomb' ? 16 : 7;
  const shardCount = meta.lowPerf ? Math.max(3, Math.ceil(baseShards * 0.45)) : baseShards;
  for (let i = 0; i < shardCount; i++) {
    if (world.debris.length >= maxDebris) break;
    const ang = Math.random() * Math.PI * 2;
    const spd = 65 + Math.random() * (b.type === 'boss' ? 310 : 190);
    world.debris.push({
      x: cx + (Math.random() - 0.5) * b.w * 0.6,
      y: cy + (Math.random() - 0.5) * b.h * 0.6,
      vx: Math.cos(ang) * spd,
      vy: Math.sin(ang) * spd - 65,
      size: 4 + Math.random() * (b.type === 'boss' ? 9 : 6),
      rot: Math.random() * Math.PI * 2,
      vrot: (Math.random() - 0.5) * 14,
      color,
      life: 0.55 + Math.random() * 0.35,
      maxLife: 0.9
    });
  }

  spawnSparks(cx, cy, color, b.type === 'boss' ? 38 : b.type === 'vault' ? 28 : 13, b.type === 'boss' ? 350 : 225);
  world.shockwaves.push({
    x: cx,
    y: cy,
    r: 8,
    maxR: b.type === 'boss' ? 230 : b.type === 'vault' || b.type === 'bomb' ? 165 : Math.max(b.w, b.h) * 0.95,
    color: b.type === 'bomb' ? '#ff6a1c' : color,
    width: b.type === 'boss' ? 6 : b.type === 'vault' || b.type === 'bomb' ? 4.5 : 2.5,
    life: 0.34,
    maxLife: 0.34
  });
  addGridRipple(cx, cy, color, b.type === 'boss' ? 280 : 145);

  if (b.type === 'boss') {
    spawnCapsule(cx - 26, cy);
    spawnCapsule(cx + 26, cy);
  } else if (b.type === 'vault') {
    spawnCapsule(cx, cy);
    const jackpot = Math.round((75 + game.run.wave * 18) * getCreditMult());
    for (let i = 0; i < 10; i++) spawnPickup(cx, cy, 'credit', Math.ceil(jackpot / 10));
    AudioFX.levelUp();
    game.hitstopTimer = Math.max(game.hitstopTimer, 0.035);
    game.shakeMag = Math.min(18, game.shakeMag + 9);
    showArenaBanner(tr('vaultJackpot'), '#ffd23f');
    game.run.pendingDrafts++;
    if (game.screenMode === 'playing') hooks.onOpenDraft();
  } else {
    const capChance = (b.type === 'armored' || b.type === 'turret' || b.type === 'shielder' || b.type === 'bomb' || b.type === 'prism') ? 0.38 : 0.16;
    game.run.capsulePity = (game.run.capsulePity || 0) + 1;
    if (Math.random() < capChance || game.run.capsulePity >= 9) {
      game.run.capsulePity = 0;
      spawnCapsule(cx, cy);
    }
  }

  const xpVal = b.type === 'boss' ? 36 : (b.type === 'armored' || b.type === 'turret' || b.type === 'shielder') ? 6 : (b.type === 'bomb' || b.type === 'prism') ? 6 : 4;
  const creditVal = Math.max(3, Math.round((b.type === 'boss' ? 55 : b.type === 'armored' || b.type === 'turret' || b.type === 'shielder' ? 7 + game.run.wave : 3 + game.run.wave * 0.85) * getCreditMult()));
  const xpOrbsCount = b.type === 'boss' ? 6 : 1;
  const crOrbsCount = b.type === 'boss' ? 8 : 1;

  for (let i = 0; i < xpOrbsCount; i++) spawnPickup(cx, cy, 'xp', Math.ceil(xpVal / xpOrbsCount));
  for (let i = 0; i < crOrbsCount; i++) spawnPickup(cx, cy, 'credit', Math.ceil(creditVal / crOrbsCount));

  const shrapStacks = perkStacks('shrapnel');
  if (shrapStacks > 0) {
    const hasNapalm = perkStacks('napalmNova') > 0;
    const count = 2 + shrapStacks * 2 + (hasNapalm ? 2 : 0);
    const sdmg = Math.max(3, Math.round(getBaseOrbDamage() * (0.55 + shrapStacks * 0.2) * (hasNapalm ? 1.35 : 1)));
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.4;
      world.shrapnels.push({
        x: cx,
        y: cy,
        vx: Math.cos(ang) * 450,
        vy: Math.sin(ang) * 450,
        dmg: sdmg,
        napalm: hasNapalm,
        life: 0.6
      });
    }
  }

  if (b.type === 'bomb') {
    AudioFX.explode(true);
    game.hitstopTimer = Math.max(game.hitstopTimer, 0.028);
    game.shakeMag = Math.min(20, game.shakeMag + 9);
    const blastR = Math.hypot(metrics.cellW + metrics.cellGap, metrics.cellH + metrics.cellGap) * 1.42;
    const blastDmg = Math.max(14, Math.round(b.maxHp * 1.25 + getBaseOrbDamage() * 2.2));
    const snap = world.blocks.slice();
    for (const other of snap) {
      if (other.hp <= 0) continue;
      const ox = other.x + other.w / 2;
      const oy = other.y + other.h / 2;
      if (Math.hypot(ox - cx, oy - cy) <= blastR) {
        damageBlock(other, blastDmg, ox, oy, { noCrit: true, tag: 'burn' });
      }
    }
  } else if (b.type === 'boss') {
    AudioFX.explode(true);
    AudioFX.levelUp();
    game.hitstopTimer = 0.05;
    game.shakeMag = 20;
    showArenaBanner(tr('bossCleared'), '#ffcc33');
    hooks.onBossHudUpdate();
  } else {
    AudioFX.explode(false);
    game.shakeMag = Math.min(12, game.shakeMag + 2);
  }
}

export function spawnPickup(x, y, kind, value) {
  if (world.pickups.length > 75) {
    grantPickup(kind, value);
    return;
  }
  const ang = Math.random() * Math.PI * 2;
  const spd = 70 + Math.random() * 120;
  world.pickups.push({
    x, y,
    vx: Math.cos(ang) * spd,
    vy: Math.sin(ang) * spd - 40,
    kind,
    value,
    age: 0
  });
}

export function grantPickup(kind, value) {
  const run = game.run;
  if (!run) return;
  if (kind === 'credit') {
    run.runCredits += value;
    meta.credits += value;
    meta.stats.totalCredits += value;
  } else if (kind === 'xp') {
    run.xp += value;
    while (run.xp >= run.xpNeed) {
      run.xp -= run.xpNeed;
      run.level++;
      run.xpNeed = Math.round(95 * Math.pow(1.36, run.level - 1));
      run.pendingDrafts++;
    }
    if (run.pendingDrafts > 0 && game.screenMode === 'playing') {
      hooks.onOpenDraft();
    }
  }
}

/* =========================================================================
   5. KINETIC PARRY PULSE, MISSILES, VOLLEY & WAVE FLOW
   ========================================================================= */
export function triggerKineticParry() {
  const run = game.run;
  if (!run || game.screenMode !== 'playing') return;
  if (run.phase !== 'rally' && run.phase !== 'firing') return;
  if (run.parryCooldown > 0 || run.paddleStunTimer > 0) return;

  run.parryCooldown = getParryCooldownMax();
  run.parryWindow = 0.32;
  run.parryFlash = 1.0;

  const px = run.paddleX * metrics.arenaW;
  const pw = getPaddleWidthPx();
  const beamDmg = Math.max(4, Math.round(getBaseOrbDamage() * 0.95));

  AudioFX.laser(false);
  game.shakeMag = Math.min(14, game.shakeMag + 3.2);
  addGridRipple(px, metrics.paddleY, '#00eeff', 195);

  for (const bolt of world.enemyBolts) {
    if (!bolt.hostile) continue;
    if (
      bolt.y + bolt.r >= metrics.paddleY - 62 &&
      bolt.y - bolt.r <= metrics.paddleY + 18 &&
      Math.abs(bolt.x - px) <= pw / 2 + 36
    ) {
      reflectEnemyBolt(bolt, px);
    }
  }

  const xs = [px - pw * 0.36, px + pw * 0.36];
  for (const bx of xs) {
    world.laserBeams.push({
      x1: bx, y1: metrics.paddleY - 6, x2: bx, y2: 0,
      color: '#7ef9ff', width: 9, life: 0.18, maxLife: 0.18
    });
    const snap = world.blocks.slice();
    for (const b of snap) {
      if (b.hp <= 0) continue;
      if (bx >= b.x - 6 && bx <= b.x + b.w + 6) {
        damageBlock(b, beamDmg, bx, b.y + b.h, { tag: 'tesla' });
      }
    }
  }
}

export function spawnTwinMissiles(px, py) {
  const stacks = perkStacks('missiles');
  if (stacks <= 0 || world.blocks.length === 0) return;
  const hasBarrage = perkStacks('orbitalBarrage') > 0;
  const count = 1 + stacks + (hasBarrage ? 2 : 0);
  const dmg = Math.max(6, Math.round(getBaseOrbDamage() * (1.15 + stacks * 0.4) * (hasBarrage ? 1.25 : 1)));

  for (let i = 0; i < count; i++) {
    const spread = (i - (count - 1) / 2) * (hasBarrage ? 0.28 : 0.38);
    const ang = -Math.PI / 2 + spread;
    world.missiles.push({
      x: px + spread * 40,
      y: py - 8,
      vx: Math.cos(ang) * (hasBarrage ? 420 : 340),
      vy: Math.sin(ang) * (hasBarrage ? 420 : 340),
      dmg,
      piercing: hasBarrage,
      hitBlocks: new Set(),
      life: hasBarrage ? 3.0 : 2.6,
      trail: []
    });
  }
}

export function fireVolley() {
  const run = game.run;
  if (!run || run.phase !== 'aim' || game.screenMode !== 'playing') return;
  AudioFX.boot();
  run.phase = 'firing';
  run.orbsToFire = getVolleyCount();
  run.fireCooldown = 0;
  run.firedIndex = 0;
  run.rallyTimer = 0;
  run.nextTurretX = null;
  hooks.onActionsUpdate();
}

export function recallAllOrbs() {
  const run = game.run;
  if (!run || (run.phase !== 'firing' && run.phase !== 'rally')) return;
  AudioFX.uiClick();
  run.orbsToFire = 0;
  const tx = run.turretX * metrics.arenaW;
  for (const o of world.orbs) {
    o.recalling = true;
    o.targetX = tx;
    o.targetY = metrics.turretY;
  }
}

function tickVaultsAndAdvanceRows() {
  for (let i = world.blocks.length - 1; i >= 0; i--) {
    const b = world.blocks[i];
    if (b.type === 'vault') {
      b.vaultTurns--;
      if (b.vaultTurns <= 0) {
        spawnSparks(b.x + b.w / 2, b.y + b.h / 2, '#ffd23f', 12, 160);
        world.blocks.splice(i, 1);
        continue;
      }
    }
    if (b.frozen) {
      b.frozen = false;
    } else {
      b.row += 1;
      b.animYOffset = -(metrics.cellH + metrics.cellGap);
    }
  }

  for (let i = world.portals.length - 1; i >= 0; i--) {
    world.portals[i].row += 1;
    world.portals[i].animYOffset = -(metrics.cellH + metrics.cellGap);
    if (world.portals[i].row >= GRID.ROWS - 2 || world.portals[i].uses <= 0) {
      world.portals.splice(i, 1);
    }
  }
}

export function triggerPressureAdvance() {
  const run = game.run;
  if (!run || game.screenMode !== 'playing') return;

  run.wave++;
  if (run.wave > meta.bestWave) {
    meta.bestWave = run.wave;
    YandexSDK.submitScore(meta.bestWave);
  }
  saveMeta();

  tickVaultsAndAdvanceRows();
  spawnWaveRow(run.wave);
  game.warpBoost = Math.min(1, game.warpBoost + 0.85);
  AudioFX.slam();
  game.shakeMag = Math.min(12, game.shakeMag + 4);
  showArenaBanner(tr('pressureDrop'), '#ff7b1c');
  checkDangerBreach();
  hooks.onHudUpdate();
}

export function beginWaveAdvance() {
  const run = game.run;
  if (!run) return;

  const boardWasEmpty = world.blocks.length === 0;
  run.rallyTimer = 0;
  run.paddleStunTimer = 0;
  world.enemyBolts.length = 0;

  if (boardWasEmpty) {
    const clearBonus = Math.round((18 + run.wave * 6) * getCreditMult());
    run.runCredits += clearBonus;
    meta.credits += clearBonus;
    meta.stats.totalCredits += clearBonus;
    addUltCharge(4);
    AudioFX.levelUp();
    showArenaBanner(`${tr('sectorClear')} +${clearBonus} CR`, '#ffcc33');
  }

  if (run.nextTurretX !== null) {
    run.turretX = clamp(run.nextTurretX, 0.1, 0.9);
    run.nextTurretX = null;
  }
  if (run.overclockWaves > 0) run.overclockWaves--;

  run.wave++;
  if (run.wave > meta.bestWave) {
    meta.bestWave = run.wave;
    YandexSDK.submitScore(meta.bestWave);
  }
  saveMeta();

  tickVaultsAndAdvanceRows();
  spawnWaveRow(run.wave);

  if (boardWasEmpty && run.wave % 5 !== 0) {
    for (const b of world.blocks) {
      b.row += 1;
      b.animYOffset = -(metrics.cellH + metrics.cellGap);
    }
    spawnWaveRow(run.wave);
  }

  run.phase = 'advancing';
  run.advanceTimer = 0.24;
  AudioFX.slam();
  game.shakeMag = Math.min(10, game.shakeMag + 3);
  hooks.onHudUpdate();
  hooks.onActionsUpdate();
}

export function checkDangerBreach() {
  const run = game.run;
  if (!run) return;

  for (let i = world.blocks.length - 1; i >= 0; i--) {
    const b = world.blocks[i];
    if (b.type === 'vault' && (b.row + b.rowSpan) >= GRID.ROWS) {
      world.blocks.splice(i, 1);
    }
  }

  const breached = world.blocks.some(b => (b.row + b.rowSpan) >= GRID.ROWS);
  if (!breached) return;

  run.shields--;
  hooks.onHudUpdate();

  if (run.shields > 0) {
    triggerEmergencyEMP(2);
  } else {
    hooks.onGameOver();
  }
}

export function triggerEmergencyEMP(rowsToClear = 2) {
  AudioFX.explode(true);
  AudioFX.laser(true);
  game.hitstopTimer = 0.04;
  game.shakeMag = 20;
  world.enemyBolts.length = 0;
  showArenaBanner(tr('empBanner'), '#ff2a4b');

  world.shockwaves.push({
    x: metrics.arenaW / 2,
    y: metrics.dangerY,
    r: 16,
    maxR: metrics.arenaW * 1.15,
    color: '#ff2a4b',
    width: 9,
    life: 0.55,
    maxLife: 0.55
  });
  addGridRipple(metrics.arenaW / 2, metrics.dangerY, '#ff2a4b', 340);

  const cutoffRow = GRID.ROWS - rowsToClear;
  const snap = world.blocks.slice();
  for (const b of snap) {
    if (b.row + b.rowSpan > cutoffRow) {
      if (b.type === 'boss') {
        b.row = Math.max(0, b.row - 2);
        damageBlock(b, Math.round(b.maxHp * 0.22), b.x + b.w / 2, b.y + b.h / 2, { noCrit: true, tag: 'ion' });
      } else {
        shatterBlock(b);
      }
    }
  }
  syncBlockRects();
  refreshShieldedStates();
  hooks.onBossHudUpdate();
}

/* =========================================================================
   6. REWARDED AD TACTICAL ACTIONS
   ========================================================================= */
export function activateIonCannon() {
  const run = game.run;
  if (!run || game.screenMode !== 'playing') return;
  YandexSDK.showRewarded({
    rewardLabel: tr('adRewardIon'),
    onReward: () => {
      AudioFX.laser(true);
      AudioFX.explode(true);
      game.shakeMag = 18;
      world.enemyBolts.length = 0;
      run.ionSweep = { x: -40, width: Math.max(70, metrics.arenaW * 0.16), hitSet: new Set() };
      showArenaBanner(tr('adRewardIon'), '#00eeff');
    }
  });
}

export function activateOverclock() {
  const run = game.run;
  if (!run || game.screenMode !== 'playing') return;
  YandexSDK.showRewarded({
    rewardLabel: tr('adRewardOc'),
    onReward: () => {
      run.overclockWaves += 3;
      AudioFX.levelUp();
      world.shockwaves.push({
        x: run.turretX * metrics.arenaW,
        y: metrics.turretY,
        r: 12,
        maxR: 220,
        color: '#ffcc33',
        width: 6,
        life: 0.45,
        maxLife: 0.45
      });
      showArenaBanner(tr('adRewardOc'), '#ffcc33');
      hooks.onActionsUpdate();
    }
  });
}

export function activateRevive() {
  const run = game.run;
  if (!run || run.reviveUsed) return;
  YandexSDK.showRewarded({
    rewardLabel: tr('adRewardRevive'),
    onReward: () => {
      run.reviveUsed = true;
      run.shields = Math.min(run.maxShields, 2);
      document.getElementById('modal-gameover').classList.remove('open');
      game.screenMode = 'playing';
      triggerEmergencyEMP(3);
      run.phase = 'aim';
      hooks.onHudUpdate();
      hooks.onActionsUpdate();
    }
  });
}