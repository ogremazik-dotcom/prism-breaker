import { ICONS, PERK_POOL, MYTHIC_POOL, ARMORY_CFG } from './config.js';
import { AudioFX } from './audio.js';
import { YandexSDK } from './sdk.js';
import {
  clamp,
  meta,
  THEMES,
  getThemePalette,
  game,
  metrics,
  world,
  tr,
  loadMeta,
  saveMeta,
  getArmoryCost,
  setSystemPause,
  resetWorld,
  createFreshRun,
  initAmbientDust,
  computeArenaMetrics,
  getVolleyCount,
  getStyleRank
} from './state.js';
import {
  registerCombatHooks,
  setupInitialBoard,
  triggerKineticParry,
  fireVolley,
  recallAllOrbs,
  activateIonCannon,
  activateOverclock,
  activateRevive,
  activateUlt
} from './combat.js';
import { stepSimulation } from './physics.js';
import { renderArena } from './renderer.js';

const canvas = document.getElementById('game-canvas');
const ctx = canvas.getContext('2d', { alpha: false });
const arenaFrame = document.getElementById('arena-frame');

const THEME_ORDER = ['cyber', 'solar', 'arctic'];
const keysHeld = { left: false, right: false };
let modalReturnMode = 'title';
let tutorialReturnToPause = false;
let currentDraftChoices = [];

function isPauseModalOpen() {
  return document.getElementById('modal-armory').classList.contains('open')
      || document.getElementById('modal-stats').classList.contains('open')
      || document.getElementById('modal-pause').classList.contains('open')
      || document.getElementById('modal-tutorial').classList.contains('open');
}

function updatePauseButtonVisibility() {
  const btn = document.getElementById('btn-pause');
  btn.style.display = game.screenMode === 'playing' ? 'inline-flex' : 'none';
}

/* =========================================================================
   1. THEMES, PERFORMANCE MODE & LOCALIZATION
   ========================================================================= */
function applyThemeAndPerf() {
  const themeKey = THEMES[meta.theme] ? meta.theme : 'cyber';
  const pal = getThemePalette();

  document.body.dataset.theme = themeKey;
  document.getElementById('lbl-theme-short').textContent = pal.code;
  const dot = document.getElementById('theme-dot');
  dot.style.background = pal.accent;
  dot.style.boxShadow = `0 0 8px ${pal.accent}`;

  document.body.classList.toggle('perf-low', !!meta.lowPerf);
  document.getElementById('btn-perf').textContent = meta.lowPerf ? tr('perfEco') : tr('perfHigh');
}

function renderTutorialList() {
  const steps = tr('tutSteps') || [];
  document.getElementById('tut-list').innerHTML = steps.map(([num, cls, title, desc]) => `
    <div class="tut-step ${cls}">
      <div class="tut-badge">${num}</div>
      <div>
        <div class="tut-step-title">${title}</div>
        <div class="tut-step-desc">${desc}</div>
      </div>
    </div>
  `).join('');
}

