const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { spawnSync } = require('child_process');
const configure = require('./configure.cjs');

const root = path.join(__dirname, 'android-core');
const lock = path.join(__dirname, '.build.lock');
async function main() {
let locked = false, web;
if (process.argv.length === 3 && process.argv[2] === '--init') {
  require('./init.cjs');
} else try {
  const args = process.argv.slice(2);
  if (args.some(arg => !['--apk', '--aab'].includes(arg)) || args.length > 1) throw new Error('Usage: node build.cjs [--init|--apk|--aab]');
  const settings = path.resolve(__dirname, '../build.json');
  const base = path.dirname(settings), c = JSON.parse(fs.readFileSync(settings, 'utf8'));
  const type = args[0] ? args[0].slice(2) : (c.format || 'apk');
  if (!['apk', 'aab'].includes(type)) throw new Error('Invalid build.json format: expected apk or aab');
  if (typeof c.gameDir !== 'string' || !c.gameDir || typeof c.outputDir !== 'string' || !c.outputDir) throw new Error('gameDir and outputDir are required');
  const source = fs.realpathSync(path.resolve(base, c.gameDir));
  if (!fs.statSync(source).isDirectory() || !fs.statSync(path.join(source, 'index.html')).isFile()) throw new Error('gameDir must contain index.html');
  const contains = (a, b) => { const p = path.relative(a, b); return !p || (!p.startsWith('..' + path.sep) && p !== '..' && !path.isAbsolute(p)); };
  if (contains(source, fs.realpathSync(__dirname))) throw new Error('gameDir must not contain apk-builder');
  const output = path.resolve(base, c.outputDir);
  if (contains(source, output)) throw new Error('outputDir must be outside gameDir');
  const env = { ...process.env };
  if (type === 'aab') {
    if (typeof c.keystoreFile !== 'string' || !c.keystoreFile) throw new Error('Missing keystoreFile in build.json');
    env.APK_BUILDER_KEYSTORE = fs.realpathSync(path.resolve(base, c.keystoreFile));
    Object.assign(env, await require('./credentials.cjs')());
  } else delete env.APK_BUILDER_KEYSTORE;
  const capCli = path.join(root, 'node_modules/@capacitor/cli/bin/capacitor');
  if (!fs.existsSync(capCli)) throw new Error('Dependencies missing. Run: npm ci --prefix apk-builder/android-core');
  fs.closeSync(fs.openSync(lock, 'wx')); locked = true;
  web = path.join(root, '.web-' + crypto.randomUUID());
  fs.cpSync(source, web, { recursive: true, filter: entry => {
    if (['.git', 'node_modules', '.web'].includes(path.basename(entry))) return false;
    if (fs.lstatSync(entry).isSymbolicLink()) throw new Error('Game assets must not contain symbolic links: ' + entry);
    return true;
  } });
  const sdk = path.join(web, 'sdk'); fs.mkdirSync(sdk, { recursive: true });
  fs.copyFileSync(path.join(__dirname, 'sdk-advertising', 'ads.js'), path.join(sdk, 'ads.js'));
  if (!c.advertising || typeof c.advertising !== 'object' || Array.isArray(c.advertising)) throw new Error('Invalid advertising configuration');
  fs.writeFileSync(path.join(sdk, 'ads.config.js'), 'window.ADS_CONFIG = ' + JSON.stringify(c.advertising) + ';\n');
  const index = path.join(web, 'index.html');
  let html = fs.readFileSync(index, 'utf8').replace(/<!--[\s\S]*?-->|<script\b[^>]*>[\s\S]*?<\/script\s*>/gi, tag => {
    if (tag.startsWith('<!--')) return tag;
    const src = /\ssrc\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i.exec(tag);
    return src && /^(?:\.\/)?sdk\/ads(?:\.config)?\.js(?:[?#].*)?$/i.test(src[1] || src[2] || src[3]) ? '' : tag;
  });
  const scripts = '<script src="sdk/ads.config.js"></script>\n<script src="sdk/ads.js"></script>\n<script>Ads.init();</script>\n';
  const firstTag = [...html.matchAll(/<!--[\s\S]*?-->|<script\b/gi)].find(m => !m[0].startsWith('<!--'));
  html = firstTag ? html.slice(0, firstTag.index) + scripts + html.slice(firstTag.index) : /<\/head\s*>/i.test(html) ? html.replace(/<\/head\s*>/i, scripts + '$&') : scripts + html;
  fs.writeFileSync(index, html);
  configure(root, c, base);
  const capFile = path.join(root, 'capacitor.config.json');
  const cap = JSON.parse(fs.readFileSync(capFile, 'utf8'));
  cap.appId = c.applicationId; cap.appName = c.appName; cap.webDir = path.basename(web); cap.backgroundColor = c.splash.background;
  delete cap.gameSource;
  fs.writeFileSync(capFile, JSON.stringify(cap, null, 2) + '\n');
  function run(command, args, cwd, windowsVerbatimArguments = false) {
    const result = spawnSync(command, args, { cwd, env, stdio: 'inherit', windowsVerbatimArguments });
    if (result.error) throw result.error;
    if (result.status !== 0) throw new Error(`Command failed: ${command} (${result.status === null ? result.signal : result.status})`);
  }
  run(process.execPath, [capCli, 'sync', 'android'], root);
  const android = path.join(root, 'android'), task = type === 'apk' ? 'assembleDebug' : 'bundleRelease';
  if (process.platform === 'win32') run(process.env.ComSpec || 'cmd.exe', ['/d', '/s', '/c', `""${path.join(android, 'gradlew.bat')}" ${task}"`], android, true);
  else run(path.join(android, 'gradlew'), [task], android);
  const built = path.join(android, 'app/build/outputs', type === 'apk' ? 'apk/debug/app-debug.apk' : 'bundle/release/app-release.aab');
  fs.mkdirSync(output, { recursive: true });
  const destination = path.join(output, `${c.applicationId}-${c.versionCode}-${Date.now()}.${type}`);
  fs.copyFileSync(built, destination, fs.constants.COPYFILE_EXCL);
  console.log('Output: ' + destination);
} catch (error) {
  console.error('Build error: ' + error.message);
  process.exitCode = 1;
} finally {
  if (web) fs.rmSync(web, { recursive: true, force: true });
  if (locked) fs.rmSync(lock, { force: true });
}
}
main();
