/* Ads SDK (AdMob). Plain script, no bundler.
   Talks to the native AdMob plugin through Capacitor's bridge (window.Capacitor, injected by the Android shell).
   In a normal browser every call is a harmless no-op, so the game still runs on desktop.

   Settings (ids, testing, timings) live in sdk/ads.config.js, loaded before this file. Edit that file, not this one.

   Usage:
     Ads.init();                                  // call at app start. Safe to call again: it only retries if the first try failed.
                                                  // Shows the consent form if needed, then the banner.
     await Ads.interstitial();                    // game decides when; no automatic frequency or cooldown
     if (Ads.rewardReady()) { if (await Ads.rewarded()) giveReward(); }
     await Ads.nativeScreen();                    // the native ads listed in the config, one after another

   Ads.init({ ... }) accepts the same keys as ads.config.js and overrides them.

   Native ads need the native-ad-screen library (folder native-ad-screen/, installed in game-core).

   Banner placement, size and margin come from config. The SDK exposes --ad-top / --ad-bottom (CSS px).
   Make your layout leave the configured edge free. Each format has its own Enabled switch. */
const Ads = (() => {
  const cap = window.Capacitor;
  const native = !!(cap && cap.isNativePlatform && cap.isNativePlatform() && cap.nativePromise && cap.addListener);
  const call = (method, options) => cap.nativePromise('AdMob', method, options || {});
  // native-ad-screen library: full-screen native ads with our own layout, a time bar and a close button
  const callScreen = (method, options) => cap.nativePromise('NativeAdScreen', method, options || {});
  const on = (event, fn) => cap.addListener('AdMob', event, fn);
  // Short in-memory event log, shown by the on-screen test panel (see Ads.status / Ads.onChange)
  const events = [];
  let changed = () => {};
  function note(msg) {
    events.push(new Date().toTimeString().slice(0, 8) + '  ' + msg);
    if (events.length > 8) events.shift();
    changed();
  }
  const log = (...a) => {
    console.log('[Ads]', ...a);
    note(a.map(x => (x && x.message) || (typeof x === 'object' ? JSON.stringify(x) : x)).join(' '));
  };

  // Google's public demo ad units (Android). Never use real ids while developing: clicking your own ads can get the account banned.
  const DEMO = {
    banner: 'ca-app-pub-3940256099942544/6300978111',
    interstitial: 'ca-app-pub-3940256099942544/1033173712',
    rewarded: 'ca-app-pub-3940256099942544/5224354917',
    native: 'ca-app-pub-3940256099942544/2247696110',   // Google publishes a single native test unit
  };
  const DEFAULTS = { enabled: true, testing: true, ids: {}, banner: true,
    bannerEnabled: true, interstitialEnabled: true, rewardedEnabled: true, nativeEnabled: true,
    bannerPosition: 'BOTTOM_CENTER', bannerSize: 'ADAPTIVE_BANNER', bannerMargin: 0,
    nativeSkipAfter: 5 };
  const cfg = { ...DEFAULTS };

  // Full-screen formats share one loader: prepare -> ready -> show -> prepare the next one
  const slot = {
    interstitial: { prepare: 'prepareInterstitial', show: 'showInterstitial', ready: false, busy: false },
    rewarded: { prepare: 'prepareRewardVideoAd', show: 'showRewardVideoAd', ready: false, busy: false },
  };
  // Native slots (native1, native2, ...) are created from the config: one slot per native id
  let NATIVE = [];
  function nativeIds() {
    if (!formatEnabled('native')) return [];
    const v = cfg.ids.native;
    const ids = (Array.isArray(v) ? v : [v]).filter(Boolean);
    return cfg.testing ? ids.map(() => DEMO.native) : ids;
  }
  function setupNative() {
    NATIVE.forEach(k => delete slot[k]);
    NATIVE = nativeIds().map((adId, i) => {
      const k = 'native' + (i + 1);
      slot[k] = { prepare: 'load', ready: false, busy: false, plugin: 'screen', adId };
      return k;
    });
  }
  const formatEnabled = kind => cfg.enabled !== false && cfg[(kind.startsWith('native') ? 'native' : kind) + 'Enabled'] !== false;
  const id = kind => formatEnabled(kind) ? ((slot[kind] && slot[kind].adId) || (cfg.testing ? DEMO[kind] : cfg.ids[kind]) || '') : '';

  function load(kind) {
    const s = slot[kind], adId = id(kind);
    if (!adId) return;   // format turned off in ads.config.js (empty id)
    if (s.busy || s.ready) return;
    s.busy = true;
    (s.plugin ? callScreen : call)(s.prepare, { adId, slot: kind, isTesting: cfg.testing })
      .then(() => { s.ready = true; note(kind + ' ready'); })
      .catch(e => { log(kind, 'failed to load', e); setTimeout(() => load(kind), 30000); })   // retry later, never in a tight loop
      .finally(() => { s.busy = false; });
  }
  function show(kind) {
    const s = slot[kind];
    if (!native || !initDone || !formatEnabled(kind) || !s.ready) return Promise.reject(new Error(kind + ' not ready'));
    s.ready = false;
    note('showing ' + kind);
    return call(s.show).catch(e => { load(kind); throw e; });   // dismissed/failed without result: get the next one
  }

  const setInset = px => {
    const top = cfg.bannerPosition === 'TOP_CENTER';
    const gap = px > 0 ? px + cfg.bannerMargin : 0;
    document.documentElement.style.setProperty('--ad-top', (top ? gap : 0) + 'px');
    document.documentElement.style.setProperty('--ad-bottom', (top ? 0 : gap) + 'px');
  };

  let initPromise = null, initDone = false;
  function init(options = {}) {
    if (initPromise) return initPromise;
    // defaults < sdk/ads.config.js < options passed here
    const file = window.ADS_CONFIG || {};
    Object.assign(cfg, DEFAULTS, file, options, { ids: { ...(file.ids || {}), ...(options.ids || {}) } });
    if (cfg.enabled === false) return Promise.resolve(false);
    setupNative();
    if (!native) return Promise.resolve(false);
    initPromise = (async () => {
      try {
        // Consent (UMP): the form only appears where the law requires it (EEA, UK...)
        let canRequest = true;
        try {
          let info = await call('requestConsentInfo');
          if (info.isConsentFormAvailable && info.status === 'REQUIRED') info = await call('showConsentForm');
          canRequest = info.canRequestAds;
        } catch (e) {
          // UMP could not reach Google: offline, or the app id is not a registered AdMob app (the sample id is not).
          if (!cfg.testing) throw e;   // real ads: never skip consent
          log('consent check failed, continuing because testing is on:', e);
        }
        if (!canRequest) { note('consent does not allow ads'); return false; }
        await call('initialize');
        initDone = true;
        note('AdMob initialized (' + (cfg.testing ? 'test ads' : 'real ads') + ')');

        on('bannerAdLoaded', () => note('banner loaded'));
        on('bannerAdSizeChanged', s => setInset(s.height || 0));
        on('bannerAdFailedToLoad', () => setInset(0));
        // Next ad is prepared only after the current one is gone
        on('interstitialAdDismissed', () => load('interstitial'));
        on('interstitialAdFailedToShow', () => load('interstitial'));
        on('onRewardedVideoAdDismissed', () => load('rewarded'));
        on('onRewardedVideoAdFailedToShow', () => load('rewarded'));

        if (cfg.banner) showBanner();
        load('interstitial');
        load('rewarded');
        NATIVE.forEach(load);
        return true;
      } catch (e) {
        log('init failed', e);
        initPromise = null;   // allow a retry on the next call (for example after the network comes back)
        return false;
      }
    })();
    return initPromise;
  }

  function showBanner() {
    const adId = id('banner');
    if (!native || !adId) return Promise.resolve();
    // The native SDK crashes the app if an ad is requested before initialize(), so never call it before init succeeded
    if (!initDone) { note('banner skipped: AdMob is not initialized'); return Promise.resolve(); }
    return call('showBanner', { adId, adSize: cfg.bannerSize, position: cfg.bannerPosition, margin: cfg.bannerMargin, isTesting: cfg.testing })
      .catch(e => log('banner failed', e));
  }
  function hideBanner() {
    setInset(0);
    return native ? call('removeBanner').catch(() => {}) : Promise.resolve();
  }

  // true when the interstitial was shown
  function interstitial() {
    return show('interstitial').then(() => true, () => false);
  }
  // The native ads listed in ads.config.js (ids.native), one after another, each with its own ad unit id. The time bar along
  // the top has one segment per ad; when the current one is full a round X appears, X goes to the next ad, the last X closes.
  // Ads that are not loaded yet are skipped. Resolves true after the last X, false if nothing could be shown.
  function nativeScreen() {
    const ready = NATIVE.filter(k => slot[k].ready);
    if (!native || !initDone || !ready.length) return Promise.resolve(false);
    ready.forEach(k => { slot[k].ready = false; });
    note('showing native x' + ready.length);
    return callScreen('show', { slots: ready, skipAfter: cfg.nativeSkipAfter })
      .then(() => true, e => { log('native screen failed', e); return false; })
      .finally(() => NATIVE.forEach(load));   // prepare the next pair
  }
  // true only when the player earned the reward (watched enough); false if skipped, failed or no ad
  function rewarded() {
    return show('rewarded').then(() => true, () => false);
  }

  // For the test panel: current state, the recent event log, a change hook and a way to add a line to the log
  const status = () => ({ native, inited: initDone, testing: cfg.testing, interstitial: slot.interstitial.ready, rewarded: slot.rewarded.ready,
                          natives: NATIVE.map(k => slot[k].ready), log: events.slice() });
  return { init, interstitial, rewarded, nativeScreen, showBanner, hideBanner, status, note, onChange: fn => { changed = fn; },
           rewardReady: () => slot.rewarded.ready, get native() { return native; } };
})();
