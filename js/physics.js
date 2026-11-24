import { AudioFX } from './audio.js';
import {
  clamp,
  game,
  metrics,
  world,
  tr,
  syncBlockRects,
  addGridRipple,
  addUltCharge,
  createCelestial,
  perkStacks,
  getBaseOrbDamage,
  getTierDmgMult,
  getPaddleWidthPx
} from './state.js';
import {
  damageBlock,
  spawnSparks,
  grantPickup,
  spawnTwinMissiles,
  triggerPlasmaSplash,
  reflectEnemyBolt,
  triggerPressureAdvance,
  beginWaveAdvance,
  checkDangerBreach,
  recallAllOrbs,
  notifyActionsUpdate
} from './combat.js';

function getOrbTargetSpeed(o) {
  const tierMult = o.tier >= 3 ? 1.36 : o.tier === 2 ? 1.24 : o.tier === 1 ? 1.14 : 1.0;
  const hyperMult = o.hyperTimer > 0 ? 1.08 : 1.0;
  return o.baseSpeed * tierMult * hyperMult;
}

function normalizeOrbSpeed(o, targetSpeed) {
  const mag = Math.hypot(o.vx, o.vy) || 1;
  o.vx = (o.vx / mag) * targetSpeed;
  o.vy = (o.vy / mag) * targetSpeed;

  const minVy = targetSpeed * 0.14;
  if (Math.abs(o.vy) < minVy) {
    o.vy = (o.vy >= 0 ? 1 : -1) * minVy;
    const rem = Math.sqrt(Math.max(1, targetSpeed * targetSpeed - o.vy * o.vy));
    o.vx = (o.vx >= 0 ? 1 : -1) * rem;
  }
}

function rayIntersectsExpandedRect(ox, oy, dx, dy, minX, minY, maxX, maxY) {
  const t1 = (minX - ox) / (dx || 1e-9);
  const t2 = (maxX - ox) / (dx || 1e-9);
  const t3 = (minY - oy) / (dy || 1e-9);
  const t4 = (maxY - oy) / (dy || 1e-9);

  const tEnter = Math.max(Math.min(t1, t2), Math.min(t3, t4));
  const tExit = Math.min(Math.max(t1, t2), Math.max(t3, t4));
  return tExit >= tEnter && tExit > 0 ? Math.max(0, tEnter) : -1;
}

function stepUltBeam(rawDt) {
  const run = game.run;
  if (!run || run.ultTimer <= 0) return;

  run.ultTimer = Math.max(0, run.ultTimer - rawDt);
  run.ultTickAcc -= rawDt;

  const ox = run.turretX * metrics.arenaW;
  const oy = metrics.turretY - 12;
  const dx = Math.cos(run.ultAngle);
  const dy = Math.sin(run.ultAngle);
  const beamRadius = 20;

  // Луч Призмы мгновенно сжигает вражеские снаряды на своем пути
  for (let i = world.enemyBolts.length - 1; i >= 0; i--) {
    const bolt = world.enemyBolts[i];
    if (!bolt.hostile) continue;
    const px = bolt.x - ox;
    const py = bolt.y - oy;
    const proj = px * dx + py * dy;
    if (proj > 0) {
      const perp = Math.abs(px * dy - py * dx);
      if (perp <= beamRadius + bolt.r + 6) {
        spawnSparks(bolt.x, bolt.y, '#ffcc33', 8, 170);
        world.enemyBolts.splice(i, 1);
      }
    }
  }

  if (run.ultTickAcc <= 0) {
    run.ultTickAcc = 0.075;
    AudioFX.ultTick();
    game.shakeMag = Math.max(game.shakeMag, 4.2);

    const tickDmg = Math.max(5, Math.round(getBaseOrbDamage() * 1.45));
    const snap = world.blocks.slice();
    for (const b of snap) {
      if (b.hp <= 0) continue;
      const tHit = rayIntersectsExpandedRect(
        ox, oy, dx, dy,
        b.x - beamRadius, b.y - beamRadius,
        b.x + b.w + beamRadius, b.y + b.h + beamRadius
      );
      if (tHit >= 0) {
        const hx = clamp(ox + dx * tHit, b.x, b.x + b.w);
        const hy = clamp(oy + dy * tHit, b.y, b.y + b.h);
        spawnSparks(hx, hy, Math.random() < 0.5 ? '#ff4da6' : '#ffe066', 4, 210);
        if (Math.random() < 0.3) addGridRipple(hx, hy, '#ff4da6', 110);
        damageBlock(b, tickDmg, hx, hy, { tag: 'ion' });
      }
    }
  }

  if (run.ultTimer <= 0) {
    notifyActionsUpdate();
  }
}

