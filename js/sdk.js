import { SAVE_KEY } from './config.js';

const LEADERBOARD_ID = 'prism_best_wave';
// Когда создашь блок Rewarded Video в Adsgram (для Telegram), впиши сюда его ID, например '12345':
const ADSGRAM_BLOCK_ID = '';

let pauseHandler = () => {};
let translateFn = (k) => k;

function loadScriptOnce(src) {
  return new Promise((resolve) => {
    if (document.querySelector(`script[src="${src}"]`)) {
      resolve(true);
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    s.onload = () => resolve(true);
    s.onerror = () => resolve(false);
    document.head.appendChild(s);
  });
}

function detectPlatform() {
  const qs = location.search || '';
  const hash = location.hash || '';
  const host = location.hostname || '';
  const ref = document.referrer || '';

  if (
    qs.includes('vk_app_id=') ||
    qs.includes('vk_platform=') ||
    qs.includes('api_url=') ||
    ref.includes('vk.com') ||
    ref.includes('vk.ru') ||
    ref.includes('ok.ru')
  ) {
    return 'vk';
  }
  if (
    hash.includes('tgWebAppData=') ||
    hash.includes('tgWebAppPlatform=') ||
    qs.includes('tgWebAppStartParam=') ||
    !!window.TelegramWebviewProxy
  ) {
    return 'tg';
  }
  if (host.includes('yandex') || host.includes('playhop') || !!window.YaGames) {
    return 'yandex';
  }
  return 'web';
}

export const YandexSDK = {
  platform: 'web', // 'vk' | 'tg' | 'yandex' | 'web'
  ysdk: null,
  player: null,
  lb: null,
  vkBridge: null,
  tgApp: null,
  adsgramCtrl: null,
  isAdActive: false,
  cloudSaveTimer: null,
  lastInterstitialAt: 0,

  bind({ onPause, tr }) {
    if (onPause) pauseHandler = onPause;
    if (tr) translateFn = tr;
  },

  isLiveEnv() {
    return this.platform !== 'web';
  },

  async init() {
    this.platform = detectPlatform();

    // 1. VK GAMES / OK (VK Bridge)
    if (this.platform === 'vk') {
      await loadScriptOnce('https://cdn.jsdelivr.net/npm/@vkontakte/vk-bridge@2.15.12/dist/browser.min.js');
      if (window.vkBridge) {
        this.vkBridge = window.vkBridge;
        try {
          await this.vkBridge.send('VKWebAppInit');
        } catch {}

        // Автопауза звука и игры при сворачивании приложения ВК
        this.vkBridge.subscribe((e) => {
          const type = e?.detail?.type;
          if (type === 'VKWebAppViewHide') pauseHandler(true);
          if (type === 'VKWebAppViewRestore' && !this.isAdActive) pauseHandler(false);
        });

        // Прогрев рекламных блоков ВК
        try { this.vkBridge.send('VKWebAppCheckNativeAds', { ad_format: 'reward' }).catch(() => {}); } catch {}
        try { this.vkBridge.send('VKWebAppCheckNativeAds', { ad_format: 'interstitial' }).catch(() => {}); } catch {}
      }
      return;
    }

    // 2. TELEGRAM MINI APP (+ Adsgram)
    if (this.platform === 'tg') {
      await loadScriptOnce('https://telegram.org/js/telegram-web-app.js');
      if (window.Telegram?.WebApp) {
        this.tgApp = window.Telegram.WebApp;
        try {
          this.tgApp.ready();
          this.tgApp.expand();
          if (typeof this.tgApp.disableVerticalSwipes === 'function') {
            this.tgApp.disableVerticalSwipes();
          }
          if (typeof this.tgApp.setHeaderColor === 'function') {
            this.tgApp.setHeaderColor('#050811');
          }
          if (typeof this.tgApp.setBackgroundColor === 'function') {
            this.tgApp.setBackgroundColor('#050811');
          }
        } catch {}
      }

      if (ADSGRAM_BLOCK_ID) {
        await loadScriptOnce('https://sad.adsgram.ai/js/sad.min.js');
        if (window.Adsgram && typeof window.Adsgram.init === 'function') {
          try {
            this.adsgramCtrl = window.Adsgram.init({ blockId: String(ADSGRAM_BLOCK_ID) });
          } catch {}
        }
      }
      return;
    }

    // 3. YANDEX GAMES
    if (this.platform === 'yandex') {
      if (!window.YaGames) await loadScriptOnce('/sdk.js');
      try {
        if (window.YaGames && typeof window.YaGames.init === 'function') {
          this.ysdk = await window.YaGames.init();
          try { this.player = await this.ysdk.getPlayer({ scopes: false }); } catch {}
          try { this.lb = await this.ysdk.getLeaderboards(); } catch {}
        }
      } catch {
        this.ysdk = null;
      }
    }
  },

  detectLang() {
    try {
      if (this.platform === 'vk') {
        const params = new URLSearchParams(location.search);
        const vkLang = params.get('vk_language') || 'ru';
        return vkLang.toLowerCase().startsWith('ru') ? 'ru' : 'en';
      }
      if (this.platform === 'tg') {
        const tgLang = this.tgApp?.initDataUnsafe?.user?.language_code || navigator.language || 'ru';
        return tgLang.toLowerCase().startsWith('ru') ? 'ru' : 'en';
      }
      const code = this.ysdk?.environment?.i18n?.lang || navigator.language || 'ru';
      return code.toLowerCase().startsWith('ru') ? 'ru' : 'en';
    } catch {
      return 'ru';
    }
  },

  ready() {
    try { this.ysdk?.features?.LoadingAPI?.ready(); } catch {}
  },

  gameplayStart() {
    try { this.ysdk?.features?.GameplayAPI?.start(); } catch {}
  },

  gameplayStop() {
    try { this.ysdk?.features?.GameplayAPI?.stop(); } catch {}
  },

  save(data) {
    const serialized = JSON.stringify(data);
    try { localStorage.setItem(SAVE_KEY, serialized); } catch {}

    clearTimeout(this.cloudSaveTimer);
    this.cloudSaveTimer = setTimeout(() => {
      if (this.vkBridge) {
        this.vkBridge.send('VKWebAppStorageSet', { key: SAVE_KEY, value: serialized }).catch(() => {});
      } else if (this.tgApp?.CloudStorage) {
        try { this.tgApp.CloudStorage.setItem(SAVE_KEY, serialized); } catch {}
      } else if (this.player && typeof this.player.setData === 'function') {
        try { this.player.setData({ save: data }, true).catch(() => {}); } catch {}
      }
    }, 1500);
  },

  load() {
    try {
      const s = localStorage.getItem(SAVE_KEY);
      return s ? JSON.parse(s) : null;
    } catch {
      return null;
    }
  },

  async loadCloud() {
    if (this.vkBridge) {
      try {
        const res = await this.vkBridge.send('VKWebAppStorageGet', { keys: [SAVE_KEY] });
        const raw = res?.keys?.[0]?.value;
        return raw ? JSON.parse(raw) : null;
      } catch {
        return null;
      }
    }
    if (this.tgApp?.CloudStorage) {
      return new Promise((resolve) => {
        try {
          this.tgApp.CloudStorage.getItem(SAVE_KEY, (err, val) => {
            if (err || !val) { resolve(null); return; }
            try { resolve(JSON.parse(val)); } catch { resolve(null); }
          });
        } catch {
          resolve(null);
        }
      });
    }
    if (this.player && typeof this.player.getData === 'function') {
      try {
        const res = await this.player.getData(['save']);
        return res && res.save ? res.save : null;
      } catch {
        return null;
      }
    }
    return null;
  },

  async submitScore(bestWave) {
    if (!this.lb || typeof this.lb.setLeaderboardScore !== 'function') return;
    try {
      const isAuth = this.player && typeof this.player.getMode === 'function'
        ? this.player.getMode() !== 'lite'
        : true;
      if (!isAuth) return;
      await this.lb.setLeaderboardScore(LEADERBOARD_ID, Math.max(1, Math.floor(bestWave)));
    } catch {}
  },

  async fetchLeaderboard(localBestWave) {
    if (this.lb && typeof this.lb.getLeaderboardEntries === 'function') {
      try {
        let res;
        try {
          res = await this.lb.getLeaderboardEntries(LEADERBOARD_ID, {
            quantityTop: 10, includeUser: true, quantityAround: 2
          });
        } catch {
          res = await this.lb.getLeaderboardEntries(LEADERBOARD_ID, {
            quantityTop: 10, includeUser: false
          });
        }
        const userRank = res?.userRank || 0;
        const entries = (res?.entries || []).map(e => ({
          rank: e.rank,
          name: e.player?.publicName || translateFn('lbAnon'),
          score: e.score,
          isMe: userRank > 0 && e.rank === userRank
        }));
        return { live: true, entries };
      } catch {}
    }

    const preview = [
      { rank: 1, name: 'VANGUARD-01', score: Math.max(32, localBestWave + 14), isMe: false },
      { rank: 2, name: 'NOVA_PILOT', score: Math.max(24, localBestWave + 8), isMe: false },
      { rank: 3, name: 'CYBER_ACE', score: Math.max(17, localBestWave + 3), isMe: false },
      { rank: 4, name: translateFn('lbYou'), score: Math.max(1, localBestWave), isMe: true }
    ].sort((a, b) => b.score - a.score);
    preview.forEach((row, idx) => { row.rank = idx + 1; });
    return { live: false, entries: preview };
  },

  showInterstitial(onDone) {
    if (this.isAdActive) return;
    const now = performance.now();
    if (now - this.lastInterstitialAt < 65000) {
      if (onDone) onDone();
      return;
    }

    // VK Bridge Interstitial
    if (this.vkBridge) {
      this.isAdActive = true;
      this.lastInterstitialAt = now;
      pauseHandler(true);
      this.vkBridge.send('VKWebAppShowNativeAds', { ad_format: 'interstitial' })
        .catch(() => {})
        .finally(() => {
          this.isAdActive = false;
          pauseHandler(false);
          if (onDone) onDone();
        });
      return;
    }

    // Yandex Interstitial
    if (this.ysdk?.adv?.showFullscreenAdv) {
      this.isAdActive = true;
      this.lastInterstitialAt = now;
      pauseHandler(true);
      this.gameplayStop();
      this.ysdk.adv.showFullscreenAdv({
        callbacks: {
          onClose: () => {
            this.isAdActive = false;
            pauseHandler(false);
            if (onDone) onDone();
          },
          onError: () => {
            this.isAdActive = false;
            pauseHandler(false);
            if (onDone) onDone();
          }
        }
      });
      return;
    }

    if (onDone) onDone();
  },

  showRewarded({ onReward }) {
    if (this.isAdActive) return;

    // 1. VK Bridge Rewarded Video
    if (this.vkBridge) {
      this.isAdActive = true;
      pauseHandler(true);
      this.vkBridge.send('VKWebAppShowNativeAds', { ad_format: 'reward' })
        .then((res) => {
          if (res && res.result && onReward) onReward();
        })
        .catch(() => {})
        .finally(() => {
          this.isAdActive = false;
          pauseHandler(false);
        });
      return;
    }

    // 2. Telegram Adsgram Rewarded Video
    if (this.adsgramCtrl) {
      this.isAdActive = true;
      pauseHandler(true);
      this.adsgramCtrl.show()
        .then((res) => {
          if (res && res.done && onReward) onReward();
        })
        .catch(() => {})
        .finally(() => {
          this.isAdActive = false;
          pauseHandler(false);
        });
      return;
    }

    // 3. Yandex Rewarded Video
    if (this.ysdk?.adv?.showRewardedVideo) {
      this.isAdActive = true;
      pauseHandler(true);
      this.gameplayStop();
      let rewarded = false;
      this.ysdk.adv.showRewardedVideo({
        callbacks: {
          onOpen: () => {},
          onRewarded: () => { rewarded = true; },
          onClose: () => {
            this.isAdActive = false;
            pauseHandler(false);
            this.gameplayStart();
            if (rewarded && onReward) onReward();
          },
          onError: () => {
            this.isAdActive = false;
            pauseHandler(false);
            this.gameplayStart();
          }
        }
      });
    }
  }
};