function applyStaticLocalization() {
  document.documentElement.lang = meta.lang;
  document.getElementById('btn-lang').textContent = meta.lang.toUpperCase();
  document.getElementById('lbl-stats-top').textContent = tr('statsShort');
  document.getElementById('lbl-armory-top').textContent = tr('armoryShort');
  document.getElementById('lbl-style-rank').textContent = tr('styleRank');
  document.getElementById('lbl-active-mods').textContent = tr('activeMods');
  document.getElementById('lbl-tactical').textContent = tr('tactical');
  document.getElementById('lbl-ult-title').textContent = tr('ultTitle');
  document.getElementById('lbl-ion-title').textContent = tr('ionTitle');
  document.getElementById('lbl-ion-sub').textContent = tr('ionSub');
  document.getElementById('lbl-oc-title').textContent = tr('ocTitle');
  document.getElementById('lbl-recall').textContent = tr('recall');
  document.getElementById('lbl-combat-guide').textContent = tr('combatGuide');
  document.getElementById('mob-ion-lbl').textContent = tr('mobIon');
  document.getElementById('mob-oc-lbl').textContent = tr('mobOc');
  document.getElementById('mob-recall-lbl').textContent = tr('recall');

  document.getElementById('title-eyebrow').textContent = tr('titleEyebrow');
  document.getElementById('title-tagline').textContent = tr('titleTagline');
  document.getElementById('lbl-best-wave').textContent = tr('bestWave');
  document.getElementById('lbl-title-credits').textContent = tr('credits');
  document.getElementById('lbl-play').textContent = tr('play');
  document.getElementById('lbl-title-armory').textContent = tr('armoryShort');
  document.getElementById('lbl-title-stats').textContent = tr('titleStats');

  document.getElementById('pause-kicker').textContent = tr('pauseKicker');
  document.getElementById('pause-title').textContent = tr('pauseTitle');
  document.getElementById('lbl-pause-resume').textContent = tr('pauseResume');
  document.getElementById('lbl-pause-tutorial').textContent = tr('pauseTutorial');
  document.getElementById('lbl-pause-restart').textContent = tr('pauseRestart');
  document.getElementById('lbl-pause-menu').textContent = tr('pauseMenu');

  document.getElementById('tut-modal-title').textContent = tr('tutTitle');
  document.getElementById('lbl-tut-start').textContent = tr('tutStart');
  renderTutorialList();

  document.getElementById('draft-kicker').textContent = tr('draftKicker');
  document.getElementById('draft-title').textContent = tr('draftTitle');
  document.getElementById('lbl-draft-reroll').textContent = tr('draftReroll');

  document.getElementById('armory-modal-title').textContent = tr('armoryTitle');
  document.getElementById('armory-sub-hint').textContent = tr('armoryHint');

  document.getElementById('stats-modal-title').textContent = tr('statsTitle');
  document.getElementById('tab-stats-personal').textContent = tr('tabPersonal');
  document.getElementById('tab-stats-global').textContent = tr('tabGlobal');

  document.getElementById('go-kicker').textContent = tr('goKicker');
  document.getElementById('go-title').textContent = tr('goTitle');
  document.getElementById('go-lbl-wave').textContent = tr('goWave');
  document.getElementById('go-lbl-blocks').textContent = tr('goBlocks');
  document.getElementById('go-lbl-combo').textContent = tr('goCombo');
  document.getElementById('go-lbl-credits').textContent = tr('goCredits');
  document.getElementById('go-lbl-revive').textContent = tr('goRevive');
  document.getElementById('go-lbl-armory').textContent = tr('armoryShort');
  document.getElementById('go-lbl-retry').textContent = tr('goRetry');

  const legend = document.getElementById('controls-legend');
  legend.innerHTML = tr('guideLines')
    .map(([k, text]) => `<div class="legend-item"><span class="legend-key">${k}</span><span>${text}</span></div>`)
    .join('');

  applyThemeAndPerf();
  updateMuteButton();
  updateTitleStats();
  updateHud();
  updateActionButtons();
  renderPerksSidebar();
  if (document.getElementById('modal-armory').classList.contains('open')) renderArmoryList();
  if (document.getElementById('modal-stats').classList.contains('open')) {
    renderPersonalStats();
    renderGlobalLeaderboard();
  }
  if (document.getElementById('modal-draft').classList.contains('open')) renderDraftCards(currentDraftChoices);
}

function updateMuteButton() {
  const btn = document.getElementById('btn-mute');
  btn.innerHTML = meta.muted ? ICONS.soundOff : ICONS.soundOn;
  btn.classList.toggle('muted', meta.muted);
}

function updateTitleStats() {
  document.getElementById('val-best-wave').textContent = String(meta.bestWave).padStart(2, '0');
  document.getElementById('val-title-credits').textContent = meta.credits.toLocaleString();
}

function updateUltUI() {
  const run = game.run;
  const pct = run ? Math.floor(run.ultCharge) : 0;
  const active = !!(run && run.ultTimer > 0);
  const ready = !!(run && run.ultCharge >= 100 && !active);
  const fillWidth = active ? `${((run.ultTimer / 3.6) * 100).toFixed(1)}%` : `${pct}%`;

  const btnUlt = document.getElementById('btn-ult');
  const mobUlt = document.getElementById('mob-ult');
  btnUlt.disabled = !ready;
  mobUlt.disabled = !ready;
  btnUlt.classList.toggle('ult-ready', ready || active);
  mobUlt.classList.toggle('ult-ready', ready || active);

  document.getElementById('ult-btn-fill').style.width = fillWidth;
  document.getElementById('mob-ult-fill').style.width = fillWidth;

  if (active) {
    document.getElementById('lbl-ult-sub').textContent = tr('ultActive');
    document.getElementById('lbl-ult-badge').textContent = `${run.ultTimer.toFixed(1)}s`;
    document.getElementById('mob-ult-lbl').textContent = `${tr('ultActive')} ${run.ultTimer.toFixed(1)}s`;
  } else if (ready) {
    document.getElementById('lbl-ult-sub').textContent = tr('ultReady');
    document.getElementById('lbl-ult-badge').textContent = '100%';
    document.getElementById('mob-ult-lbl').textContent = tr('ultMobReady');
  } else {
    document.getElementById('lbl-ult-sub').textContent = `${tr('ultChargeSub')} ${pct}%`;
    document.getElementById('lbl-ult-badge').textContent = `${pct}%`;
    document.getElementById('mob-ult-lbl').textContent = `${tr('ultMobPrefix')} ${pct}%`;
  }
}