function stepOrbs(dt) {
  const run = game.run;
  const substeps = 3;
  const subDt = dt / substeps;
  const px = run.paddleX * metrics.arenaW;
  const pw = getPaddleWidthPx();
  const halfPw = pw / 2;

  for (let i = world.orbs.length - 1; i >= 0; i--) {
    const o = world.orbs[i];

    if (o.recalling) {
      const tx = run.turretX * metrics.arenaW;
      const ty = metrics.turretY;
      const dx = tx - o.x;
      const dy = ty - o.y;
      const dist = Math.hypot(dx, dy);
      if (dist < 26) {
        world.orbs.splice(i, 1);
        continue;
      }
      const pull = Math.max(980, dist * 9.5);
      o.x += (dx / dist) * pull * dt;
      o.y += (dy / dist) * pull * dt;
      o.trail.push({ x: o.x, y: o.y });
      if (o.trail.length > 10) o.trail.shift();
      continue;
    }

    if (o.hyperTimer > 0) o.hyperTimer = Math.max(0, o.hyperTimer - dt);
    if (o.portalCooldown > 0) o.portalCooldown = Math.max(0, o.portalCooldown - dt);
    if (o.paddleCooldown > 0) o.paddleCooldown = Math.max(0, o.paddleCooldown - dt);
    if (o.splashCooldown > 0) o.splashCooldown = Math.max(0, o.splashCooldown - dt);
    o.noHitTime += dt;

    if (o.pierceMap && o.pierceMap.size > 0) {
      for (const [blk, cd] of o.pierceMap.entries()) {
        if (cd - dt <= 0) o.pierceMap.delete(blk);
        else o.pierceMap.set(blk, cd - dt);
      }
    }

    if (o.noHitTime > 6.0) {
      o.vy += 130 * dt;
      normalizeOrbSpeed(o, getOrbTargetSpeed(o));
    }

    let removed = false;

    for (let s = 0; s < substeps; s++) {
      o.x += o.vx * subDt;
      o.y += o.vy * subDt;

      if (o.x - o.r < 0) {
        o.x = o.r;
        o.vx = Math.abs(o.vx);
        spawnSparks(o.x, o.y, '#00eeff', 3, 95);
      } else if (o.x + o.r > metrics.arenaW) {
        o.x = metrics.arenaW - o.r;
        o.vx = -Math.abs(o.vx);
        spawnSparks(o.x, o.y, '#00eeff', 3, 95);
      }

      if (o.y - o.r < 0) {
        o.y = o.r;
        o.vy = Math.abs(o.vy);
        spawnSparks(o.x, o.y, '#00eeff', 4, 110);
      }

      if (o.portalCooldown <= 0) {
        for (const p of world.portals) {
          if (p.uses <= 0) continue;
          if (Math.hypot(o.x - p.x, o.y - p.y) < p.r + o.r) {
            p.uses--;
            p.flash = 1.0;
            o.portalCooldown = 0.45;
            AudioFX.zap();
            addGridRipple(p.x, p.y, '#b64dff', 130);
            spawnSparks(p.x, p.y, '#d685ff', 10, 175);

            if (world.orbs.length < 44) {
              const baseAng = Math.atan2(o.vy, o.vx);
              const cloneAng = baseAng + (Math.random() < 0.5 ? 0.34 : -0.34);
              const spd = Math.hypot(o.vx, o.vy);
              world.orbs.push({
                x: p.x,
                y: p.y,
                vx: Math.cos(cloneAng) * spd,
                vy: Math.sin(cloneAng) * spd,
                baseSpeed: o.baseSpeed,
                r: 5.5,
                dmg: o.dmg,
                tier: o.tier || 0,
                overdrive: o.overdrive,
                hyperTimer: o.hyperTimer > 0 ? 0.8 : 0,
                ghost: true,
                recalling: false,
                noHitTime: 0,
                portalCooldown: 0.55,
                paddleCooldown: 0,
                splashCooldown: 0,
                pierceMap: new Map(),
                trail: []
              });
            }
            break;
          }
        }
      }

      for (let j = world.blocks.length - 1; j >= 0; j--) {
        const b = world.blocks[j];
        if (b.hp <= 0) continue;

        const closestX = clamp(o.x, b.x, b.x + b.w);
        const closestY = clamp(o.y, b.y, b.y + b.h);
        const dx = o.x - closestX;
        const dy = o.y - closestY;
        const distSq = dx * dx + dy * dy;

        if (distSq < o.r * o.r) {
          const isPiercing = o.hyperTimer > 0 || (o.tier || 0) >= 3;
          if (isPiercing && o.pierceMap && o.pierceMap.has(b)) continue;

          o.noHitTime = 0;

          const dmgMult = getTierDmgMult(o.tier || 0)
            * (o.hyperTimer > 0 ? 1.35 : 1)
            * (o.ghost ? 0.72 : 1);
          const dmg = Math.max(1, Math.round(o.dmg * dmgMult));

          damageBlock(b, dmg, closestX, closestY, {
            fromOrb: true,
            overdrive: (o.tier || 0) >= 1 || isPiercing
          });

          if ((o.tier || 0) >= 2 && o.splashCooldown <= 0) {
            o.splashCooldown = 0.08;
            triggerPlasmaSplash(closestX, closestY, dmg, b);
          }

          AudioFX.hit(run.combo, (o.tier || 0) >= 3, (o.tier || 0) >= 1 || isPiercing);
          const sparkCol = (o.tier || 0) >= 3 ? '#ffe066' : o.tier === 2 ? '#ff7b1c' : o.tier === 1 ? '#ff4da6' : '#7ef9ff';
          spawnSparks(closestX, closestY, sparkCol, 5, 175);

          if (isPiercing) {
            if (!o.pierceMap) o.pierceMap = new Map();
            o.pierceMap.set(b, 0.14);
          } else {
            const dist = Math.sqrt(distSq);
            if (dist > 0.0001) {
              const nx = dx / dist;
              const ny = dy / dist;
              const overlap = o.r - dist;
              o.x += nx * (overlap + 0.4);
              o.y += ny * (overlap + 0.4);
              const dot = o.vx * nx + o.vy * ny;
              if (dot < 0) {
                o.vx -= 2 * dot * nx;
                o.vy -= 2 * dot * ny;
              }
            } else {
              const penLeft = Math.abs(o.x - b.x);
              const penRight = Math.abs(b.x + b.w - o.x);
              const penTop = Math.abs(o.y - b.y);
              const penBottom = Math.abs(b.y + b.h - o.y);
              const minPen = Math.min(penLeft, penRight, penTop, penBottom);
              if (minPen === penLeft || minPen === penRight) {
                o.vx = -o.vx;
                o.x += minPen === penLeft ? -o.r : o.r;
              } else {
                o.vy = -o.vy;
                o.y += minPen === penTop ? -o.r : o.r;
              }
            }

            normalizeOrbSpeed(o, getOrbTargetSpeed(o));
            break;
          }
        }
      }

      if (
        o.vy > 0 &&
        o.paddleCooldown <= 0 &&
        o.y + o.r >= metrics.paddleY - 8 &&
        o.y - o.r <= metrics.paddleY + 13 &&
        o.x >= px - halfPw - o.r - 4 &&
        o.x <= px + halfPw + o.r + 4
      ) {
        o.paddleCooldown = 0.14;
        o.noHitTime = 0;
        o.y = metrics.paddleY - 8 - o.r;

        const offset = clamp((o.x - px) / halfPw, -1, 1);
        const bounceAng = -Math.PI / 2 + offset * 1.05;
        const isHyper = run.parryWindow > 0;

        const prevTier = o.tier || 0;
        if (isHyper) {
          o.tier = Math.min(3, Math.max(prevTier + 1, 2));
          o.hyperTimer = Math.max(o.hyperTimer, 1.65);
          if (!o.pierceMap) o.pierceMap = new Map();
        } else {
          o.tier = Math.min(3, prevTier + 1);
        }
        o.overdrive = o.tier >= 1;
        o.r = o.tier >= 3 ? 7.6 : o.tier === 2 ? 7.0 : 6.4;

        const boostSpeed = getOrbTargetSpeed(o);
        o.vx = Math.cos(bounceAng) * boostSpeed;
        o.vy = Math.sin(bounceAng) * boostSpeed;

        addUltCharge(isHyper ? 2.0 : 0.7);

        const fxColor = isHyper || o.tier >= 3 ? '#ffe066' : o.tier === 2 ? '#ff7b1c' : '#ff2e88';
        AudioFX.deflect(isHyper || o.tier >= 3);
        addGridRipple(o.x, metrics.paddleY, fxColor, o.tier >= 3 ? 210 : o.tier === 2 ? 160 : 120);
        spawnSparks(o.x, metrics.paddleY - 4, fxColor, o.tier >= 3 ? 18 : 10, o.tier >= 3 ? 260 : 190);
        world.shockwaves.push({
          x: o.x,
          y: metrics.paddleY - 4,
          r: 6,
          maxR: o.tier >= 3 ? 95 : o.tier === 2 ? 66 : 46,
          color: fxColor,
          width: o.tier >= 3 ? 4.2 : 2.5,
          life: 0.25,
          maxLife: 0.25
        });

        if (isHyper) {
          game.hitstopTimer = Math.max(game.hitstopTimer, 0.022);
          game.shakeMag = Math.min(16, game.shakeMag + 5);
          world.floatTexts.push({
            x: o.x, y: metrics.paddleY - 22, vy: -58,
            text: tr('hyperParry'), color: '#ffcc33', size: 15, life: 0.8, maxLife: 0.8
          });
        } else if (o.tier >= 3 && prevTier < 3) {
          game.hitstopTimer = Math.max(game.hitstopTimer, 0.018);
          game.shakeMag = Math.min(14, game.shakeMag + 4);
          world.floatTexts.push({
            x: o.x, y: metrics.paddleY - 22, vy: -55,
            text: tr('supernovaTag'), color: '#ffe066', size: 15, life: 0.85, maxLife: 0.85
          });
        } else if (o.tier === 2 && prevTier < 2 && world.floatTexts.length < 34) {
          world.floatTexts.push({
            x: o.x, y: metrics.paddleY - 20, vy: -48,
            text: tr('plasmaTag'), color: '#ff8a24', size: 13, life: 0.65, maxLife: 0.65
          });
        } else if (o.tier === 1 && prevTier < 1 && world.floatTexts.length < 28) {
          world.floatTexts.push({
            x: o.x, y: metrics.paddleY - 18, vy: -44,
            text: tr('overdriveTag'), color: '#ff4da6', size: 12, life: 0.55, maxLife: 0.55
          });
        }

        spawnTwinMissiles(o.x, metrics.paddleY);
      }

      if (o.y - o.r > metrics.turretY + 12) {
        if (!o.ghost && run.nextTurretX === null) {
          run.nextTurretX = clamp(o.x / metrics.arenaW, 0.08, 0.92);
        }
        world.orbs.splice(i, 1);
        removed = true;
        break;
      }
    }

    if (!removed) {
      o.trail.push({ x: o.x, y: o.y });
      const maxTrail = (o.tier || 0) >= 3 || o.hyperTimer > 0 ? 16 : o.tier === 2 ? 13 : o.tier === 1 ? 10 : 7;
      if (o.trail.length > maxTrail) o.trail.shift();
    }
  }
}

