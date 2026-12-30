const fs = require('fs');
const path = require('path');

module.exports = function configure(root, c, base) {
  const res = path.join(root, 'android/app/src/main/res');
  const file = p => path.join(root, p);
  const write = (p, data) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, data); };
  const xml = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/'/g, "\\'");
  const color = value => { if (!/^#[0-9a-fA-F]{6}$/.test(value)) throw new Error('Colors must be #RRGGBB'); return value; };
  if (!/^[a-z][a-z0-9_]*(\.[a-z][a-z0-9_]*)+$/.test(c.applicationId)) throw new Error('Invalid applicationId');
  if (typeof c.appName !== 'string' || !c.appName.trim() || c.appName.length > 30 || /[\r\n]/.test(c.appName)) throw new Error('Invalid appName');
  if (!Number.isInteger(c.versionCode) || c.versionCode < 1 || c.versionCode > 2100000000 || !/^[0-9A-Za-z.\-]{1,20}$/.test(c.versionName)) throw new Error('Invalid version');
  if (!['unspecified', 'portrait', 'landscape'].includes(c.orientation)) throw new Error('Invalid orientation');
  if (!Array.isArray(c.abis) || !c.abis.length || c.abis.some(a => !['armeabi-v7a', 'arm64-v8a', 'x86', 'x86_64'].includes(a))) throw new Error('Invalid abis');
  if (typeof c.hideStatusBar !== 'boolean' || typeof c.hideNavBar !== 'boolean') throw new Error('System bar settings must be boolean');
  const icon = c.icon || {}, splash = c.splash || {};
  color(icon.background); color(splash.background);
  if (typeof icon.directory !== 'string' || typeof splash.image !== 'string') throw new Error('Missing icon.directory or splash.image');
  const iconDir = path.resolve(base, icon.directory), splashFile = path.resolve(base, splash.image);
  const png = f => { const bytes = fs.readFileSync(f); if (!bytes.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]))) throw new Error('Expected PNG: ' + f); return bytes; };
  const densities = ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi'];
  const icons = densities.map(d => png(path.join(iconDir, d + '.png'))), splashImage = png(splashFile);
  const ads = c.advertising || {}, appId = ads.appId;
  if (!/^ca-app-pub-\d{16}~\d{10}$/.test(appId || '')) throw new Error('Invalid advertising.appId');
  for (const key of ['enabled', 'testing', 'bannerEnabled', 'interstitialEnabled', 'rewardedEnabled', 'nativeEnabled', 'banner']) {
    if (typeof ads[key] !== 'boolean') throw new Error('advertising.' + key + ' must be boolean');
  }
  if (!['TOP_CENTER', 'BOTTOM_CENTER'].includes(ads.bannerPosition) || !['ADAPTIVE_BANNER', 'BANNER', 'LARGE_BANNER', 'FULL_BANNER', 'LEADERBOARD'].includes(ads.bannerSize)) throw new Error('Invalid banner configuration');
  if (!Number.isInteger(ads.bannerMargin) || ads.bannerMargin < 0 || ads.bannerMargin > 200 || !Number.isInteger(ads.nativeSkipAfter) || ads.nativeSkipAfter < 0 || ads.nativeSkipAfter > 30) throw new Error('Invalid advertising timing or margin');
  const ids = ads.ids || {}, validId = id => typeof id === 'string' && (!id || /^ca-app-pub-\d{16}\/\d{10}$/.test(id));
  if (!['banner', 'interstitial', 'rewarded'].every(key => validId(ids[key])) || !Array.isArray(ids.native) || ids.native.length > 5 || !ids.native.every(validId)) throw new Error('Invalid advertising IDs');
  const gradleFile = file('android/app/build.gradle');
  let gradle = fs.readFileSync(gradleFile, 'utf8')
    .replace(/applicationId "[^"]*"/, `applicationId "${c.applicationId}"`)
    .replace(/versionCode \d+/, `versionCode ${c.versionCode}`)
    .replace(/versionName "[^"]*"/, `versionName "${c.versionName}"`)
    .replace(/ndk \{ abiFilters [^\n]*\}/, `ndk { abiFilters ${c.abis.map(a => "'" + a + "'").join(', ')} }`);
  write(gradleFile, gradle);
  const name = xml(c.appName);
  write(path.join(res, 'values/strings.xml'), `<resources><string name="app_name">${name}</string><string name="title_activity_main">${name}</string><string name="package_name">${c.applicationId}</string><string name="custom_url_scheme">${c.applicationId}</string></resources>\n`);
  write(path.join(res, 'values/system_bars.xml'), `<resources><bool name="hide_status_bar">${c.hideStatusBar}</bool><bool name="hide_navigation_bar">${c.hideNavBar}</bool></resources>\n`);
  write(path.join(res, 'values/admob.xml'), `<resources><string name="admob_app_id">${appId}</string></resources>\n`);
  const manifest = file('android/app/src/main/AndroidManifest.xml');
  let m = fs.readFileSync(manifest, 'utf8').replace(/\s*android:screenOrientation="[^"]*"/, '');
  if (c.orientation !== 'unspecified') m = m.replace('android:name=".MainActivity"', `android:name=".MainActivity"\n            android:screenOrientation="${c.orientation === 'portrait' ? 'sensorPortrait' : 'sensorLandscape'}"`);
  write(manifest, m);
  densities.forEach((d, i) => write(path.join(res, `mipmap-${d}/ic_launcher_foreground.png`), icons[i]));
  fs.rmSync(path.join(res, 'mipmap-anydpi/ic_launcher_foreground.xml'), { force: true });
  write(path.join(res, 'values/ic_launcher_background.xml'), `<resources><color name="ic_launcher_background">${icon.background}</color></resources>\n`);
  write(path.join(res, 'drawable-nodpi/splash_icon.png'), splashImage);
  write(path.join(res, 'values/splash.xml'), `<resources><color name="splash_background">${splash.background}</color></resources>\n`);
  write(path.join(res, 'drawable/splash_screen.xml'), '<layer-list xmlns:android="http://schemas.android.com/apk/res/android"><item android:drawable="@color/splash_background"/><item><bitmap android:src="@drawable/splash_icon" android:gravity="center"/></item></layer-list>\n');
  const styles = path.join(res, 'values/styles.xml');
  const oldStyles = fs.readFileSync(styles, 'utf8');
  const re = /<style name="AppTheme\.NoActionBarLaunch"[\s\S]*?<\/style>/;
  if (!re.test(oldStyles)) throw new Error('Missing splash style');
  write(styles, oldStyles.replace(re, '<style name="AppTheme.NoActionBarLaunch" parent="Theme.SplashScreen"><item name="android:background">@drawable/splash_screen</item><item name="windowSplashScreenBackground">@color/splash_background</item><item name="windowSplashScreenAnimatedIcon">@drawable/splash_icon</item></style>'));
};