function updateHud() {
  const run = game.run;
  const waveNum = run ? run.wave : 1;
  document.getElementById('hud-wave').textContent = `${tr('wave')} ${String(waveNum).padStart(2, '0')}`;
  document.getElementById('hud-credits').textContent = meta.credits.toLocaleString();

  const maxShields = run ? run.maxShields : 2 + meta.armory.shields;
  const curShields = run ? run.shields : maxShields;
  const strip = document.getElementById('hud-shields');
  if (strip.childElementCount !== maxShields) {
    strip.innerHTML = '';
    for (let i = 0; i < maxShields; i++) {
      const pip = document.createElement('span');
      pip.className = 'shield-pip';
      pip.innerHTML = ICONS.shield;
      strip.appendChild(pip);
    }
  }
  for (let i = 0; i < maxShields; i++) {
    strip.children[i].classList.toggle('broken', i >= curShields);
  }

  const lvl = run ? run.level : 1;
  const xp = run ? run.xp : 0;
  const xpNeed = run ? run.xpNeed : 95;
  document.getElementById('hud-lvl-label').innerHTML = `${tr('level')} <span class="xp-level-val" id="hud-lvl">${lvl}</span>`;
  document.getElementById('hud-xp-text').textContent = `${xp} / ${xpNeed}`;
  document.getElementById('hud-xp-fill').style.width = `${clamp((xp / Math.max(1, xpNeed)) * 100, 0, 100).toFixed(1)}%`;

  const combo = run ? run.combo : 0;
  const rank = getStyleRank(combo);
  const emb = document.getElementById('rank-emblem');
  emb.className = `rank-emblem rank-${rank.cls}`;
  emb.textContent = rank.code === 'OVERDRIVE' ? 'OVR' : rank.code;

  document.getElementById('lbl-orbs-count').textContent = `${getVolleyCount()} ${tr('orbsUnit')}`;
  document.getElementById('rank-combo').textContent = `${combo} ${tr('hitsUnit')}`;
  document.getElementById('rank-bonus').textContent = `+${Math.round(rank.creditBonus * 100)}% CR`;
  const prog = clamp((combo - rank.prev) / Math.max(1, rank.next - rank.prev), 0, 1);
  document.getElementById('rank-bar-fill').style.width = `${(prog * 100).toFixed(1)}%`;

  const mobBadge = document.getElementById('mobile-rank-badge');
  mobBadge.textContent = `${rank.code === 'OVERDRIVE' ? 'OVR' : rank.code} // ${combo}`;
  mobBadge.style.color = rank.color;

  updateUltUI();
  updatePauseButtonVisibility();

  const pill = document.getElementById('arena-phase-pill');
  const bossActive = world.blocks.some(b => b.type === 'boss');
  if (!run || game.screenMode !== 'playing' || (bossActive && run.ultTimer <= 0)) {
    pill.style.opacity = '0';
  } else {
    pill.style.opacity = '1';
    if (run.ultTimer > 0) {
      pill.textContent = tr('phaseUlt');
      pill.classList.add('parry-hot');
    } else if (run.phase === 'aim') {
      pill.textContent = tr('phaseAim');
      pill.classList.remove('parry-hot');
    } else if (run.parryCooldown <= 0) {
      pill.textContent = tr('phaseParryReady');
      pill.classList.add('parry-hot');
    } else {
      pill.textContent = tr('phaseRally');
      pill.classList.remove('parry-hot');
    }
  }
}

function updateBossHud() {
  const hud = document.getElementById('boss-hud');
  const boss = world.blocks.find(b => b.type === 'boss');
  if (!boss) {
    hud.classList.remove('visible');
    return;
  }
  hud.classList.add('visible');
  const roman = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X'][Math.min(9, (boss.bossTier || 1) - 1)];
  document.getElementById('boss-name-label').textContent = `${tr('bossName')} MK-${roman}`;
  document.getElementById('boss-hp-label').textContent = `${Math.max(0, boss.hp)} / ${boss.maxHp}`;
  document.getElementById('boss-bar-fill').style.width = `${clamp((boss.hp / boss.maxHp) * 100, 0, 100).toFixed(1)}%`;
}

function updateActionButtons() {
  const run = game.run;
  const inRally = !!(run && (run.phase === 'firing' || run.phase === 'rally'));

  document.getElementById('btn-recall').disabled = !inRally;
  document.getElementById('mob-recall').disabled = !inRally;

  const isFast = !!(run && run.speedMult > 1);
  document.getElementById('btn-speed').classList.toggle('active', isFast);
  document.getElementById('mob-speed').classList.toggle('active', isFast);
  document.getElementById('lbl-speed').textContent = isFast ? tr('speed2') : tr('speed1');
  document.getElementById('mob-speed-lbl').textContent = isFast ? 'x2' : 'x1';

  const ocWaves = run ? run.overclockWaves : 0;
  document.getElementById('btn-overclock').classList.toggle('active-buff', ocWaves > 0);
  document.getElementById('lbl-oc-sub').textContent = ocWaves > 0 ? `${tr('ocActive')} ${ocWaves}` : tr('ocSub');
  document.getElementById('lbl-oc-badge').textContent = ocWaves > 0 ? `x2 (${ocWaves})` : 'AD';

  updateUltUI();
}