function stepEnemyBolts(dt) {
  const run = game.run;
  const px = run.paddleX * metrics.arenaW;
  const halfPw = getPaddleWidthPx() / 2;

  for (let i = world.enemyBolts.length - 1; i >= 0; i--) {
    const bolt = world.enemyBolts[i];
    bolt.x += bolt.vx * dt;
    bolt.y += bolt.vy * dt;
    bolt.trail.push({ x: bolt.x, y: bolt.y });
    if (bolt.trail.length > (bolt.hostile ? 8 : 13)) bolt.trail.shift();

    if (bolt.x - bolt.r < 0) {
      bolt.x = bolt.r;
      bolt.vx = Math.abs(bolt.vx);
    } else if (bolt.x + bolt.r > metrics.arenaW) {
      bolt.x = metrics.arenaW - bolt.r;
      bolt.vx = -Math.abs(bolt.vx);
    }

    if (bolt.hostile) {
      const hitPaddle =
        bolt.y + bolt.r >= metrics.paddleY - 8 &&
        bolt.y - bolt.r <= metrics.paddleY + 14 &&
        bolt.x >= px - halfPw - bolt.r - 3 &&
        bolt.x <= px + halfPw + bolt.r + 3;

      if (hitPaddle) {
        if (run.parryWindow > 0) {
          reflectEnemyBolt(bolt, px);
          continue;
        }
        run.paddleStunTimer = 1.35;
        AudioFX.stun();
        game.shakeMag = Math.min(16, game.shakeMag + 7);
        spawnSparks(bolt.x, metrics.paddleY, '#ff2a4b', 16, 220);
        world.shockwaves.push({
          x: bolt.x, y: metrics.paddleY, r: 8, maxR: 78, color: '#ff2a4b', width: 3.5, life: 0.28, maxLife: 0.28
        });
        world.floatTexts.push({
          x: bolt.x, y: metrics.paddleY - 22, vy: -48,
          text: tr('paddleStun'), color: '#ff4568', size: 13, life: 0.9, maxLife: 0.9
        });
        world.enemyBolts.splice(i, 1);
        continue;
      }

      if (bolt.y - bolt.r > metrics.arenaH + 20) {
        world.enemyBolts.splice(i, 1);
      }
    } else {
      let hit = false;
      for (let j = world.blocks.length - 1; j >= 0; j--) {
        const b = world.blocks[j];
        if (b.hp <= 0) continue;
        if (
          bolt.x + bolt.r >= b.x &&
          bolt.x - bolt.r <= b.x + b.w &&
          bolt.y + bolt.r >= b.y &&
          bolt.y - bolt.r <= b.y + b.h
        ) {
          AudioFX.explode(true);
          game.shakeMag = Math.min(20, game.shakeMag + 9);
          addGridRipple(bolt.x, bolt.y, '#ffcc33', 240);
          spawnSparks(bolt.x, bolt.y, '#ffcc33', 22, 280);
          world.shockwaves.push({
            x: bolt.x, y: bolt.y, r: 10, maxR: 135, color: '#ffcc33', width: 5, life: 0.32, maxLife: 0.32
          });

          damageBlock(b, bolt.dmg, bolt.x, bolt.y, { noCrit: true, tag: 'ion' });
          const blastR = metrics.cellW * 1.65;
          const snap = world.blocks.slice();
          for (const other of snap) {
            if (other === b || other.hp <= 0) continue;
            const ox = other.x + other.w / 2;
            const oy = other.y + other.h / 2;
            if (Math.hypot(ox - bolt.x, oy - bolt.y) <= blastR) {
              damageBlock(other, Math.round(bolt.dmg * 0.55), ox, oy, { noCrit: true, tag: 'burn' });
            }
          }
          hit = true;
          break;
        }
      }

      if (hit || bolt.y < -30) {
        world.enemyBolts.splice(i, 1);
      }
    }
  }
}

