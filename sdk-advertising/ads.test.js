// Run explicitly: node sdk/ads.test.js
const assert = require('node:assert/strict');
const fs = require('node:fs'), vm = require('node:vm');
const source = fs.readFileSync(require('node:path').join(__dirname, 'ads.js'), 'utf8');
function sdk(config) {
  const calls = [], events = {}, css = {};
  const context = vm.createContext({
    console, setTimeout,
    document: { documentElement: { style: { setProperty: (k, v) => { css[k] = v; } } } },
    window: { ADS_CONFIG: config, Capacitor: {
      isNativePlatform: () => true,
      nativePromise: async (plugin, method, options) => {
        calls.push({ plugin, method, options });
        return method === 'requestConsentInfo' ? { canRequestAds: true } : {};
      },
      addListener: (plugin, event, fn) => { events[event] = fn; },
    } },
  });
  vm.runInContext(source, context);
  return { calls, events, css, run: code => vm.runInContext(code, context) };
}
(async () => {
  const off = sdk({ enabled: false });
  assert.equal(await off.run('Ads.init()'), false);
  assert.equal(off.calls.length, 0);
  const manual = sdk({ enabled: true, testing: true, bannerEnabled: false, rewardedEnabled: false, nativeEnabled: false,
    interstitialEvery: 99, minGapMs: 999999999 }); // Legacy settings must not control game timing.
  assert.equal(await manual.run('Ads.init()'), true);
  assert.ok(manual.calls.some(c => c.method === 'initialize'));
  assert.ok(manual.calls.some(c => c.method === 'prepareInterstitial'));
  assert.ok(!manual.calls.some(c => c.method === 'showInterstitial'));
  assert.equal(manual.run('typeof Ads.onGameOver'), 'undefined');
  assert.equal(await manual.run('Ads.interstitial()'), true);
  assert.equal(manual.calls.filter(c => c.method === 'showInterstitial').length, 1);
  const nativeIds = ['ca-app-pub-1111111111111111/1111111111', '', 'ca-app-pub-2222222222222222/2222222222'];
  for (const testing of [true, false]) {
    const sequence = sdk({ testing, ids: { native: nativeIds }, testNativeCount: 5,
      bannerEnabled: false, interstitialEnabled: false, rewardedEnabled: false });
    await sequence.run('Ads.init()');
    const loads = sequence.calls.filter(c => c.plugin === 'NativeAdScreen' && c.method === 'load');
    assert.equal(loads.length, 2);
    assert.deepEqual(loads.map(c => c.options.slot), ['native1', 'native2']);
    assert.deepEqual(loads.map(c => c.options.adId), testing
      ? Array(2).fill('ca-app-pub-3940256099942544/2247696110') : nativeIds.filter(Boolean));
  }
  const empty = sdk({ testing: true, ids: { native: [] }, bannerEnabled: false, interstitialEnabled: false, rewardedEnabled: false });
  await empty.run('Ads.init()');
  assert.ok(!empty.calls.some(c => c.plugin === 'NativeAdScreen'));
  const top = sdk({ testing: true, bannerPosition: 'TOP_CENTER', bannerSize: 'LARGE_BANNER', bannerMargin: 12,
    interstitialEnabled: false, rewardedEnabled: false, nativeEnabled: false });
  assert.equal(await top.run('Ads.init()'), true);
  const banner = top.calls.find(c => c.method === 'showBanner').options;
  assert.equal(banner.position, 'TOP_CENTER');
  assert.equal(banner.adSize, 'LARGE_BANNER');
  assert.equal(banner.margin, 12);
  assert.ok(!top.calls.some(c => /prepare|load/i.test(c.method)));
  top.events.bannerAdSizeChanged({ height: 100 });
  assert.equal(top.css['--ad-top'], '112px');
  assert.equal(top.css['--ad-bottom'], '0px');
  await top.run('Ads.hideBanner()');
  assert.equal(top.css['--ad-top'], '0px');
  const bottom = sdk({ testing: true, bannerEnabled: false, interstitialEnabled: false, rewardedEnabled: false, nativeEnabled: false });
  await bottom.run('Ads.init()');
  await bottom.run('Ads.showBanner()');
  assert.ok(!bottom.calls.some(c => c.method === 'showBanner'));
  bottom.events.bannerAdSizeChanged({ height: 50 });
  assert.equal(bottom.css['--ad-bottom'], '50px');
})().catch(error => { console.error(error); process.exitCode = 1; });