function renderPerksSidebar() {
  const list = document.getElementById('perks-list');
  const run = game.run;
  const entries = run ? Object.entries(run.perks) : [];
  const totalStacks = entries.reduce((acc, [, v]) => acc + v, 0);
  document.getElementById('lbl-mods-count').textContent = String(totalStacks);

  if (entries.length === 0) {
    list.innerHTML = `<div class="perk-empty">${tr('noMods')}</div>`;
    return;
  }

  const allConfigs = [...MYTHIC_POOL, ...PERK_POOL];
  const dict = tr('perks');
  list.innerHTML = entries
    .sort(([idA], [idB]) => {
      const isMA = MYTHIC_POOL.some(m => m.id === idA) ? 0 : 1;
      const isMB = MYTHIC_POOL.some(m => m.id === idB) ? 0 : 1;
      return isMA - isMB;
    })
    .map(([id, count]) => {
      const cfg = allConfigs.find(p => p.id === id);
      const rarity = cfg ? cfg.rarity : 'common';
      return `
        <div class="perk-row rarity-${rarity}">
          <div class="perk-row-icon">${ICONS[id] || ''}</div>
          <div class="perk-row-name">${dict[id].name}</div>
          <div class="perk-row-stack">${rarity === 'mythic' ? 'MAX' : `x${count}`}</div>
        </div>
      `;
    })
    .join('');
}

/* =========================================================================
   2. ROGUELIKE 3-CARD DRAFT + MYTHIC SYNERGIES + AD REROLL
   ========================================================================= */
function rollDraftChoices() {
  const run = game.run;
  const picked = [];

  const unlockedMythics = MYTHIC_POOL.filter(m =>
    !(run.perks[m.id] > 0) && m.req.every(r => (run.perks[r] || 0) > 0)
  );
  if (unlockedMythics.length > 0) {
    const chosenMythic = unlockedMythics[Math.floor(Math.random() * unlockedMythics.length)];
    picked.push(chosenMythic);
  }

  const weights = { common: 50, rare: 32, epic: 18, legendary: 10 };
  const pool = PERK_POOL.filter(p => (run.perks[p.id] || 0) < p.maxStack);

  while (picked.length < 3 && pool.length > 0) {
    const totalW = pool.reduce((s, p) => s + (weights[p.rarity] || 15), 0);
    let r = Math.random() * totalW;
    let idx = 0;
    for (let i = 0; i < pool.length; i++) {
      r -= weights[pool[i].rarity] || 15;
      if (r <= 0) { idx = i; break; }
    }
    picked.push(pool.splice(idx, 1)[0]);
  }
  return picked;
}

function renderDraftCards(choices) {
  const grid = document.getElementById('draft-cards-grid');
  const dict = tr('perks');
  const rarities = tr('rarities');
  const run = game.run;

  grid.innerHTML = '';
  for (const p of choices) {
    const cur = run ? (run.perks[p.id] || 0) : 0;
    const isMythic = p.rarity === 'mythic';
    const synergyHtml = isMythic && p.req
      ? `<div class="draft-synergy-hint">${tr('synergyTag')} ${p.req.map(id => dict[id].name).join(' + ')}</div>`
      : '';

    const card = document.createElement('button');
    card.className = `draft-card rarity-${p.rarity}`;
    card.innerHTML = `
      <div class="draft-icon-wrap">${ICONS[p.id] || ''}</div>
      <div class="draft-card-body">
        <span class="draft-rarity-tag">${rarities[p.rarity]}</span>
        <div class="draft-card-name">${dict[p.id].name}</div>
        ${synergyHtml}
        <div class="draft-card-desc">${dict[p.id].desc}</div>
        <div class="draft-card-level">${isMythic ? 'EVOLUTION // MAX' : `${tr('lvlShort')} ${cur} → ${cur + 1} / ${p.maxStack}`}</div>
      </div>
    `;
    card.addEventListener('click', () => selectDraftPerk(p.id));
    grid.appendChild(card);
  }
}

function openDraftModal() {
  const run = game.run;
  if (!run || run.pendingDrafts <= 0) return;

  currentDraftChoices = rollDraftChoices();
  if (currentDraftChoices.length === 0) {
    run.pendingDrafts = 0;
    return;
  }

  game.screenMode = 'draft';
  AudioFX.levelUp();
  renderDraftCards(currentDraftChoices);
  document.getElementById('modal-draft').classList.add('open');
  updateHud();
}

function selectDraftPerk(id) {
  const run = game.run;
  if (!run) return;
  const isMythic = MYTHIC_POOL.some(m => m.id === id);
  if (isMythic) {
    AudioFX.ultStart();
    if (!meta.stats.mythics.includes(id)) {
      meta.stats.mythics.push(id);
      saveMeta();
    }
  } else {
    AudioFX.uiClick();
  }

  run.perks[id] = (run.perks[id] || 0) + 1;
  run.pendingDrafts = Math.max(0, run.pendingDrafts - 1);
  renderPerksSidebar();
  updateHud();

  if (run.pendingDrafts > 0) {
    openDraftModal();
  } else {
    document.getElementById('modal-draft').classList.remove('open');
    game.screenMode = 'playing';
    game.lastFrameTs = performance.now();
    updatePauseButtonVisibility();
  }
}

function rerollDraftCards() {
  if (game.screenMode !== 'draft') return;
  YandexSDK.showRewarded({
    rewardLabel: tr('adRewardReroll'),
    onReward: () => {
      AudioFX.levelUp();
      currentDraftChoices = rollDraftChoices();
      renderDraftCards(currentDraftChoices);
    }
  });
}