function applyCapsuleReward(c) {
  const run = game.run;
  if (!run) return;

  AudioFX.powerup();
  addUltCharge(2.5);
  const colors = { split: '#d07dff', blaster: '#ff526b', wide: '#00f090', slow: '#00eeff' };
  const labels = { split: tr('capSplit'), blaster: tr('capBlaster'), wide: tr('capWide'), slow: tr('capSlow') };
  const col = colors[c.kind] || '#00eeff';

  addGridRipple(c.x, metrics.paddleY, col, 185);
  spawnSparks(c.x, metrics.paddleY - 4, col, 18, 240);
  world.shockwaves.push({
    x: c.x, y: metrics.paddleY - 4, r: 8, maxR: 92, color: col, width: 3.5, life: 0.3, maxLife: 0.3
  });
  world.floatTexts.push({
    x: c.x, y: metrics.paddleY - 26, vy: -52,
    text: labels[c.kind], color: col, size: 15, life: 1.0, maxLife: 1.0
  });

  if (c.kind === 'split') {
    const active = world.orbs.filter(o => !o.recalling);
    for (const o of active) {
      if (world.orbs.length >= 44) break;
      const ang = Math.atan2(o.vy, o.vx) + (Math.random() < 0.5 ? 0.28 : -0.28);
      const spd = Math.hypot(o.vx, o.vy) || o.baseSpeed;
      world.orbs.push({
        x: o.x,
        y: o.y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        baseSpeed: o.baseSpeed,
        r: o.r,
        dmg: o.dmg,
        tier: o.tier || 0,
        overdrive: o.overdrive,
        hyperTimer: o.hyperTimer,
        ghost: true,
        recalling: false,
        noHitTime: 0,
        portalCooldown: 0.3,
        paddleCooldown: 0.12,
        splashCooldown: 0,
        pierceMap: new Map(),
        trail: []
      });
    }
  } else if (c.kind === 'blaster') {
    run.blasterTimer = Math.max(run.blasterTimer, 6.5);
  } else if (c.kind === 'wide') {
    run.wideTimer = Math.max(run.wideTimer, 12.0);
  } else if (c.kind === 'slow') {
    run.slowTimer = Math.max(run.slowTimer, 5.0);
  }
}

function stepCapsules(rawDt) {
  const run = game.run;
  const px = run.paddleX * metrics.arenaW;
  const halfPw = getPaddleWidthPx() / 2;

  for (let i = world.capsules.length - 1; i >= 0; i--) {
    const c = world.capsules[i];
    c.y += c.vy * rawDt;
    c.pulse += rawDt * 6;

    const hitPaddle =
      c.y + c.r >= metrics.paddleY - 10 &&
      c.y - c.r <= metrics.paddleY + 14 &&
      c.x >= px - halfPw - c.r - 4 &&
      c.x <= px + halfPw + c.r + 4;

    if (hitPaddle) {
      applyCapsuleReward(c);
      world.capsules.splice(i, 1);
      continue;
    }

    if (c.y - c.r > metrics.arenaH + 20) {
      world.capsules.splice(i, 1);
    }
  }
}

function stepBlasterBolts(dt) {
  for (let i = world.blasterBolts.length - 1; i >= 0; i--) {
    const bolt = world.blasterBolts[i];
    bolt.y += bolt.vy * dt;

    let hit = false;
    for (let j = world.blocks.length - 1; j >= 0; j--) {
      const b = world.blocks[j];
      if (b.hp <= 0) continue;
      if (bolt.x >= b.x - 3 && bolt.x <= b.x + b.w + 3 && bolt.y >= b.y && bolt.y <= b.y + b.h) {
        AudioFX.hit(game.run.combo, false, false);
        spawnSparks(bolt.x, bolt.y, '#ff526b', 4, 130);
        damageBlock(b, bolt.dmg, bolt.x, bolt.y, { tag: 'burn' });
        hit = true;
        break;
      }
    }

    if (hit || bolt.y < -20) {
      world.blasterBolts.splice(i, 1);
    }
  }
}

