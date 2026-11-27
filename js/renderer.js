import { GRID } from './config.js';
import {
  clamp,
  meta,
  game,
  metrics,
  world,
  tr,
  getThemePalette,
  perkStacks,
  getVolleyCount,
  getPaddleWidthPx,
  getParryCooldownMax,
  getBlockCoreColor
} from './state.js';
import { computeAimRay } from './combat.js';

function drawBeveledRect(ctx, x, y, w, h, cut) {
  const c = Math.min(cut, w * 0.25, h * 0.25);
  ctx.beginPath();
  ctx.moveTo(x + c, y);
  ctx.lineTo(x + w - c, y);
  ctx.lineTo(x + w, y + c);
  ctx.lineTo(x + w, y + h - c);
  ctx.lineTo(x + w - c, y + h);
  ctx.lineTo(x + c, y + h);
  ctx.lineTo(x, y + h - c);
  ctx.lineTo(x, y + c);
  ctx.closePath();
}

function formatCompact(n) {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(1)}M`;
  if (n >= 10_000) return `${(n / 1000).toFixed(0)}K`;
  if (n >= 1000) return `${(n / 1000).toFixed(1)}K`;
  return String(n);
}

function getBlockPalette(b) {
  if (b.type === 'boss') {
    return b.phase2
      ? { top: '#8f0e2c', mid: '#4d0618', bot: '#29030d', rim: '#ff2a55', glow: 'rgba(255, 42, 85, 0.48)', text: '#fff2cc' }
      : { top: '#6d1233', mid: '#38091d', bot: '#1f0511', rim: '#ff3860', glow: 'rgba(255, 56, 96, 0.34)', text: '#fff2cc' };
  }
  if (b.type === 'turret') {
    return { top: '#6e162a', mid: '#3d0a18', bot: '#21050d', rim: '#ff4268', glow: 'rgba(255, 66, 104, 0.36)', text: '#ffe8ee' };
  }
  if (b.type === 'shielder') {
    return { top: '#114d87', mid: '#09294d', bot: '#04142b', rim: '#42bfff', glow: 'rgba(66, 191, 255, 0.38)', text: '#e8f8ff' };
  }
  if (b.type === 'vault') {
    return { top: '#8a640c', mid: '#4d3506', bot: '#261903', rim: '#ffd23f', glow: 'rgba(255, 210, 63, 0.44)', text: '#fffbe6' };
  }
  if (b.type === 'bomb') {
    return { top: '#7a2b0a', mid: '#451506', bot: '#240a03', rim: '#ff8a24', glow: 'rgba(255, 138, 36, 0.32)', text: '#fff5e6' };
  }
  if (b.type === 'prism') {
    return { top: '#0c5c75', mid: '#072e42', bot: '#041826', rim: '#00f2ff', glow: 'rgba(0, 242, 255, 0.32)', text: '#e8ffff' };
  }
  if (b.type === 'armored') {
    return { top: '#4b2180', mid: '#261047', bot: '#140826', rim: '#cc73ff', glow: 'rgba(204, 115, 255, 0.3)', text: '#f6e8ff' };
  }

  const core = getBlockCoreColor(b);
  if (core === '#b64dff') {
    return { top: '#431e75', mid: '#220f42', bot: '#120826', rim: '#c46bff', glow: 'rgba(196, 107, 255, 0.28)', text: '#ffffff' };
  }
  if (core === '#3b9eff') {
    return { top: '#14478c', mid: '#0b2552', bot: '#071430', rim: '#4daeff', glow: 'rgba(77, 174, 255, 0.28)', text: '#ffffff' };
  }
  if (core === '#00e5ff') {
    return { top: '#0c526e', mid: '#072a3d', bot: '#051724', rim: '#00e5ff', glow: 'rgba(0, 229, 255, 0.26)', text: '#ffffff' };
  }
  return { top: '#0c5944', mid: '#072e26', bot: '#041a16', rim: '#00f59b', glow: 'rgba(0, 245, 155, 0.26)', text: '#ffffff' };
}

/* =========================================================================
   1. DYNAMIC DEEP SPACE JOURNEY & THEME PALETTE
   ========================================================================= */
function drawCelestial(ctx, c, w, h) {
  const px = c.x * w;
  const py = c.y * h;
  const pr = Math.min(w, h) * c.size;
  const t = game.time;

  ctx.save();
  ctx.translate(px, py);

  if (c.kind === 'quasar') {
    const pulse = 0.84 + 0.16 * Math.sin(t * 2.8);
    ctx.globalCompositeOperation = 'lighter';

    const glow = ctx.createRadialGradient(0, 0, 2, 0, 0, pr * 2.1 * pulse);
    glow.addColorStop(0, 'rgba(235, 252, 255, 0.48)');
    glow.addColorStop(0.28, 'rgba(0, 218, 255, 0.22)');
    glow.addColorStop(0.62, 'rgba(170, 75, 255, 0.08)');
    glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, pr * 2.1 * pulse, 0, Math.PI * 2);
    ctx.fill();

    ctx.save();
    ctx.rotate(c.tilt);
    ctx.strokeStyle = 'rgba(120, 235, 255, 0.34)';
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.ellipse(0, 0, pr * 1.65, pr * 0.36, 0, 0, Math.PI * 2);
    ctx.stroke();

    ctx.strokeStyle = 'rgba(210, 120, 255, 0.25)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, pr * 1.25, pr * 0.24, 0, c.rot, c.rot + Math.PI * 1.3);
    ctx.stroke();

    const jetGrad = ctx.createLinearGradient(0, -pr * 2.2, 0, pr * 2.2);
    jetGrad.addColorStop(0, 'rgba(0, 238, 255, 0)');
    jetGrad.addColorStop(0.5, 'rgba(180, 248, 255, 0.28)');
    jetGrad.addColorStop(1, 'rgba(0, 238, 255, 0)');
    ctx.strokeStyle = jetGrad;
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(0, -pr * 2.1 * pulse);
    ctx.lineTo(0, pr * 2.1 * pulse);
    ctx.stroke();
    ctx.restore();

    ctx.fillStyle = 'rgba(245, 253, 255, 0.85)';
    ctx.beginPath();
    ctx.arc(0, 0, pr * 0.22, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
    return;
  }

  if (c.kind === 'ringed') {
    ctx.save();
    ctx.rotate(c.tilt);
    ctx.strokeStyle = c.hueShift === 1 ? 'rgba(255, 196, 120, 0.17)' : 'rgba(130, 200, 255, 0.17)';
    ctx.lineWidth = 5;
    ctx.beginPath();
    ctx.ellipse(0, 0, pr * 2.05, pr * 0.42, 0, Math.PI, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  const haloColor = c.kind === 'magma'
    ? 'rgba(255, 78, 42, 0.15)'
    : c.kind === 'iceGiant'
      ? 'rgba(0, 240, 200, 0.14)'
      : c.kind === 'ringed' && c.hueShift === 1
        ? 'rgba(255, 175, 70, 0.13)'
        : 'rgba(90, 175, 255, 0.14)';
  const halo = ctx.createRadialGradient(0, 0, pr * 0.85, 0, 0, pr * 1.42);
  halo.addColorStop(0, haloColor);
  halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = halo;
  ctx.beginPath();
  ctx.arc(0, 0, pr * 1.42, 0, Math.PI * 2);
  ctx.fill();

  const pGrad = ctx.createRadialGradient(-pr * 0.42, -pr * 0.35, pr * 0.12, 0, 0, pr);
  if (c.kind === 'magma') {
    pGrad.addColorStop(0, 'rgba(165, 58, 42, 0.45)');
    pGrad.addColorStop(0.55, 'rgba(48, 16, 22, 0.65)');
    pGrad.addColorStop(1, 'rgba(10, 6, 14, 0.92)');
  } else if (c.kind === 'iceGiant') {
    pGrad.addColorStop(0, 'rgba(65, 225, 210, 0.36)');
    pGrad.addColorStop(0.55, 'rgba(18, 56, 88, 0.56)');
    pGrad.addColorStop(1, 'rgba(7, 13, 28, 0.88)');
  } else if (c.kind === 'craterMoon') {
    pGrad.addColorStop(0, 'rgba(170, 192, 226, 0.36)');
    pGrad.addColorStop(0.55, 'rgba(42, 54, 82, 0.56)');
    pGrad.addColorStop(1, 'rgba(8, 12, 24, 0.9)');
  } else if (c.hueShift === 1) {
    pGrad.addColorStop(0, 'rgba(225, 152, 82, 0.38)');
    pGrad.addColorStop(0.55, 'rgba(74, 38, 56, 0.52)');
    pGrad.addColorStop(1, 'rgba(10, 9, 24, 0.88)');
  } else {
    pGrad.addColorStop(0, 'rgba(85, 145, 240, 0.38)');
    pGrad.addColorStop(0.55, 'rgba(26, 38, 88, 0.52)');
    pGrad.addColorStop(1, 'rgba(7, 11, 28, 0.88)');
  }

  ctx.fillStyle = pGrad;
  ctx.beginPath();
  ctx.arc(0, 0, pr, 0, Math.PI * 2);
  ctx.fill();

  ctx.save();
  ctx.beginPath();
  ctx.arc(0, 0, pr, 0, Math.PI * 2);
  ctx.clip();

  if (c.kind === 'iceGiant' || c.kind === 'ringed') {
    ctx.rotate(c.tilt * 0.5);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
    ctx.fillRect(-pr, -pr * 0.42, pr * 2, pr * 0.16);
    ctx.fillRect(-pr, pr * 0.08, pr * 2, pr * 0.22);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.12)';
    ctx.fillRect(-pr, -pr * 0.14, pr * 2, pr * 0.14);
  } else if (c.kind === 'craterMoon') {
    for (const cr of c.craters) {
      ctx.fillStyle = 'rgba(6, 10, 22, 0.28)';
      ctx.beginPath();
      ctx.arc(cr.x * pr, cr.y * pr, cr.r * pr, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(200, 225, 255, 0.14)';
      ctx.lineWidth = 1;
      ctx.stroke();
    }
  } else if (c.kind === 'magma') {
    ctx.strokeStyle = `rgba(255, 105, 35, ${0.28 + 0.14 * Math.sin(t * 3 + c.rot)})`;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(-pr * 0.5, -pr * 0.1);
    ctx.lineTo(-pr * 0.05, pr * 0.18);
    ctx.lineTo(pr * 0.48, -pr * 0.05);
    ctx.moveTo(-pr * 0.1, pr * 0.18);
    ctx.lineTo(pr * 0.22, pr * 0.62);
    ctx.stroke();
  }
  ctx.restore();

  ctx.strokeStyle = c.kind === 'magma' ? 'rgba(255, 155, 95, 0.34)' : 'rgba(145, 225, 255, 0.28)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(0, 0, pr, -Math.PI * 0.92, -Math.PI * 0.14);
  ctx.stroke();

  if (c.kind === 'ringed') {
    ctx.save();
    ctx.rotate(c.tilt);
    ctx.strokeStyle = c.hueShift === 1 ? 'rgba(255, 206, 130, 0.26)' : 'rgba(155, 220, 255, 0.26)';
    ctx.lineWidth = 4.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, pr * 2.05, pr * 0.42, 0, 0, Math.PI);
    ctx.stroke();
    ctx.strokeStyle = 'rgba(210, 150, 255, 0.16)';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.ellipse(0, 0, pr * 2.34, pr * 0.49, 0, 0, Math.PI);
    ctx.stroke();
    ctx.restore();
  }

  if (c.hasMoon) {
    const mx = Math.cos(c.moonPhase) * pr * 1.62;
    const my = Math.sin(c.moonPhase) * pr * 0.72 - pr * 0.45;
    ctx.fillStyle = 'rgba(195, 225, 255, 0.28)';
    ctx.beginPath();
    ctx.arc(mx, my, pr * 0.17, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawBackground(ctx) {
  const { arenaW: w, arenaH: h } = metrics;
  const t = game.time;
  const theme = getThemePalette();
  const sector = Math.floor(((game.run?.wave || 1) - 1) / 5) % 4;
  const sectorThemes = [
    ['rgba(0, 175, 255, 0.095)',  'rgba(176, 62, 255, 0.085)'],
    ['rgba(190, 55, 255, 0.095)', 'rgba(255, 46, 136, 0.085)'],
    ['rgba(255, 115, 35, 0.09)',  'rgba(255, 42, 85, 0.085)'],
    ['rgba(0, 235, 175, 0.09)',   'rgba(45, 140, 255, 0.085)']
  ];
  const [nebColA, nebColB] = meta.theme === 'solar'
    ? ['rgba(255, 165, 40, 0.1)', 'rgba(255, 70, 35, 0.085)']
    : meta.theme === 'arctic'
      ? ['rgba(120, 225, 255, 0.12)', 'rgba(70, 155, 255, 0.09)']
      : sectorThemes[sector];

  const bgGrad = ctx.createLinearGradient(0, 0, 0, h);
  bgGrad.addColorStop(0, theme.bgTop);
  bgGrad.addColorStop(0.5, theme.bgMid);
  bgGrad.addColorStop(1, theme.bgBot);
  ctx.fillStyle = bgGrad;
  ctx.fillRect(0, 0, w, h);

  const nebShiftA = ((game.spaceDist * 0.045) % 1.4) - 0.2;
  const nebShiftB = (((game.spaceDist * 0.032) + 0.65) % 1.4) - 0.2;

  const neb1 = ctx.createRadialGradient(w * 0.2, h * nebShiftA, 10, w * 0.2, h * nebShiftA, w * 0.68);
  neb1.addColorStop(0, nebColA);
  neb1.addColorStop(0.6, 'rgba(20, 60, 150, 0.03)');
  neb1.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = neb1;
  ctx.fillRect(0, 0, w, h);

  const neb2 = ctx.createRadialGradient(w * 0.82, h * nebShiftB, 12, w * 0.82, h * nebShiftB, w * 0.66);
  neb2.addColorStop(0, nebColB);
  neb2.addColorStop(0.6, 'rgba(130, 35, 140, 0.025)');
  neb2.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = neb2;
  ctx.fillRect(0, 0, w, h);

  for (const c of world.celestials) {
    drawCelestial(ctx, c, w, h);
  }

  const warp = game.warpBoost;
  for (const d of world.ambientDust) {
    const tw = 0.65 + 0.35 * Math.sin(t * (d.twinkle || 2) + (d.phase || 0));
    const sx = d.x * w;
    const sy = d.y * h;
    ctx.globalAlpha = d.a * tw;
    ctx.fillStyle = d.tint || '#a8eeff';

    if (warp > 0.08 && d.layer >= 1) {
      const streakLen = d.layer === 2 ? (10 + warp * 32) : (4 + warp * 14);
      ctx.strokeStyle = d.tint || '#a8eeff';
      ctx.lineWidth = d.r * 0.9;
      ctx.beginPath();
      ctx.moveTo(sx, sy - streakLen);
      ctx.lineTo(sx, sy);
      ctx.stroke();
    } else {
      ctx.beginPath();
      ctx.arc(sx, sy, d.r, 0, Math.PI * 2);
      ctx.fill();

      if (d.sparkle) {
        ctx.strokeStyle = d.tint || '#ffffff';
        ctx.lineWidth = 0.8;
        const len = d.r * 2.8;
        ctx.beginPath();
        ctx.moveTo(sx - len, sy);
        ctx.lineTo(sx + len, sy);
        ctx.moveTo(sx, sy - len);
        ctx.lineTo(sx, sy + len);
        ctx.stroke();
      }
    }
  }
  ctx.globalAlpha = 1;

  const step = 36;
  ctx.lineWidth = 1;
  ctx.strokeStyle = theme.grid;
  ctx.beginPath();
  for (let x = step; x < w; x += step) {
    ctx.moveTo(x, 0);
    ctx.lineTo(x, h);
  }
  for (let y = step; y < h; y += step) {
    ctx.moveTo(0, y);
    ctx.lineTo(w, y);
  }
  ctx.stroke();

  if (world.gridRipples.length > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const gr of world.gridRipples) {
      const alpha = clamp(gr.life / gr.maxLife, 0, 1);
      ctx.strokeStyle = gr.color;
      ctx.globalAlpha = alpha * 0.32;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(gr.x, gr.y, gr.r, 0, Math.PI * 2);
      ctx.stroke();

      // В ECO режиме пропускаем перебор узлов сетки ради 60 FPS
      if (!meta.lowPerf) {
        const minX = Math.max(step, Math.floor((gr.x - gr.r - 18) / step) * step);
        const maxX = Math.min(w - step, Math.ceil((gr.x + gr.r + 18) / step) * step);
        const minY = Math.max(step, Math.floor((gr.y - gr.r - 18) / step) * step);
        const maxY = Math.min(h - step, Math.ceil((gr.y + gr.r + 18) / step) * step);

        ctx.fillStyle = gr.color;
        for (let gx = minX; gx <= maxX; gx += step) {
          for (let gy = minY; gy <= maxY; gy += step) {
            const dist = Math.hypot(gx - gr.x, gy - gr.y);
            const ringDist = Math.abs(dist - gr.r);
            if (ringDist < 22) {
              ctx.globalAlpha = alpha * (1 - ringDist / 22) * 0.65;
              ctx.fillRect(gx - 1.5, gy - 1.5, 3, 3);
            }
          }
        }
      }
    }
    ctx.restore();
  }
}

/* =========================================================================
   2. DANGER LINE & SPLITTER PORTALS
   ========================================================================= */
function drawDangerLine(ctx) {
  const hasThreat = world.blocks.some(b => (b.row + b.rowSpan) >= GRID.ROWS - 1);
  const pulse = 0.5 + 0.5 * Math.sin(game.time * (hasThreat ? 10 : 3.2));
  const y = metrics.dangerY;

  ctx.save();
  if (hasThreat) {
    const warnGrad = ctx.createLinearGradient(0, y - 34, 0, y + 6);
    warnGrad.addColorStop(0, 'rgba(255, 42, 75, 0)');
    warnGrad.addColorStop(1, `rgba(255, 42, 75, ${0.15 + pulse * 0.16})`);
    ctx.fillStyle = warnGrad;
    ctx.fillRect(0, y - 34, metrics.arenaW, 40);
  }

  ctx.strokeStyle = hasThreat
    ? `rgba(255, 55, 90, ${0.65 + pulse * 0.35})`
    : `rgba(255, 65, 95, ${0.22 + pulse * 0.14})`;
  ctx.lineWidth = hasThreat ? 2 : 1.2;
  ctx.setLineDash([8, 6]);
  ctx.beginPath();
  ctx.moveTo(10, y);
  ctx.lineTo(metrics.arenaW - 10, y);
  ctx.stroke();
  ctx.setLineDash([]);

  const run = game.run;
  if (run && run.phase === 'rally' && run.rallyTimer > 0.2) {
    const frac = clamp(run.rallyTimer / run.pressureInterval, 0, 1);
    const barW = (metrics.arenaW - 20) * frac;
    ctx.fillStyle = frac > 0.75 ? '#ff2a4b' : '#ff8a24';
    ctx.globalAlpha = 0.75;
    ctx.fillRect(10, y - 1.5, barW, 3);
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}

function drawPortals(ctx) {
  for (const p of world.portals) {
    ctx.save();
    ctx.translate(p.x, p.y);

    const g = ctx.createRadialGradient(0, 0, 2, 0, 0, p.r * 1.45);
    g.addColorStop(0, 'rgba(218, 130, 255, 0.58)');
    g.addColorStop(0.6, 'rgba(145, 55, 255, 0.22)');
    g.addColorStop(1, 'rgba(145, 55, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, p.r * 1.45, 0, Math.PI * 2);
    ctx.fill();

    ctx.rotate(p.rot);
    ctx.strokeStyle = p.flash > 0 ? '#ffffff' : '#c76eff';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, p.r, 0, Math.PI * 1.45);
    ctx.stroke();

    ctx.rotate(-p.rot * 2.1);
    ctx.strokeStyle = '#00eeff';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(0, 0, p.r * 0.64, 0, Math.PI * 1.3);
    ctx.stroke();

    ctx.rotate(p.rot * 1.1);
    ctx.fillStyle = '#ffffff';
    ctx.font = '800 10px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('x2', 0, 0.5);

    for (let i = 0; i < p.uses; i++) {
      const a = (Math.PI * 2 * i) / 4;
      ctx.fillStyle = '#e8b3ff';
      ctx.beginPath();
      ctx.arc(Math.cos(a) * (p.r + 4), Math.sin(a) * (p.r + 4), 1.8, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }
}

/* =========================================================================
   3. CRYSTALLINE PRISM BLOCKS, ENEMY UNITS & SHIELD TETHERS
   ========================================================================= */
function drawBlock(ctx, b) {
  const pal = getBlockPalette(b);
  const hpFrac = clamp(b.hp / Math.max(1, b.maxHp), 0, 1);
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;

  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(b.scaleX, b.scaleY);

  const w = b.w;
  const h = b.h;
  const x = -w / 2;
  const y = -h / 2;
  const cut = b.type === 'boss' ? 13 : 7;

  if (!meta.lowPerf) {
    drawBeveledRect(ctx, x + 1, y + 3, w, h, cut);
    ctx.fillStyle = 'rgba(0, 0, 0, 0.48)';
    ctx.fill();

    if (b.type !== 'standard' || b.shielded) {
      ctx.shadowColor = b.flash > 0.2 ? '#ffffff' : b.shielded ? '#42bfff' : pal.rim;
      ctx.shadowBlur = b.type === 'boss' ? (b.phase2 ? 30 : 22) : b.type === 'vault' ? 16 : 12;
    }
  }

  drawBeveledRect(ctx, x, y, w, h, cut);
  const bodyGrad = ctx.createLinearGradient(x, y, x, y + h);
  bodyGrad.addColorStop(0, pal.top);
  bodyGrad.addColorStop(0.52, pal.mid);
  bodyGrad.addColorStop(1, pal.bot);
  ctx.fillStyle = bodyGrad;
  ctx.fill();
  if (!meta.lowPerf) ctx.shadowBlur = 0;

  ctx.save();
  ctx.clip();

  if (!meta.lowPerf) {
    const coreGlow = ctx.createRadialGradient(0, 0, 2, 0, 0, Math.max(w, h) * 0.65);
    coreGlow.addColorStop(0, pal.glow);
    coreGlow.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = coreGlow;
    ctx.fillRect(x, y, w, h);
  }

  const sheen = ctx.createLinearGradient(x, y, x, y + h * 0.48);
  sheen.addColorStop(0, 'rgba(255, 255, 255, 0.26)');
  sheen.addColorStop(0.55, 'rgba(255, 255, 255, 0.07)');
  sheen.addColorStop(1, 'rgba(255, 255, 255, 0)');
  ctx.fillStyle = sheen;
  ctx.fillRect(x, y, w, h * 0.48);

  ctx.fillStyle = 'rgba(0, 0, 0, 0.34)';
  ctx.fillRect(x, y + h - 6, w, 6);

  if (b.type === 'armored') {
    ctx.strokeStyle = 'rgba(235, 195, 255, 0.42)';
    ctx.lineWidth = 1.6;
    ctx.strokeRect(x + 4, y + 4, w - 8, h - 10);
    ctx.fillStyle = 'rgba(235, 195, 255, 0.7)';
    ctx.fillRect(x + 5, y + 5, 3, 3);
    ctx.fillRect(x + w - 8, y + 5, 3, 3);
    ctx.fillRect(x + 5, y + h - 11, 3, 3);
    ctx.fillRect(x + w - 8, y + h - 11, 3, 3);
  } else if (b.type === 'turret') {
    const ch = b.attackCharge || 0;
    ctx.fillStyle = `rgba(255, 50, 90, ${0.22 + ch * 0.55})`;
    ctx.fillRect(-5, y + h - 11, 10, 11);
    if (ch > 0.05) {
      ctx.strokeStyle = ch > 0.78 ? '#ffffff' : '#ff4268';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(0, 0, Math.min(w, h) * 0.38, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * ch);
      ctx.stroke();
    }
  } else if (b.type === 'shielder') {
    const pulse = 0.5 + 0.5 * Math.sin(game.time * 5);
    const rr = Math.min(w, h) * (0.34 + pulse * 0.04);
    ctx.strokeStyle = `rgba(110, 220, 255, ${0.55 + pulse * 0.35})`;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    for (let k = 0; k < 6; k++) {
      const a = (Math.PI / 3) * k - Math.PI / 6;
      const hx = Math.cos(a) * rr * 1.15;
      const hy = Math.sin(a) * rr;
      if (k === 0) ctx.moveTo(hx, hy);
      else ctx.lineTo(hx, hy);
    }
    ctx.closePath();
    ctx.stroke();
  } else if (b.type === 'vault') {
    const sweep = ((game.time * 1.2) % 2) - 0.5;
    ctx.fillStyle = 'rgba(255, 240, 160, 0.22)';
    ctx.beginPath();
    ctx.moveTo(x + w * sweep, y);
    ctx.lineTo(x + w * (sweep + 0.25), y);
    ctx.lineTo(x + w * (sweep + 0.05), y + h);
    ctx.lineTo(x + w * (sweep - 0.2), y + h);
    ctx.closePath();
    ctx.fill();
  } else if (b.type === 'bomb') {
    const pulse = 0.5 + 0.5 * Math.sin(game.time * 9);
    const rad = Math.min(w, h) * (0.31 + pulse * 0.05);
    ctx.strokeStyle = `rgba(255, 185, 70, ${0.5 + pulse * 0.45})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, -1, rad, 0, Math.PI * 2);
    ctx.stroke();
  } else if (b.type === 'prism') {
    const rx = Math.min(w, h) * 0.34;
    ctx.strokeStyle = 'rgba(130, 252, 255, 0.65)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.moveTo(0, -rx);
    ctx.lineTo(rx * 1.15, 0);
    ctx.lineTo(0, rx);
    ctx.lineTo(-rx * 1.15, 0);
    ctx.closePath();
    ctx.stroke();

    ctx.fillStyle = '#00f2ff';
    if (b.prismAxis === 'H' || b.prismAxis === 'X') {
      ctx.fillRect(x + 2, -2, 6, 4);
      ctx.fillRect(x + w - 8, -2, 6, 4);
    }
    if (b.prismAxis === 'V' || b.prismAxis === 'X') {
      ctx.fillRect(-2, y + 2, 4, 5);
      ctx.fillRect(-2, y + h - 9, 4, 5);
    }
  } else if (b.type === 'boss') {
    ctx.strokeStyle = b.phase2 ? 'rgba(255, 50, 90, 0.7)' : 'rgba(255, 90, 125, 0.38)';
    ctx.lineWidth = b.phase2 ? 2.2 : 1.6;
    ctx.strokeRect(x + 9, y + 9, w - 18, h - 20);

    ctx.fillStyle = b.phase2 ? 'rgba(255, 40, 80, 0.36)' : 'rgba(255, 56, 96, 0.22)';
    ctx.fillRect(x + 12, y + 14, 16, h - 30);
    ctx.fillRect(x + w - 28, y + 14, 16, h - 30);

    ctx.save();
    ctx.rotate(b.shieldAngle);
    ctx.strokeStyle = b.phase2 ? 'rgba(255, 90, 60, 0.92)' : 'rgba(255, 204, 51, 0.8)';
    ctx.lineWidth = b.phase2 ? 3.6 : 3;
    ctx.beginPath();
    ctx.arc(0, -2, Math.min(w, h) * 0.36, 0, Math.PI * 0.72);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(0, -2, Math.min(w, h) * 0.36, Math.PI, Math.PI * 1.72);
    ctx.stroke();
    ctx.restore();

    if (b.phase2 && b.attackCharge > 0.08) {
      ctx.fillStyle = `rgba(255, 65, 95, ${b.attackCharge * 0.65})`;
      ctx.fillRect(-24, y + h - 10, 48 * b.attackCharge, 5);
    }
  }

  const visibleCracks = hpFrac < 0.25 ? 4 : hpFrac < 0.5 ? 3 : hpFrac < 0.75 ? 2 : hpFrac < 0.9 ? 1 : 0;
  if (visibleCracks > 0) {
    for (let i = 0; i < visibleCracks && i < b.cracks.length; i++) {
      const pts = b.cracks[i];
      ctx.beginPath();
      ctx.moveTo(x + pts[0][0] * w, y + pts[0][1] * h);
      ctx.lineTo(x + pts[1][0] * w, y + pts[1][1] * h);
      ctx.lineTo(x + pts[2][0] * w, y + pts[2][1] * h);

      ctx.strokeStyle = pal.rim;
      ctx.lineWidth = 2.4;
      ctx.globalAlpha = 0.55;
      ctx.stroke();

      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.05;
      ctx.globalAlpha = 0.85;
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  if (b.shielded) {
    ctx.fillStyle = 'rgba(56, 182, 255, 0.16)';
    ctx.fillRect(x, y, w, h);
  }

  const barH = b.type === 'boss' ? 5 : 3.5;
  ctx.fillStyle = 'rgba(0, 0, 0, 0.55)';
  ctx.fillRect(x + 3, y + h - barH - 2, w - 6, barH);
  ctx.fillStyle = pal.rim;
  ctx.fillRect(x + 3, y + h - barH - 2, (w - 6) * hpFrac, barH);

  if (b.frozen) {
    ctx.fillStyle = 'rgba(130, 245, 255, 0.28)';
    ctx.fillRect(x, y, w, h);
  }
  if (b.burnTimer > 0) {
    ctx.fillStyle = `rgba(255, 115, 20, ${0.18 + 0.1 * Math.sin(game.time * 16)})`;
    ctx.fillRect(x, y, w, h);
  }
  if (b.flash > 0.01) {
    ctx.fillStyle = `rgba(255, 255, 255, ${b.flash * 0.62})`;
    ctx.fillRect(x, y, w, h);
  }

  ctx.restore();

  drawBeveledRect(ctx, x + 0.6, y + 0.6, w - 1.2, h - 1.2, cut);
  ctx.strokeStyle = b.flash > 0.35 ? '#ffffff' : b.burnTimer > 0 ? '#ff8b2b' : pal.rim;
  ctx.lineWidth = b.type === 'boss' ? 2.6 : b.type === 'armored' ? 2.1 : 1.7;
  ctx.stroke();

  if (b.shielded) {
    drawBeveledRect(ctx, x - 2, y - 2, w + 4, h + 4, cut + 1);
    ctx.strokeStyle = `rgba(66, 191, 255, ${0.55 + 0.3 * Math.sin(game.time * 6)})`;
    ctx.lineWidth = 1.6;
    ctx.stroke();
  }

  ctx.strokeStyle = 'rgba(255, 255, 255, 0.48)';
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(x + cut + 1, y + 1.2);
  ctx.lineTo(x + w - cut - 1, y + 1.2);
  ctx.stroke();

  if (b.type === 'turret') {
    ctx.fillStyle = '#3b0b18';
    ctx.strokeStyle = (b.attackCharge || 0) > 0.72 ? '#ffffff' : '#ff4268';
    ctx.lineWidth = 1.6;
    ctx.fillRect(-4, y + h - 1, 8, 6);
    ctx.strokeRect(-4, y + h - 1, 8, 6);
  }

  const fontSize = b.type === 'boss'
    ? Math.max(17, Math.min(23, h * 0.3))
    : Math.max(11.5, Math.min(15.5, h * 0.42));
  ctx.font = `800 ${fontSize}px Orbitron, sans-serif`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
  ctx.fillText(formatCompact(b.hp), 0, 1.5);
  ctx.fillStyle = pal.text;
  ctx.fillText(formatCompact(b.hp), 0, -0.5);

  if (b.type === 'vault') {
    ctx.font = '800 8.5px Orbitron, sans-serif';
    ctx.fillStyle = '#fff5b8';
    ctx.fillText(`${b.vaultTurns}T`, w * 0.3, -h * 0.28);
  } else if (b.frozen) {
    ctx.font = '700 8px Orbitron, sans-serif';
    ctx.fillStyle = '#b4fbff';
    ctx.fillText(tr('frozen'), 0, -h * 0.31);
  }

  ctx.restore();
}

function drawShieldTethers(ctx) {
  const shielders = world.blocks.filter(b => b.type === 'shielder' && b.hp > 0);
  if (shielders.length === 0) return;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const pulse = 0.35 + 0.25 * Math.sin(game.time * 7);
  ctx.strokeStyle = `rgba(66, 191, 255, ${pulse})`;
  ctx.lineWidth = 2.2;
  ctx.setLineDash([5, 4]);
  ctx.lineDashOffset = -game.time * 28;

  for (const s of shielders) {
    const sx = s.x + s.w / 2;
    const sy = s.y + s.h / 2;
    for (const b of world.blocks) {
      if (!b.shielded) continue;
      const colAdj = s.col >= b.col - 1 && s.col <= b.col + b.colSpan;
      const rowAdj = s.row >= b.row - 1 && s.row <= b.row + b.rowSpan;
      const sameRow = s.row >= b.row && s.row < b.row + b.rowSpan;
      const sameCol = s.col >= b.col && s.col < b.col + b.colSpan;
      if ((colAdj && sameRow) || (rowAdj && sameCol)) {
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(b.x + b.w / 2, b.y + b.h / 2);
        ctx.stroke();
      }
    }
  }
  ctx.setLineDash([]);
  ctx.restore();
}

/* =========================================================================
   4. AIM SIGHTLINE, DEFLECTOR PADDLE, TURRET & ORBITAL DRONE
   ========================================================================= */
function drawAimSight(ctx) {
  const run = game.run;
  if (!run || run.phase !== 'aim' || game.screenMode !== 'playing') return;

  const ox = run.turretX * metrics.arenaW;
  const oy = metrics.turretY - 8;
  const pts = computeAimRay(ox, oy, run.aimAngle);
  if (pts.length < 2) return;
  const accent = getThemePalette().accent;

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  ctx.strokeStyle = accent;
  ctx.globalAlpha = 0.8;
  ctx.lineWidth = 2.2;
  ctx.setLineDash([7, 6]);
  ctx.lineDashOffset = -game.time * 48;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  ctx.lineTo(pts[1].x, pts[1].y);
  ctx.stroke();

  if (pts.length >= 3) {
    ctx.strokeStyle = 'rgba(255, 46, 136, 0.65)';
    ctx.globalAlpha = 1;
    ctx.lineWidth = 1.8;
    ctx.beginPath();
    ctx.moveTo(pts[1].x, pts[1].y);
    ctx.lineTo(pts[2].x, pts[2].y);
    ctx.stroke();
  }
  ctx.setLineDash([]);
  ctx.globalAlpha = 1;

  const hit = pts[1];
  ctx.strokeStyle = hit.hitBlock ? '#ffcc33' : accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(hit.x, hit.y, 7 + Math.sin(game.time * 10) * 1.5, 0, Math.PI * 2);
  ctx.stroke();

  ctx.restore();
}

function drawPaddleAndDrone(ctx) {
  const run = game.run;
  if (!run) return;

  const px = run.paddleX * metrics.arenaW;
  const py = metrics.paddleY;
  const pw = getPaddleWidthPx();
  const ph = 13;
  const parryReady = run.parryCooldown <= 0;
  const parryFrac = 1 - clamp(run.parryCooldown / getParryCooldownMax(), 0, 1);
  const activeRally = run.phase === 'rally' || run.phase === 'firing';
  const isStunned = run.paddleStunTimer > 0;
  const themeAccent = getThemePalette().accent;

  ctx.save();
  ctx.translate(px, py);

  if (run.parryWindow > 0 || run.parryFlash > 0) {
    const a = Math.max(run.parryWindow / 0.32, run.parryFlash);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    ctx.strokeStyle = `rgba(255, 204, 51, ${a * 0.9})`;
    ctx.lineWidth = 3.5;
    ctx.beginPath();
    ctx.arc(0, 10, pw * 0.56, -Math.PI * 0.86, -Math.PI * 0.14);
    ctx.stroke();
    ctx.restore();
  }

  const accent = isStunned
    ? (Math.sin(game.time * 42) > 0 ? '#ff2a4b' : '#4a1424')
    : run.parryWindow > 0
      ? '#ffcc33'
      : (parryReady && activeRally)
        ? '#00f090'
        : themeAccent;

  if (!meta.lowPerf) {
    ctx.shadowColor = accent;
    ctx.shadowBlur = run.parryWindow > 0 ? 22 : activeRally ? 14 : 6;
  }

  drawBeveledRect(ctx, -pw / 2, -ph / 2, pw, ph, 5);
  const pGrad = ctx.createLinearGradient(0, -ph / 2, 0, ph / 2);
  pGrad.addColorStop(0, '#2a436e');
  pGrad.addColorStop(0.45, '#12203b');
  pGrad.addColorStop(1, '#081022');
  ctx.fillStyle = pGrad;
  ctx.fill();
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.8;
  ctx.stroke();
  if (!meta.lowPerf) ctx.shadowBlur = 0;

  const gaugeW = pw - 22;
  ctx.fillStyle = 'rgba(255, 255, 255, 0.1)';
  ctx.fillRect(-gaugeW / 2, -2, gaugeW, 4);
  ctx.fillStyle = accent;
  ctx.fillRect(-gaugeW / 2, -2, gaugeW * parryFrac, 4);

  ctx.fillStyle = accent;
  ctx.fillRect(-pw * 0.36 - 3, -ph / 2 - 2, 6, 3);
  ctx.fillRect(pw * 0.36 - 3, -ph / 2 - 2, 6, 3);

  if (run.wideTimer > 0) {
    ctx.strokeStyle = '#00f090';
    ctx.lineWidth = 2.2;
    ctx.beginPath();
    ctx.moveTo(-pw / 2 - 4, -ph / 2);
    ctx.lineTo(-pw / 2 - 4, ph / 2);
    ctx.moveTo(pw / 2 + 4, -ph / 2);
    ctx.lineTo(pw / 2 + 4, ph / 2);
    ctx.stroke();
  }

  if (run.blasterTimer > 0) {
    ctx.fillStyle = '#ff526b';
    if (!meta.lowPerf) {
      ctx.shadowColor = '#ff526b';
      ctx.shadowBlur = 10;
    }
    ctx.fillRect(-pw * 0.34 - 3, -ph / 2 - 8, 6, 8);
    ctx.fillRect(pw * 0.34 - 3, -ph / 2 - 8, 6, 8);
    if (!meta.lowPerf) ctx.shadowBlur = 0;
  }

  ctx.restore();

  if (perkStacks('drone') > 0) {
    const dx = px + Math.cos(run.droneAngle) * 34;
    const dy = py - 26 + Math.sin(run.droneAngle * 2) * 5;
    ctx.save();
    ctx.translate(dx, dy);
    if (!meta.lowPerf) {
      ctx.shadowColor = '#00f090';
      ctx.shadowBlur = 10;
    }
    ctx.fillStyle = '#0d2624';
    ctx.strokeStyle = '#00f090';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(0, -8);
    ctx.lineTo(8, 0);
    ctx.lineTo(0, 8);
    ctx.lineTo(-8, 0);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(0, 0, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawTurret(ctx) {
  const run = game.run;
  if (!run) return;

  const tx = run.turretX * metrics.arenaW;
  const ty = metrics.turretY;
  const isOC = run.overclockWaves > 0;
  const accent = isOC ? '#ffcc33' : getThemePalette().accent;

  ctx.save();
  ctx.translate(tx, ty);

  if (isOC) {
    ctx.strokeStyle = `rgba(255, 204, 51, ${0.4 + 0.3 * Math.sin(game.time * 8)})`;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 22, Math.PI, 0);
    ctx.stroke();
  }

  ctx.save();
  ctx.rotate((run.ultTimer > 0 ? run.ultAngle : run.aimAngle) + Math.PI / 2);
  ctx.fillStyle = '#152546';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.roundRect(-7, -20, 14, 18, 3);
  ctx.fill();
  ctx.stroke();

  ctx.fillStyle = accent;
  ctx.fillRect(-2, -18, 4, 10);
  ctx.restore();

  ctx.fillStyle = '#0d1933';
  ctx.strokeStyle = accent;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(0, 0, 14, Math.PI, 0);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  const remaining = run.phase === 'aim' ? getVolleyCount() : run.orbsToFire;
  if (remaining > 0) {
    ctx.font = '800 10px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.fillStyle = accent;
    ctx.fillText(`x${remaining}`, 0, 12);
  }

  ctx.restore();
}

/* =========================================================================
   5. PROJECTILES, CAPSULES, ENEMY BOLTS & VFX
   ========================================================================= */
function drawVortices(ctx) {
  if (world.vortices.length === 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  for (const v of world.vortices) {
    const a = clamp(v.life / v.maxLife, 0, 1);
    ctx.save();
    ctx.translate(v.x, v.y);
    ctx.rotate(v.rot);

    const g = ctx.createRadialGradient(0, 0, 4, 0, 0, v.r);
    g.addColorStop(0, `rgba(255, 255, 255, ${a * 0.7})`);
    g.addColorStop(0.28, `rgba(182, 77, 255, ${a * 0.45})`);
    g.addColorStop(1, 'rgba(0, 238, 255, 0)');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, v.r, 0, Math.PI * 2);
    ctx.fill();

    ctx.strokeStyle = `rgba(216, 130, 255, ${a * 0.8})`;
    ctx.lineWidth = 2;
    for (let k = 0; k < 3; k++) {
      ctx.rotate((Math.PI * 2) / 3);
      ctx.beginPath();
      ctx.arc(0, 0, v.r * 0.65, 0, Math.PI * 0.75);
      ctx.stroke();
    }
    ctx.restore();
  }
  ctx.restore();
}

function drawCapsulesAndBolts(ctx) {
  if (world.blasterBolts.length > 0) {
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const bolt of world.blasterBolts) {
      ctx.fillStyle = '#ff526b';
      ctx.fillRect(bolt.x - 2.5, bolt.y - 9, 5, 16);
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(bolt.x - 1, bolt.y - 7, 2, 12);
    }
    ctx.restore();
  }

  const metaMap = {
    split:   { col: '#d07dff', bg: '#2c104a', tag: 'x2' },
    blaster: { col: '#ff526b', bg: '#450d1e', tag: 'GUN' },
    wide:    { col: '#00f090', bg: '#083624', tag: 'WIDE' },
    slow:    { col: '#00eeff', bg: '#072d40', tag: 'SLOW' }
  };

  for (const c of world.capsules) {
    const m = metaMap[c.kind] || metaMap.split;
    const sc = 1 + 0.06 * Math.sin(c.pulse);

    ctx.save();
    ctx.translate(c.x, c.y);
    ctx.scale(sc, sc);

    if (!meta.lowPerf) {
      ctx.shadowColor = m.col;
      ctx.shadowBlur = 14;
    }
    ctx.fillStyle = m.bg;
    ctx.strokeStyle = m.col;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.roundRect(-20, -11, 40, 22, 11);
    ctx.fill();
    ctx.stroke();
    if (!meta.lowPerf) ctx.shadowBlur = 0;

    ctx.font = '900 9.5px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#ffffff';
    ctx.fillText(m.tag, 0, 0.5);
    ctx.restore();
  }
}

function drawEnemyBolts(ctx) {
  if (world.enemyBolts.length === 0) return;

  for (const bolt of world.enemyBolts) {
    if (bolt.hostile) {
      // Дымный багровый след
      if (bolt.trail.length > 1) {
        ctx.save();
        for (let i = 1; i < bolt.trail.length; i++) {
          const frac = i / bolt.trail.length;
          ctx.strokeStyle = `rgba(255, 24, 64, ${frac * 0.55})`;
          ctx.lineWidth = bolt.r * 1.15 * frac;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(bolt.trail[i - 1].x, bolt.trail[i - 1].y);
          ctx.lineTo(bolt.trail[i].x, bolt.trail[i].y);
          ctx.stroke();
        }
        ctx.restore();
      }

      const outerR = bolt.r * 1.75;
      const innerR = bolt.r * 0.68;
      const spin = game.time * 7.5 + bolt.x * 0.05;
      const pulse = 1 + 0.12 * Math.sin(game.time * 18);

      ctx.save();
      ctx.translate(bolt.x, bolt.y);

      // Внешнее пульсирующее кольцо угрозы
      ctx.strokeStyle = 'rgba(255, 60, 95, 0.88)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, outerR * 1.2 * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Вращающийся колючий 4-конечный шип
      ctx.rotate(spin);
      ctx.beginPath();
      for (let k = 0; k < 8; k++) {
        const ang = (Math.PI / 4) * k;
        const rad = k % 2 === 0 ? outerR : innerR;
        const px = Math.cos(ang) * rad;
        const py = Math.sin(ang) * rad;
        if (k === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();

      ctx.fillStyle = '#ff1744';
      ctx.fill();
      ctx.strokeStyle = '#ffffff';
      ctx.lineWidth = 1.6;
      ctx.stroke();

      // Контрастное тёмное ядро (моментально отличает стан от светящихся сфер)
      ctx.fillStyle = '#180208';
      ctx.beginPath();
      ctx.arc(0, 0, bolt.r * 0.48, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#ff8fa3';
      ctx.beginPath();
      ctx.arc(0, 0, bolt.r * 0.2, 0, Math.PI * 2);
      ctx.fill();

      ctx.restore();
    } else {
      // Отбитый Контр-Пари снаряд — яркий золотой заряд
      ctx.save();
      ctx.globalCompositeOperation = 'lighter';
      if (bolt.trail.length > 1) {
        for (let i = 1; i < bolt.trail.length; i++) {
          const frac = i / bolt.trail.length;
          ctx.strokeStyle = '#ffcc33';
          ctx.globalAlpha = frac * 0.7;
          ctx.lineWidth = bolt.r * 1.6 * frac;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(bolt.trail[i - 1].x, bolt.trail[i - 1].y);
          ctx.lineTo(bolt.trail[i].x, bolt.trail[i].y);
          ctx.stroke();
        }
        ctx.globalAlpha = 1;
      }

      const halo = ctx.createRadialGradient(bolt.x, bolt.y, 1, bolt.x, bolt.y, bolt.r * 2.8);
      halo.addColorStop(0, '#ffffff');
      halo.addColorStop(0.42, '#ffcc33');
      halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = halo;
      ctx.beginPath();
      ctx.arc(bolt.x, bolt.y, bolt.r * 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

function drawOrbsAndProjectiles(ctx) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  for (const o of world.orbs) {
    const tier = o.tier || 0;
    const isSupernova = tier >= 3 || o.hyperTimer > 0;
    const mainColor = isSupernova
      ? '#ffe066'
      : tier === 2
        ? '#ff7b1c'
        : tier === 1
          ? '#ff2e88'
          : o.ghost
            ? '#c270ff'
            : '#00eeff';

    if (o.trail.length > 1) {
      const step = meta.lowPerf ? 2 : 1;
      for (let i = step; i < o.trail.length; i += step) {
        const frac = i / o.trail.length;
        ctx.strokeStyle = mainColor;
        ctx.globalAlpha = frac * (isSupernova ? 0.72 : 0.55);
        ctx.lineWidth = o.r * (isSupernova ? 1.85 : 1.55) * frac;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(o.trail[i - step].x, o.trail[i - step].y);
        ctx.lineTo(o.trail[i].x, o.trail[i].y);
        ctx.stroke();
      }
      ctx.globalAlpha = 1;
    }

    const halo = ctx.createRadialGradient(o.x, o.y, 1, o.x, o.y, o.r * (isSupernova ? 3.1 : 2.5));
    halo.addColorStop(0, '#ffffff');
    halo.addColorStop(0.4, mainColor);
    halo.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = halo;
    ctx.beginPath();
    ctx.arc(o.x, o.y, o.r * (isSupernova ? 3.1 : 2.5), 0, Math.PI * 2);
    ctx.fill();

    if (isSupernova) {
      ctx.strokeStyle = '#fff7cc';
      ctx.lineWidth = 1.6;
      const fl = o.r * 2.1;
      ctx.beginPath();
      ctx.moveTo(o.x - fl, o.y);
      ctx.lineTo(o.x + fl, o.y);
      ctx.moveTo(o.x, o.y - fl);
      ctx.lineTo(o.x, o.y + fl);
      ctx.stroke();
    }

    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(o.x, o.y, o.r * 0.6, 0, Math.PI * 2);
    ctx.fill();
  }

  for (const m of world.missiles) {
    if (m.trail.length > 1) {
      ctx.strokeStyle = m.piercing ? 'rgba(255, 210, 60, 0.8)' : 'rgba(255, 130, 30, 0.7)';
      ctx.lineWidth = m.piercing ? 3.6 : 3;
      ctx.beginPath();
      ctx.moveTo(m.trail[0].x, m.trail[0].y);
      for (let i = 1; i < m.trail.length; i++) ctx.lineTo(m.trail[i].x, m.trail[i].y);
      ctx.stroke();
    }
    const ang = Math.atan2(m.vy, m.vx);
    ctx.save();
    ctx.translate(m.x, m.y);
    ctx.rotate(ang);
    ctx.fillStyle = m.piercing ? '#ffe88a' : '#fff1c9';
    ctx.beginPath();
    ctx.moveTo(8, 0);
    ctx.lineTo(-5, -3.5);
    ctx.lineTo(-3, 0);
    ctx.lineTo(-5, 3.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }

  for (const s of world.shrapnels) {
    ctx.fillStyle = s.napalm ? '#ff7b1c' : '#76ffff';
    ctx.save();
    ctx.translate(s.x, s.y);
    ctx.rotate(Math.atan2(s.vy, s.vx));
    ctx.fillRect(-6, -1.6, 12, 3.2);
    ctx.restore();
  }

  for (const p of world.pickups) {
    const col = p.kind === 'xp' ? '#00f090' : '#ffcc33';
    ctx.fillStyle = col;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.kind === 'xp' ? 3.5 : 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = '#ffffff';
    ctx.beginPath();
    ctx.arc(p.x, p.y, 1.5, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();
}

function drawBeamsAndParticles(ctx) {
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';

  for (const l of world.laserBeams) {
    const a = clamp(l.life / l.maxLife, 0, 1);
    ctx.strokeStyle = l.color;
    ctx.globalAlpha = a * 0.55;
    ctx.lineWidth = l.width * a;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(l.x1, l.y1);
    ctx.lineTo(l.x2, l.y2);
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.globalAlpha = a * 0.95;
    ctx.lineWidth = Math.max(1.5, l.width * 0.35 * a);
    ctx.stroke();
  }

  for (const arc of world.lightningArcs) {
    const a = clamp(arc.life / arc.maxLife, 0, 1);
    ctx.strokeStyle = arc.color;
    ctx.globalAlpha = a * 0.85;
    ctx.lineWidth = 3.2;
    ctx.beginPath();
    ctx.moveTo(arc.pts[0].x, arc.pts[0].y);
    for (let i = 1; i < arc.pts.length; i++) ctx.lineTo(arc.pts[i].x, arc.pts[i].y);
    ctx.stroke();

    ctx.strokeStyle = '#ffffff';
    ctx.lineWidth = 1.2;
    ctx.stroke();
  }

  for (const sw of world.shockwaves) {
    const a = clamp(sw.life / sw.maxLife, 0, 1);
    ctx.strokeStyle = sw.color;
    ctx.globalAlpha = a * 0.8;
    ctx.lineWidth = sw.width * a;
    ctx.beginPath();
    ctx.arc(sw.x, sw.y, sw.r, 0, Math.PI * 2);
    ctx.stroke();
  }

  if (game.run && game.run.ionSweep) {
    const sw = game.run.ionSweep;
    const grad = ctx.createLinearGradient(sw.x - sw.width, 0, sw.x + sw.width, 0);
    grad.addColorStop(0, 'rgba(0, 238, 255, 0)');
    grad.addColorStop(0.35, 'rgba(0, 238, 255, 0.55)');
    grad.addColorStop(0.5, 'rgba(255, 255, 255, 0.95)');
    grad.addColorStop(0.65, 'rgba(0, 238, 255, 0.55)');
    grad.addColorStop(1, 'rgba(0, 238, 255, 0)');
    ctx.globalAlpha = 1;
    ctx.fillStyle = grad;
    ctx.fillRect(sw.x - sw.width, 0, sw.width * 2, metrics.arenaH);
  }

  for (const sp of world.sparks) {
    const a = clamp(sp.life / sp.maxLife, 0, 1);
    ctx.globalAlpha = a;
    ctx.fillStyle = sp.color;
    ctx.beginPath();
    ctx.arc(sp.x, sp.y, sp.size * a, 0, Math.PI * 2);
    ctx.fill();
  }

  ctx.restore();

  for (const d of world.debris) {
    const a = clamp(d.life / d.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.translate(d.x, d.y);
    ctx.rotate(d.rot);
    ctx.fillStyle = d.color;
    ctx.fillRect(-d.size / 2, -d.size / 2, d.size, d.size * 0.65);
    ctx.restore();
  }

  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  for (const ft of world.floatTexts) {
    const a = clamp(ft.life / ft.maxLife, 0, 1);
    ctx.save();
    ctx.globalAlpha = a;
    ctx.font = `800 ${ft.size}px Orbitron, sans-serif`;
    ctx.fillStyle = 'rgba(0, 0, 0, 0.72)';
    ctx.fillText(ft.text, ft.x + 1, ft.y + 1.5);
    ctx.fillStyle = ft.color;
    ctx.fillText(ft.text, ft.x, ft.y);
    ctx.restore();
  }

  if (game.run && game.run.banner) {
    const bn = game.run.banner;
    const t = clamp(bn.life / bn.maxLife, 0, 1);
    const alpha = t < 0.2 ? t / 0.2 : t > 0.85 ? (1 - t) / 0.15 : 1;
    const cy = metrics.arenaH * 0.42;

    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.fillStyle = 'rgba(5, 10, 24, 0.82)';
    ctx.fillRect(0, cy - 26, metrics.arenaW, 52);
    ctx.strokeStyle = bn.color;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(0, cy - 26);
    ctx.lineTo(metrics.arenaW, cy - 26);
    ctx.moveTo(0, cy + 26);
    ctx.lineTo(metrics.arenaW, cy + 26);
    ctx.stroke();

    ctx.font = '900 18px Orbitron, sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    if (!meta.lowPerf) {
      ctx.shadowColor = bn.color;
      ctx.shadowBlur = 14;
    }
    ctx.fillStyle = bn.color;
    ctx.fillText(bn.text, metrics.arenaW / 2, cy);
    ctx.restore();
  }
}

/* =========================================================================
   6. PRISM BEAM ULTIMATE & MAIN RENDER ENTRYPOINT
   ========================================================================= */
function drawUltBeam(ctx) {
  const run = game.run;
  if (!run || run.ultTimer <= 0) return;

  const ox = run.turretX * metrics.arenaW;
  const oy = metrics.turretY - 12;
  const len = Math.hypot(metrics.arenaW, metrics.arenaH) * 1.15;
  const ex = ox + Math.cos(run.ultAngle) * len;
  const ey = oy + Math.sin(run.ultAngle) * len;
  const fade = run.ultTimer < 0.35 ? run.ultTimer / 0.35 : 1;
  const pulse = 1 + 0.14 * Math.sin(game.time * 36);

  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  ctx.lineCap = 'round';

  ctx.strokeStyle = `rgba(255, 46, 136, ${0.42 * fade})`;
  ctx.lineWidth = 46 * pulse * fade;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  ctx.strokeStyle = `rgba(255, 204, 51, ${0.65 * fade})`;
  ctx.lineWidth = 24 * pulse * fade;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  ctx.strokeStyle = `rgba(0, 238, 255, ${0.85 * fade})`;
  ctx.lineWidth = 14 * fade;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  ctx.strokeStyle = `rgba(255, 255, 255, ${0.98 * fade})`;
  ctx.lineWidth = 7.5 * fade;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ex, ey);
  ctx.stroke();

  const muzzle = ctx.createRadialGradient(ox, oy, 2, ox, oy, 40 * pulse * fade);
  muzzle.addColorStop(0, `rgba(255, 255, 255, ${fade})`);
  muzzle.addColorStop(0.45, `rgba(255, 204, 51, ${0.7 * fade})`);
  muzzle.addColorStop(1, 'rgba(255, 46, 136, 0)');
  ctx.fillStyle = muzzle;
  ctx.beginPath();
  ctx.arc(ox, oy, 40 * pulse * fade, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

export function renderArena(ctx) {
  ctx.save();

  if (game.shakeMag > 0.1) {
    const sx = (Math.random() - 0.5) * game.shakeMag;
    const sy = (Math.random() - 0.5) * game.shakeMag;
    ctx.translate(sx, sy);
  }

  drawBackground(ctx);
  drawDangerLine(ctx);
  drawVortices(ctx);
  drawPortals(ctx);

  for (const b of world.blocks) {
    drawBlock(ctx, b);
  }
  drawShieldTethers(ctx);

  drawAimSight(ctx);
  drawCapsulesAndBolts(ctx);
  drawEnemyBolts(ctx);
  drawOrbsAndProjectiles(ctx);
  drawUltBeam(ctx);
  drawPaddleAndDrone(ctx);
  drawTurret(ctx);
  drawBeamsAndParticles(ctx);

  if (game.run && game.run.slowTimer > 0) {
    ctx.strokeStyle = `rgba(0, 238, 255, ${0.35 + 0.2 * Math.sin(game.time * 8)})`;
    ctx.lineWidth = 6;
    ctx.strokeRect(3, 3, metrics.arenaW - 6, metrics.arenaH - 6);
  }

  ctx.restore();
}