/* =========================================================================
   3. PAUSE, TUTORIAL, ARMORY, PERSONAL STATS & GLOBAL LEADERBOARD
   ========================================================================= */
function openPause() {
  if (game.screenMode !== 'playing') return;
  if (document.getElementById('modal-pause').classList.contains('open')) return;
  AudioFX.uiClick();
  document.getElementById('modal-armory').classList.remove('open');
  document.getElementById('modal-stats').classList.remove('open');
  document.getElementById('modal-tutorial').classList.remove('open');
  modalReturnMode = 'playing';
  setSystemPause(true);
  YandexSDK.gameplayStop();
  document.getElementById('modal-pause').classList.add('open');
}

function closePause() {
  AudioFX.uiClick();
  document.getElementById('modal-pause').classList.remove('open');
  if (game.screenMode === 'playing' && !isPauseModalOpen()) {
    setSystemPause(false);
    YandexSDK.gameplayStart();
  }
}

function openTutorial(fromPause = false) {
  tutorialReturnToPause = fromPause;
  if (fromPause) {
    document.getElementById('modal-pause').classList.remove('open');
  } else if (game.screenMode === 'playing' && !game.systemPaused) {
    modalReturnMode = 'playing';
    setSystemPause(true);
    YandexSDK.gameplayStop();
  }
  renderTutorialList();
  document.getElementById('modal-tutorial').classList.add('open');
}

function closeTutorial() {
  AudioFX.uiClick();
  document.getElementById('modal-tutorial').classList.remove('open');
  if (!meta.tutorialSeen) {
    meta.tutorialSeen = true;
    saveMeta();
  }

  if (tutorialReturnToPause) {
    tutorialReturnToPause = false;
    document.getElementById('modal-pause').classList.add('open');
    return;
  }

  if (game.screenMode === 'playing' && !isPauseModalOpen()) {
    setSystemPause(false);
    YandexSDK.gameplayStart();
  }
}

function returnToMainMenu() {
  AudioFX.uiClick();
  document.getElementById('modal-pause').classList.remove('open');
  document.getElementById('modal-tutorial').classList.remove('open');
  document.getElementById('modal-armory').classList.remove('open');
  document.getElementById('modal-stats').classList.remove('open');
  document.getElementById('modal-draft').classList.remove('open');
  document.getElementById('modal-gameover').classList.remove('open');

  saveMeta();
  game.screenMode = 'title';
  setSystemPause(false);
  YandexSDK.gameplayStop();
  document.getElementById('overlay-title').classList.add('open');
  updateTitleStats();
  updateHud();
}

function renderArmoryList() {
  document.getElementById('armory-credits-val').textContent = `${meta.credits.toLocaleString()} CR`;
  const list = document.getElementById('armory-list');
  const dict = tr('armory');
  list.innerHTML = '';

  for (const cfg of ARMORY_CFG) {
    const lvl = meta.armory[cfg.id] || 0;
    const isMax = lvl >= cfg.maxLvl;
    const cost = getArmoryCost(cfg);
    const canBuy = !isMax && meta.credits >= cost;

    const item = document.createElement('div');
    item.className = 'armory-item';
    item.innerHTML = `
      <div class="armory-info">
        <div class="armory-icon">${ICONS[cfg.icon] || ''}</div>
        <div>
          <div class="armory-name">${dict[cfg.id].name} <span class="accent-cyan">${tr('lvlShort')}${lvl}/${cfg.maxLvl}</span></div>
          <div class="armory-desc">${dict[cfg.id].desc}</div>
        </div>
      </div>
      <button class="armory-buy-btn ${isMax ? 'maxed' : canBuy ? 'can-buy' : ''}" ${!canBuy ? 'disabled' : ''}>
        <span>${isMax ? tr('maxed') : `${cost.toLocaleString()} CR`}</span>
      </button>
    `;

    const buyBtn = item.querySelector('button');
    if (canBuy) {
      buyBtn.addEventListener('click', () => {
        meta.credits -= cost;
        meta.armory[cfg.id] = lvl + 1;
        if (cfg.id === 'shields' && game.run) {
          game.run.maxShields++;
          game.run.shields++;
        }
        saveMeta();
        AudioFX.levelUp();
        renderArmoryList();
        updateTitleStats();
        updateHud();
      });
    }
    list.appendChild(item);
  }
}

function renderPersonalStats() {
  const s = meta.stats;
  const rows = [
    [tr('statBestWave'), String(meta.bestWave).padStart(2, '0'), 'accent-cyan'],
    [tr('statRuns'), s.runs.toLocaleString(), ''],
    [tr('statBlocks'), s.blocks.toLocaleString(), ''],
    [tr('statBosses'), s.bosses.toLocaleString(), 'accent-crimson'],
    [tr('statMaxCombo'), s.maxCombo.toLocaleString(), 'accent-magenta'],
    [tr('statParries'), s.parries.toLocaleString(), 'accent-gold'],
    [tr('statUlts'), s.ults.toLocaleString(), 'accent-magenta'],
    [tr('statCredits'), s.totalCredits.toLocaleString(), 'accent-gold'],
    [tr('statMythics'), `${s.mythics.length} / ${MYTHIC_POOL.length}`, 'accent-gold']
  ];

  document.getElementById('stats-grid').innerHTML = rows.map(([lbl, val, cls]) => `
    <div class="stats-card">
      <div class="stats-card-lbl">${lbl}</div>
      <div class="stats-card-val ${cls}">${val}</div>
    </div>
  `).join('');
}