function stepMissiles(dt) {
  for (let i = world.missiles.length - 1; i >= 0; i--) {
    const m = world.missiles[i];
    m.life -= dt;
    if (m.life <= 0) {
      world.missiles.splice(i, 1);
      continue;
    }

    let target = null;
    let bestD2 = Infinity;
    for (const b of world.blocks) {
      if (m.piercing && m.hitBlocks && m.hitBlocks.has(b)) continue;
      const bx = b.x + b.w / 2;
      const by = b.y + b.h / 2;
      const d2 = (bx - m.x) ** 2 + (by - m.y) ** 2;
      if (d2 < bestD2) { bestD2 = d2; target = b; }
    }

    if (target) {
      const tx = target.x + target.w / 2;
      const ty = target.y + target.h / 2;
      const desiredAng = Math.atan2(ty - m.y, tx - m.x);
      const curAng = Math.atan2(m.vy, m.vx);
      let diff = desiredAng - curAng;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      const nextAng = curAng + clamp(diff, -8.5 * dt, 8.5 * dt);
      const spd = m.piercing ? 510 : 450;
      m.vx = Math.cos(nextAng) * spd;
      m.vy = Math.sin(nextAng) * spd;
    }

    m.x += m.vx * dt;
    m.y += m.vy * dt;
    m.trail.push({ x: m.x, y: m.y });
    if (m.trail.length > (m.piercing ? 12 : 9)) m.trail.shift();

    let removeMissile = false;
    for (let j = world.blocks.length - 1; j >= 0; j--) {
      const b = world.blocks[j];
      if (b.hp <= 0) continue;
      if (m.piercing && m.hitBlocks && m.hitBlocks.has(b)) continue;

      if (m.x >= b.x - 4 && m.x <= b.x + b.w + 4 && m.y >= b.y - 4 && m.y <= b.y + b.h + 4) {
        AudioFX.explode(false);
        const col = m.piercing ? '#ffcc33' : '#ff7b1c';
        spawnSparks(m.x, m.y, col, m.piercing ? 12 : 10, 210);
        world.shockwaves.push({
          x: m.x, y: m.y, r: 5, maxR: m.piercing ? 74 : 48, color: col, width: m.piercing ? 3.5 : 2.5, life: 0.24, maxLife: 0.24
        });
        damageBlock(b, m.dmg, m.x, m.y, { tag: 'burn' });

        if (m.piercing) {
          m.hitBlocks.add(b);
          // Орбитальный шквал: ударная волна задевает соседние блоки и летит насквозь!
          const splashR = metrics.cellW * 1.25;
          const snap = world.blocks.slice();
          for (const other of snap) {
            if (other === b || other.hp <= 0) continue;
            const ox = other.x + other.w / 2;
            const oy = other.y + other.h / 2;
            if (Math.hypot(ox - m.x, oy - m.y) <= splashR) {
              damageBlock(other, Math.round(m.dmg * 0.45), ox, oy, { noCrit: true, tag: 'burn' });
            }
          }
          if (m.hitBlocks.size >= 4) {
            removeMissile = true;
            break;
          }
        } else {
          removeMissile = true;
          break;
        }
      }
    }

    if (removeMissile || m.x < -30 || m.x > metrics.arenaW + 30 || m.y < -30 || m.y > metrics.arenaH + 30) {
      world.missiles.splice(i, 1);
    }
  }
}

function stepShrapnels(dt) {
  for (let i = world.shrapnels.length - 1; i >= 0; i--) {
    const s = world.shrapnels[i];
    s.life -= dt;
    s.x += s.vx * dt;
    s.y += s.vy * dt;

    let hit = false;
    for (let j = world.blocks.length - 1; j >= 0; j--) {
      const b = world.blocks[j];
      if (s.x >= b.x && s.x <= b.x + b.w && s.y >= b.y && s.y <= b.y + b.h) {
        if (s.napalm) {
          // Мифическая Напалм-нова: огненный взрыв и поджог всех соседей!
          b.burnDmg = Math.max(b.burnDmg, Math.round(s.dmg * 0.6));
          b.burnTimer = 3.4;
          damageBlock(b, s.dmg, s.x, s.y, { noCrit: true, tag: 'burn' });
          spawnSparks(s.x, s.y, '#ff6a1c', 10, 180);
          world.shockwaves.push({
            x: s.x, y: s.y, r: 5, maxR: metrics.cellW * 1.2, color: '#ff5522', width: 3, life: 0.24, maxLife: 0.24
          });
          const blastR = metrics.cellW * 1.3;
          const snap = world.blocks.slice();
          for (const other of snap) {
            if (other === b || other.hp <= 0) continue;
            const ox = other.x + other.w / 2;
            const oy = other.y + other.h / 2;
            if (Math.hypot(ox - s.x, oy - s.y) <= blastR) {
              other.burnDmg = Math.max(other.burnDmg, Math.round(s.dmg * 0.55));
              other.burnTimer = 3.2;
              damageBlock(other, Math.round(s.dmg * 0.65), ox, oy, { noCrit: true, tag: 'burn' });
            }
          }
        } else {
          damageBlock(b, s.dmg, s.x, s.y, { noCrit: true, tag: 'tesla' });
          spawnSparks(s.x, s.y, '#00eeff', 4, 120);
        }
        hit = true;
        break;
      }
    }

    if (hit || s.life <= 0 || s.x < 0 || s.x > metrics.arenaW || s.y < 0 || s.y > metrics.arenaH) {
      world.shrapnels.splice(i, 1);
    }
  }
}

function stepVortices(dt) {
  for (let i = world.vortices.length - 1; i >= 0; i--) {
    const v = world.vortices[i];
    v.life -= dt;
    v.rot += dt * 7.5;
    v.tickAcc += dt;

    if (v.tickAcc >= 0.3) {
      v.tickAcc -= 0.3;
      const snap = world.blocks.slice();
      for (const b of snap) {
        if (b.hp <= 0) continue;
        const bx = b.x + b.w / 2;
        const by = b.y + b.h / 2;
        if (Math.hypot(bx - v.x, by - v.y) <= v.r + Math.max(b.w, b.h) * 0.35) {
          damageBlock(b, v.dmg, bx, by, { noCrit: true, fromVortex: true, tag: 'tesla' });
        }
      }
    }

    if (v.life <= 0) world.vortices.splice(i, 1);
  }
}

function stepPickups(rawDt) {
  const run = game.run;
  const targetX = run.paddleX * metrics.arenaW;
  const targetY = metrics.paddleY;

  for (let i = world.pickups.length - 1; i >= 0; i--) {
    const p = world.pickups[i];
    p.age += rawDt;

    if (p.age < 0.24) {
      p.vx *= Math.pow(0.06, rawDt);
      p.vy *= Math.pow(0.06, rawDt);
      p.x += p.vx * rawDt;
      p.y += p.vy * rawDt;
    } else {
      const tx = p.kind === 'xp' ? metrics.arenaW * 0.5 : targetX;
      const ty = p.kind === 'xp' ? 14 : targetY;
      const dx = tx - p.x;
      const dy = ty - p.y;
      const dist = Math.hypot(dx, dy);

      if (dist < 24 || p.age > 2.2) {
        grantPickup(p.kind, p.value);
        world.pickups.splice(i, 1);
        continue;
      }
      const speed = 380 + p.age * 760;
      p.x += (dx / dist) * speed * rawDt;
      p.y += (dy / dist) * speed * rawDt;
    }
  }
}

function stepParticles(rawDt) {
  for (let i = world.laserBeams.length - 1; i >= 0; i--) {
    world.laserBeams[i].life -= rawDt;
    if (world.laserBeams[i].life <= 0) world.laserBeams.splice(i, 1);
  }

  for (let i = world.lightningArcs.length - 1; i >= 0; i--) {
    world.lightningArcs[i].life -= rawDt;
    if (world.lightningArcs[i].life <= 0) world.lightningArcs.splice(i, 1);
  }

  for (let i = world.shockwaves.length - 1; i >= 0; i--) {
    const sw = world.shockwaves[i];
    sw.life -= rawDt;
    const t = 1 - clamp(sw.life / sw.maxLife, 0, 1);
    sw.r = sw.maxR * (1 - Math.pow(1 - t, 3));
    if (sw.life <= 0) world.shockwaves.splice(i, 1);
  }

  for (let i = world.debris.length - 1; i >= 0; i--) {
    const d = world.debris[i];
    d.life -= rawDt;
    d.vy += 420 * rawDt;
    d.x += d.vx * rawDt;
    d.y += d.vy * rawDt;
    d.rot += d.vrot * rawDt;
    if (d.life <= 0) world.debris.splice(i, 1);
  }

  for (let i = world.sparks.length - 1; i >= 0; i--) {
    const sp = world.sparks[i];
    sp.life -= rawDt;
    sp.vx *= Math.pow(0.08, rawDt);
    sp.vy *= Math.pow(0.08, rawDt);
    sp.x += sp.vx * rawDt;
    sp.y += sp.vy * rawDt;
    if (sp.life <= 0) world.sparks.splice(i, 1);
  }

  for (let i = world.floatTexts.length - 1; i >= 0; i--) {
    const ft = world.floatTexts[i];
    ft.life -= rawDt;
    ft.y += ft.vy * rawDt;
    ft.vy *= Math.pow(0.2, rawDt);
    if (ft.life <= 0) world.floatTexts.splice(i, 1);
  }
}