async function renderGlobalLeaderboard() {
  const statusEl = document.getElementById('lb-status');
  const listEl = document.getElementById('lb-list');
  statusEl.textContent = '...';
  listEl.innerHTML = '';

  const res = await YandexSDK.fetchLeaderboard(meta.bestWave);
  statusEl.textContent = res.live ? tr('lbLiveHint') : tr('lbLocalHint');

  listEl.innerHTML = res.entries.map(row => `
    <div class="lb-row ${row.isMe ? 'is-me' : ''} ${row.rank <= 3 ? `top-${row.rank}` : ''}">
      <div class="lb-rank">#${row.rank}</div>
      <div class="lb-name">${row.name}</div>
      <div class="lb-score">${tr('lbWaveUnit')} ${row.score}</div>
    </div>
  `).join('');
}

function switchStatsTab(tab) {
  const isPersonal = tab === 'personal';
  document.getElementById('tab-stats-personal').classList.toggle('active', isPersonal);
  document.getElementById('tab-stats-global').classList.toggle('active', !isPersonal);
  document.getElementById('stats-personal-pane').classList.toggle('active', isPersonal);
  document.getElementById('stats-global-pane').classList.toggle('active', !isPersonal);
  if (isPersonal) renderPersonalStats();
  else renderGlobalLeaderboard();
}

function openArmory() {
  if (document.getElementById('modal-armory').classList.contains('open')) return;
  if (game.screenMode === 'draft') return;
  document.getElementById('modal-stats').classList.remove('open');
  document.getElementById('modal-pause').classList.remove('open');
  AudioFX.uiClick();

  if (!game.systemPaused && game.screenMode === 'playing') {
    modalReturnMode = 'playing';
    setSystemPause(true);
    YandexSDK.gameplayStop();
  } else if (game.screenMode !== 'playing') {
    modalReturnMode = game.screenMode;
  }

  renderArmoryList();
  document.getElementById('modal-armory').classList.add('open');
}

function closeArmory() {
  AudioFX.uiClick();
  document.getElementById('modal-armory').classList.remove('open');
  if (modalReturnMode === 'playing' && !isPauseModalOpen()) {
    setSystemPause(false);
    YandexSDK.gameplayStart();
  }
}

function openStats() {
  if (document.getElementById('modal-stats').classList.contains('open')) return;
  if (game.screenMode === 'draft') return;
  document.getElementById('modal-armory').classList.remove('open');
  document.getElementById('modal-pause').classList.remove('open');
  AudioFX.uiClick();

  if (!game.systemPaused && game.screenMode === 'playing') {
    modalReturnMode = 'playing';
    setSystemPause(true);
    YandexSDK.gameplayStop();
  } else if (game.screenMode !== 'playing') {
    modalReturnMode = game.screenMode;
  }

  switchStatsTab('personal');
  document.getElementById('modal-stats').classList.add('open');
}

function closeStats() {
  AudioFX.uiClick();
  document.getElementById('modal-stats').classList.remove('open');
  if (modalReturnMode === 'playing' && !isPauseModalOpen()) {
    setSystemPause(false);
    YandexSDK.gameplayStart();
  }
}

function triggerGameOver() {
  const run = game.run;
  if (!run) return;
  game.screenMode = 'gameover';
  saveMeta();
  YandexSDK.submitScore(meta.bestWave);
  AudioFX.explode(true);
  YandexSDK.gameplayStop();

  document.getElementById('go-val-wave').textContent = String(run.wave);
  document.getElementById('go-val-blocks').textContent = String(run.blocksBroken);
  document.getElementById('go-val-combo').textContent = String(run.maxCombo);
  document.getElementById('go-val-credits').textContent = `+${run.runCredits.toLocaleString()}`;

  const reviveBtn = document.getElementById('btn-go-revive');
  reviveBtn.disabled = run.reviveUsed;
  reviveBtn.style.display = run.reviveUsed ? 'none' : 'inline-flex';

  document.getElementById('modal-gameover').classList.add('open');
  updateTitleStats();
  updatePauseButtonVisibility();
}

function startNewRun() {
  AudioFX.boot();
  AudioFX.uiClick();
  document.getElementById('overlay-title').classList.remove('open');
  document.getElementById('modal-gameover').classList.remove('open');
  document.getElementById('modal-draft').classList.remove('open');
  document.getElementById('modal-armory').classList.remove('open');
  document.getElementById('modal-stats').classList.remove('open');
  document.getElementById('modal-pause').classList.remove('open');
  document.getElementById('modal-tutorial').classList.remove('open');

  meta.stats.runs++;
  saveMeta();

  resetWorld();
  game.run = createFreshRun();
  game.screenMode = 'playing';
  setupInitialBoard();
  renderPerksSidebar();
  updateHud();
  updateBossHud();
  updateActionButtons();
  game.lastFrameTs = performance.now();

  if (!meta.tutorialSeen) {
    openTutorial(false);
  } else {
    setSystemPause(false);
    YandexSDK.gameplayStart();
  }
}

/* =========================================================================
   4. POINTER, TOUCH & KEYBOARD INPUTS
   ========================================================================= */
function getCanvasCoords(e) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((e.clientX - rect.left) / rect.width) * metrics.arenaW,
    y: ((e.clientY - rect.top) / rect.height) * metrics.arenaH
  };
}

function computeTurretAngle(x, y) {
  const run = game.run;
  const tx = run.turretX * metrics.arenaW;
  const ty = metrics.turretY - 10;
  const ang = Math.atan2(y - ty, x - tx);
  if (ang > 0) return x < tx ? -Math.PI + 0.16 : -0.16;
  return clamp(ang, -Math.PI + 0.16, -0.16);
}

function bindInputs() {
  canvas.addEventListener('contextmenu', (e) => e.preventDefault());

  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    AudioFX.boot();
    const run = game.run;
    if (!run || game.screenMode !== 'playing' || game.systemPaused) return;

    const pt = getCanvasCoords(e);
    if (run.ultTimer > 0) {
      run.ultAngle = computeTurretAngle(pt.x, pt.y);
    }

    if (run.phase === 'aim') {
      run.isPointerAiming = true;
      run.aimAngle = computeTurretAngle(pt.x, pt.y);
    } else if (run.phase === 'rally' || run.phase === 'firing') {
      run.paddleTargetX = pt.x / metrics.arenaW;
      triggerKineticParry();
    }
  });

  window.addEventListener('pointermove', (e) => {
    const run = game.run;
    if (!run || game.screenMode !== 'playing' || game.systemPaused) return;

    const pt = getCanvasCoords(e);
    if (run.ultTimer > 0) {
      run.ultAngle = computeTurretAngle(pt.x, pt.y);
    }

    if (run.phase === 'aim') {
      if (e.pointerType === 'mouse' || run.isPointerAiming) {
        run.aimAngle = computeTurretAngle(pt.x, pt.y);
      }
    } else if (run.phase === 'rally' || run.phase === 'firing') {
      run.paddleTargetX = clamp(pt.x / metrics.arenaW, 0.04, 0.96);
    }
  });

  window.addEventListener('pointerup', () => {
    const run = game.run;
    if (!run || game.screenMode !== 'playing' || game.systemPaused) return;
    if (run.phase === 'aim' && run.isPointerAiming) {
      run.isPointerAiming = false;
      fireVolley();
    }
  });

  window.addEventListener('keydown', (e) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') keysHeld.left = true;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') keysHeld.right = true;

    if (e.code === 'Escape' || e.code === 'KeyP') {
      if (document.getElementById('modal-tutorial').classList.contains('open')) {
        closeTutorial();
        return;
      }
      if (document.getElementById('modal-pause').classList.contains('open')) {
        closePause();
        return;
      }
      if (document.getElementById('modal-armory').classList.contains('open')) {
        closeArmory();
        return;
      }
      if (document.getElementById('modal-stats').classList.contains('open')) {
        closeStats();
        return;
      }
      if (game.screenMode === 'playing' && !YandexSDK.isAdActive) {
        openPause();
        return;
      }
    }

    const run = game.run;
    if (!run || game.screenMode !== 'playing' || game.systemPaused) return;

    if (e.code === 'Space') {
      e.preventDefault();
      if (run.phase === 'aim') fireVolley();
      else triggerKineticParry();
    } else if (e.code === 'KeyE') {
      activateUlt();
    } else if (e.code === 'KeyR') {
      recallAllOrbs();
    } else if (e.code === 'KeyF') {
      toggleSpeed();
    }
  });

  window.addEventListener('keyup', (e) => {
    if (e.code === 'ArrowLeft' || e.code === 'KeyA') keysHeld.left = false;
    if (e.code === 'ArrowRight' || e.code === 'KeyD') keysHeld.right = false;
  });
}

function toggleSpeed() {
  const run = game.run;
  if (!run || game.systemPaused) return;
  AudioFX.uiClick();
  run.speedMult = run.speedMult === 1 ? 2 : 1;
  updateActionButtons();
}