export function stepSimulation(rawDt) {
  game.time += rawDt;

  if (game.hitstopTimer > 0) {
    game.hitstopTimer -= rawDt;
    return;
  }

  const run = game.run;
  const simSpeed = run && (run.phase === 'rally' || run.phase === 'firing') ? run.speedMult : 1;
  const dt = rawDt * simSpeed;

  if (run && run.phase === 'advancing') {
    game.warpBoost = Math.min(1, game.warpBoost + rawDt * 7.5);
  } else {
    game.warpBoost = Math.max(0, game.warpBoost - rawDt * 1.9);
  }

  const rallyDrive = run && (run.phase === 'rally' || run.phase === 'firing') ? 1.55 : 1;
  const starMult = rallyDrive + game.warpBoost * 11;
  const planetMult = rallyDrive + game.warpBoost * 15;
  game.spaceDist += rawDt * (0.4 + game.warpBoost * 3.5);

  for (const d of world.ambientDust) {
    d.y += d.vy * starMult * rawDt;
    if (d.y > 1.05) {
      d.y = -0.05;
      d.x = Math.random();
    }
  }

  for (let i = 0; i < world.celestials.length; i++) {
    const c = world.celestials[i];
    c.y += c.vy * planetMult * rawDt;
    c.x += c.vx * rawDt;
    c.rot += rawDt * (c.kind === 'quasar' ? 1.15 : 0.18);
    c.moonPhase += rawDt * 0.45;
    if (c.y > 1.32) {
      const other = world.celestials[(i + 1) % world.celestials.length];
      const spawnY = Math.min(-0.34, (other ? other.y : 0) - 0.82);
      world.celestials[i] = createCelestial(spawnY, other ? other.kind : '');
    }
  }

  for (let i = world.gridRipples.length - 1; i >= 0; i--) {
    const gr = world.gridRipples[i];
    gr.r += (gr.maxR - gr.r) * Math.min(1, rawDt * 8);
    gr.life -= rawDt;
    if (gr.life <= 0) world.gridRipples.splice(i, 1);
  }

  if (game.shakeMag > 0) game.shakeMag = Math.max(0, game.shakeMag - rawDt * 34);

  if (!run || game.screenMode !== 'playing') return;

  if (run.blasterTimer > 0) run.blasterTimer = Math.max(0, run.blasterTimer - rawDt);
  if (run.wideTimer > 0) run.wideTimer = Math.max(0, run.wideTimer - rawDt);
  if (run.slowTimer > 0) run.slowTimer = Math.max(0, run.slowTimer - rawDt);
  if (run.paddleStunTimer > 0) run.paddleStunTimer = Math.max(0, run.paddleStunTimer - rawDt);

  if (run.paddleStunTimer <= 0) {
    const pw = getPaddleWidthPx();
    const minPad = (pw / 2 + 8) / metrics.arenaW;
    const maxPad = 1 - minPad;
    run.paddleX += (clamp(run.paddleTargetX, minPad, maxPad) - run.paddleX) * Math.min(1, rawDt * 24);
  }

  if (run.parryCooldown > 0) run.parryCooldown = Math.max(0, run.parryCooldown - dt);
  if (run.parryWindow > 0) run.parryWindow = Math.max(0, run.parryWindow - rawDt);
  if (run.parryFlash > 0) run.parryFlash = Math.max(0, run.parryFlash - rawDt * 3.5);

  if (run.combo > 0 && run.phase === 'aim') {
    run.comboDecay -= rawDt;
    if (run.comboDecay <= 0) run.combo = 0;
  }

  if (run.banner) {
    run.banner.life -= rawDt;
    if (run.banner.life <= 0) run.banner = null;
  }

  // Ульта «Луч Призмы»
  if (run.ultTimer > 0) {
    stepUltBeam(rawDt);
  }

  if (run.blasterTimer > 0 && run.paddleStunTimer <= 0 && (run.phase === 'rally' || run.phase === 'firing') && world.blocks.length > 0) {
    run.blasterFireAcc -= rawDt;
    if (run.blasterFireAcc <= 0) {
      run.blasterFireAcc = 0.14;
      const px = run.paddleX * metrics.arenaW;
      const halfPw = getPaddleWidthPx() / 2;
      const boltDmg = Math.max(3, Math.round(getBaseOrbDamage() * 0.78));
      world.blasterBolts.push(
        { x: px - halfPw * 0.68, y: metrics.paddleY - 10, vy: -760, dmg: boltDmg },
        { x: px + halfPw * 0.68, y: metrics.paddleY - 10, vy: -760, dmg: boltDmg }
      );
      AudioFX.shoot();
    }
  }

  if (run.ionSweep) {
    const sw = run.ionSweep;
    sw.x += metrics.arenaW * 1.42 * rawDt;
    addGridRipple(sw.x, metrics.arenaH * 0.4, '#00eeff', 170);
    spawnSparks(sw.x, metrics.dangerY - Math.random() * (metrics.dangerY - metrics.gridTopY), '#7ef9ff', 4, 220);

    const snap = world.blocks.slice();
    for (const b of snap) {
      if (b.hp <= 0 || sw.hitSet.has(b)) continue;
      const cx = b.x + b.w / 2;
      if (Math.abs(cx - sw.x) <= sw.width * 0.65) {
        sw.hitSet.add(b);
        const dmg = b.type === 'boss' ? Math.round(b.maxHp * 0.45) : b.hp + 9999;
        damageBlock(b, dmg, cx, b.y + b.h / 2, { noCrit: true, tag: 'ion' });
      }
    }
    if (sw.x - sw.width > metrics.arenaW + 40) run.ionSweep = null;
  }

  if (run.phase === 'advancing') {
    run.advanceTimer -= rawDt;
    const t = clamp(run.advanceTimer / 0.24, 0, 1);
    const easedOffset = -(metrics.cellH + metrics.cellGap) * (t * t);
    for (const b of world.blocks) if (b.animYOffset < 0) b.animYOffset = easedOffset;
    for (const p of world.portals) if (p.animYOffset < 0) p.animYOffset = easedOffset;
    syncBlockRects();

    if (run.advanceTimer <= 0) {
      for (const b of world.blocks) b.animYOffset = 0;
      for (const p of world.portals) p.animYOffset = 0;
      syncBlockRects();
      run.phase = 'aim';
      checkDangerBreach();
      notifyActionsUpdate();
    }
  } else {
    let needsSync = false;
    for (const b of world.blocks) {
      if (b.animYOffset < -0.5) {
        b.animYOffset *= Math.pow(0.0005, rawDt);
        if (b.animYOffset > -0.5) b.animYOffset = 0;
        needsSync = true;
      }
    }
    for (const p of world.portals) {
      if (p.animYOffset < -0.5) {
        p.animYOffset *= Math.pow(0.0005, rawDt);
        if (p.animYOffset > -0.5) p.animYOffset = 0;
        needsSync = true;
      }
    }
    if (needsSync) syncBlockRects();
  }

  if (run.phase === 'rally' && world.blocks.length > 0 && world.orbs.some(o => !o.recalling)) {
    run.rallyTimer += rawDt;
    if (run.rallyTimer >= run.pressureInterval) {
      run.rallyTimer = 0;
      triggerPressureAdvance();
    }
  }

  if (run.phase === 'firing') {
    run.fireCooldown -= dt;
    while (run.orbsToFire > 0 && run.fireCooldown <= 0) {
      run.fireCooldown += 0.058;
      run.orbsToFire--;
      run.firedIndex++;

      const railStacks = perkStacks('rail');
      const railPeriod = railStacks >= 2 ? 3 : 4;
      const isRailOrb = railStacks > 0 && (run.firedIndex % railPeriod === 0);

      const speed = Math.max(470, Math.min(640, metrics.arenaH * 0.86));
      const tx = run.turretX * metrics.arenaW;
      world.orbs.push({
        x: tx,
        y: metrics.turretY - 6,
        vx: Math.cos(run.aimAngle) * speed,
        vy: Math.sin(run.aimAngle) * speed,
        baseSpeed: speed,
        r: isRailOrb ? 7.2 : 6.2,
        dmg: getBaseOrbDamage(),
        tier: isRailOrb ? 1 : 0,
        overdrive: isRailOrb,
        hyperTimer: isRailOrb ? 1.5 : 0,
        ghost: false,
        recalling: false,
        noHitTime: 0,
        portalCooldown: 0,
        paddleCooldown: 0,
        splashCooldown: 0,
        pierceMap: new Map(),
        trail: []
      });
      AudioFX.shoot();
    }
    if (run.orbsToFire <= 0) run.phase = 'rally';
  }

  const droneStacks = perkStacks('drone');
  if (droneStacks > 0 && (run.phase === 'rally' || run.phase === 'firing') && world.blocks.length > 0) {
    run.droneAngle += dt * 3.4;
    run.droneFireTimer -= dt;
    if (run.droneFireTimer <= 0) {
      run.droneFireTimer = Math.max(0.24, 0.72 - droneStacks * 0.16);
      let target = world.blocks[0];
      for (const b of world.blocks) {
        if (b.y + b.h > target.y + target.h) target = b;
      }
      const dx = run.paddleX * metrics.arenaW + Math.cos(run.droneAngle) * 34;
      const dy = metrics.paddleY - 26 + Math.sin(run.droneAngle * 2) * 5;
      const tx = target.x + target.w / 2;
      const ty = target.y + target.h / 2;
      world.laserBeams.push({ x1: dx, y1: dy, x2: tx, y2: ty, color: '#00f090', width: 5, life: 0.12, maxLife: 0.12 });
      AudioFX.zap();
      damageBlock(target, Math.round(getBaseOrbDamage() * (0.75 + droneStacks * 0.35)), tx, ty, { tag: 'tesla' });
    }
  }

  const slowFactor = run.slowTimer > 0 ? 0.56 : 1;
  const activeCombat = run.phase === 'rally' || run.phase === 'firing';
  const paddleXpx = run.paddleX * metrics.arenaW;

  for (let i = world.blocks.length - 1; i >= 0; i--) {
    const b = world.blocks[i];
    if (b.flash > 0) b.flash = Math.max(0, b.flash - rawDt * 6.5);
    b.scaleX += (1 - b.scaleX) * Math.min(1, rawDt * 18);
    b.scaleY += (1 - b.scaleY) * Math.min(1, rawDt * 18);

    if (b.type === 'boss') {
      b.shieldAngle += rawDt * (b.phase2 ? 3.4 : 1.4);
      if (b.phase2 && activeCombat) {
        b.attackTimer -= rawDt * slowFactor;
        b.attackCharge = clamp(1 - b.attackTimer / 4.8, 0, 1);
        if (b.attackTimer <= 0) {
          b.attackTimer = 4.8;
          b.attackCharge = 0;
          const bx = b.x + b.w / 2;
          const by = b.y + b.h + 4;
          AudioFX.enemyFire();
          spawnSparks(bx, by, '#ff2a4b', 12, 160);
          for (const spread of [-0.28, 0, 0.28]) {
            const ang = Math.PI / 2 + spread;
            world.enemyBolts.push({
              x: bx + spread * 40,
              y: by,
              vx: Math.cos(ang) * 245,
              vy: Math.sin(ang) * 245,
              r: 7.5,
              hostile: true,
              dmg: 0,
              trail: []
            });
          }
        }
      } else if (b.phase2) {
        b.attackTimer = Math.max(b.attackTimer, 2.2);
        b.attackCharge = 0;
      }
    } else if (b.type === 'turret') {
      if (activeCombat && !b.frozen) {
        b.attackTimer -= rawDt * slowFactor;
        b.attackCharge = clamp(1 - b.attackTimer / 5.4, 0, 1);
        if (b.attackTimer <= 0) {
          b.attackTimer = 5.4 + Math.random() * 1.4;
          b.attackCharge = 0;
          const bx = b.x + b.w / 2;
          const by = b.y + b.h + 2;
          const rawAng = Math.atan2(metrics.paddleY - by, paddleXpx - bx);
          const ang = clamp(rawAng, Math.PI / 2 - 0.34, Math.PI / 2 + 0.34);
          AudioFX.enemyFire();
          spawnSparks(bx, by, '#ff3b5c', 8, 120);
          world.enemyBolts.push({
            x: bx,
            y: by,
            vx: Math.cos(ang) * 235,
            vy: Math.sin(ang) * 235,
            r: 7,
            hostile: true,
            dmg: 0,
            trail: []
          });
        }
      } else {
        b.attackTimer = Math.max(b.attackTimer, 2.4);
        b.attackCharge = 0;
      }
    }

    if (b.burnTimer > 0) {
      b.burnTimer -= dt;
      b.burnTickAcc += dt;
      if (b.burnTickAcc >= 0.45) {
        b.burnTickAcc -= 0.45;
        spawnSparks(b.x + Math.random() * b.w, b.y + b.h * 0.4, '#ff7b1c', 2, 70);
        damageBlock(b, b.burnDmg, b.x + b.w / 2, b.y + b.h / 2, { noCrit: true, tag: 'burn' });
      }
    }
  }

  for (const p of world.portals) {
    p.rot += rawDt * 2.8;
    if (p.flash > 0) p.flash = Math.max(0, p.flash - rawDt * 4.5);
  }

  stepOrbs(dt * slowFactor);
  stepEnemyBolts(rawDt * slowFactor);
  stepCapsules(rawDt);
  stepBlasterBolts(dt);
  stepMissiles(dt);
  stepShrapnels(dt);
  stepVortices(dt);
  stepPickups(rawDt);
  stepParticles(rawDt);

  if (
    (run.phase === 'rally' || run.phase === 'firing') &&
    world.blocks.length === 0 &&
    !run.ionSweep &&
    run.ultTimer <= 0 &&
    world.orbs.some(o => !o.recalling)
  ) {
    recallAllOrbs();
  }

  if (run.phase === 'rally' && run.orbsToFire <= 0 && world.orbs.length === 0 && run.ultTimer <= 0) {
    beginWaveAdvance();
  }
}