function bindButtons() {
  document.getElementById('btn-play').addEventListener('click', startNewRun);
  document.getElementById('btn-title-armory').addEventListener('click', openArmory);
  document.getElementById('btn-title-stats').addEventListener('click', openStats);
  document.getElementById('btn-pause').addEventListener('click', openPause);
  document.getElementById('btn-armory-top').addEventListener('click', openArmory);
  document.getElementById('btn-stats-top').addEventListener('click', openStats);
  document.getElementById('btn-close-armory').addEventListener('click', closeArmory);
  document.getElementById('btn-close-stats').addEventListener('click', closeStats);

  document.getElementById('btn-pause-resume').addEventListener('click', closePause);
  document.getElementById('btn-pause-tutorial').addEventListener('click', () => {
    AudioFX.uiClick();
    openTutorial(true);
  });
  document.getElementById('btn-pause-restart').addEventListener('click', startNewRun);
  document.getElementById('btn-pause-menu').addEventListener('click', returnToMainMenu);

  document.getElementById('btn-close-tutorial').addEventListener('click', closeTutorial);
  document.getElementById('btn-tut-start').addEventListener('click', closeTutorial);

  document.getElementById('tab-stats-personal').addEventListener('click', () => {
    AudioFX.uiClick();
    switchStatsTab('personal');
  });
  document.getElementById('tab-stats-global').addEventListener('click', () => {
    AudioFX.uiClick();
    switchStatsTab('global');
  });

  document.getElementById('btn-theme').addEventListener('click', () => {
    AudioFX.uiClick();
    const idx = THEME_ORDER.indexOf(meta.theme);
    meta.theme = THEME_ORDER[(idx + 1) % THEME_ORDER.length];
    saveMeta();
    applyThemeAndPerf();
  });

  document.getElementById('btn-perf').addEventListener('click', () => {
    AudioFX.uiClick();
    meta.lowPerf = !meta.lowPerf;
    saveMeta();
    applyThemeAndPerf();
    initAmbientDust();
    computeArenaMetrics(canvas, ctx, arenaFrame);
  });

  document.getElementById('btn-lang').addEventListener('click', () => {
    AudioFX.uiClick();
    meta.lang = meta.lang === 'ru' ? 'en' : 'ru';
    saveMeta();
    applyStaticLocalization();
  });

  document.getElementById('btn-mute').addEventListener('click', () => {
    meta.muted = !meta.muted;
    AudioFX.setMuted(meta.muted);
    saveMeta();
    updateMuteButton();
    if (!meta.muted) AudioFX.uiClick();
  });

  document.getElementById('btn-ult').addEventListener('click', activateUlt);
  document.getElementById('mob-ult').addEventListener('click', activateUlt);

  document.getElementById('btn-ion').addEventListener('click', activateIonCannon);
  document.getElementById('mob-ion').addEventListener('click', activateIonCannon);

  document.getElementById('btn-overclock').addEventListener('click', activateOverclock);
  document.getElementById('mob-overclock').addEventListener('click', activateOverclock);

  document.getElementById('btn-speed').addEventListener('click', toggleSpeed);
  document.getElementById('mob-speed').addEventListener('click', toggleSpeed);

  document.getElementById('btn-recall').addEventListener('click', recallAllOrbs);
  document.getElementById('mob-recall').addEventListener('click', recallAllOrbs);

  document.getElementById('btn-draft-reroll').addEventListener('click', rerollDraftCards);

  document.getElementById('btn-go-revive').addEventListener('click', activateRevive);
  document.getElementById('btn-go-armory').addEventListener('click', openArmory);
  document.getElementById('btn-go-retry').addEventListener('click', () => {
    YandexSDK.showInterstitial(() => startNewRun());
  });
}

/* =========================================================================
   5. MAIN LOOP & BOOTSTRAP
   ========================================================================= */
function mainLoop(ts) {
  requestAnimationFrame(mainLoop);

  if (game.systemPaused) return;

  const rawDt = Math.min(0.05, Math.max(0.001, (ts - game.lastFrameTs) / 1000));
  game.lastFrameTs = ts;

  if (game.run && game.screenMode === 'playing') {
    const dir = (keysHeld.right ? 1 : 0) - (keysHeld.left ? 1 : 0);
    if (dir !== 0) {
      if (game.run.ultTimer > 0) {
        game.run.ultAngle = clamp(game.run.ultAngle + dir * rawDt * 1.6, -Math.PI + 0.16, -0.16);
      }
      if (game.run.phase === 'aim') {
        game.run.aimAngle = clamp(game.run.aimAngle + dir * rawDt * 1.4, -Math.PI + 0.16, -0.16);
      } else {
        game.run.paddleTargetX = clamp(game.run.paddleTargetX + dir * rawDt * 1.15, 0.05, 0.95);
      }
    }
  }

  stepSimulation(rawDt);
  renderArena(ctx);

  if (game.screenMode === 'playing') {
    updateHud();
  }
}

async function boot() {
  YandexSDK.bind({ onPause: setSystemPause, tr });
  await YandexSDK.init();
  await loadMeta();

  registerCombatHooks({
    onHudUpdate: updateHud,
    onBossHudUpdate: updateBossHud,
    onActionsUpdate: updateActionButtons,
    onOpenDraft: openDraftModal,
    onGameOver: triggerGameOver
  });

  applyThemeAndPerf();
  initAmbientDust();
  computeArenaMetrics(canvas, ctx, arenaFrame);

  game.run = createFreshRun();
  setupInitialBoard();

  applyStaticLocalization();
  bindInputs();
  bindButtons();

  window.addEventListener('resize', () => computeArenaMetrics(canvas, ctx, arenaFrame));

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) {
      setSystemPause(true);
    } else if (!YandexSDK.isAdActive && !isPauseModalOpen()) {
      setSystemPause(false);
    }
  });

  game.lastFrameTs = performance.now();
  YandexSDK.ready();
  requestAnimationFrame(mainLoop);
}

boot();