const fs = require('fs');
const path = require('path');
const { spawnSync } = require('child_process');

const base = path.resolve(__dirname, '..');
const defaults = path.join(__dirname, 'defaults');
const settings = path.join(base, 'build.json');
async function init() {
 try {
  try {
    fs.copyFileSync(path.join(defaults, 'build.json'), settings, fs.constants.COPYFILE_EXCL);
    console.log('Created build.json');
  } catch (error) {
    if (error.code !== 'EEXIST') throw error;
    console.log('Kept existing build.json');
  }
  for (const folder of ['icon', 'splash']) {
    const source = path.join(defaults, 'app-assets', folder), target = path.join(base, 'app-assets', folder);
    fs.mkdirSync(target, { recursive: true });
    for (const name of fs.readdirSync(source)) {
      try { fs.copyFileSync(path.join(source, name), path.join(target, name), fs.constants.COPYFILE_EXCL); }
      catch (error) { if (error.code !== 'EEXIST') throw error; }
    }
  }
  const config = JSON.parse(fs.readFileSync(settings, 'utf8'));
  if (typeof config.gameDir !== 'string' || !config.gameDir.trim()) throw new Error('Set gameDir in build.json');
  const game = path.resolve(base, config.gameDir);
  fs.mkdirSync(game, { recursive: true });
  console.log('Game folder: ' + game + ' (add index.html)');
  if (typeof config.keystoreFile !== 'string' || !config.keystoreFile.trim()) throw new Error('Set keystoreFile in build.json');
  const dest = path.resolve(base, config.keystoreFile);
  const keyDir = path.join(base, 'app-keystore');
  const relative = path.relative(keyDir, dest);
  if (!relative || relative === '..' || relative.startsWith('..' + path.sep) || path.isAbsolute(relative)) throw new Error('keystoreFile must be inside app-keystore when using --init');
  fs.mkdirSync(keyDir, { recursive: true });
  try { fs.writeFileSync(path.join(keyDir, '.gitignore'), '*\n!.gitignore\n', { flag: 'wx' }); }
  catch (error) { if (error.code !== 'EEXIST') throw error; console.log('Kept existing app-keystore/.gitignore; ensure it excludes keys.'); }
  if (fs.existsSync(dest)) {
    if (!fs.statSync(dest).isFile()) throw new Error('Keystore path is not a file');
    console.log('Kept existing keystore: ' + dest);
  } else {
    const env = { ...process.env, ...await require('./credentials.cjs')(true) };
    const parent = path.dirname(dest);
    fs.mkdirSync(parent, { recursive: true });
    const temp = fs.mkdtempSync(path.join(parent, '.init-'));
    try {
      const key = path.join(temp, 'upload.jks');
      const exe = process.env.JAVA_HOME ? path.join(process.env.JAVA_HOME, 'bin', process.platform === 'win32' ? 'keytool.exe' : 'keytool') : 'keytool';
      const result = spawnSync(exe, ['-genkeypair', '-keystore', key, '-storetype', 'JKS', '-keyalg', 'RSA', '-keysize', '3072', '-validity', '10000', '-dname', 'CN=Android App', '-alias', env.APK_BUILDER_KEY_ALIAS, '-storepass:env', 'APK_BUILDER_STORE_PASSWORD', '-keypass:env', 'APK_BUILDER_KEY_PASSWORD', '-noprompt'], { env, stdio: 'inherit' });
      if (result.error) throw result.error;
      if (result.status !== 0) throw new Error('keytool failed: ' + result.status);
      fs.copyFileSync(key, dest, fs.constants.COPYFILE_EXCL);
      console.log('Created keystore: ' + dest);
    } finally { fs.rmSync(temp, { recursive: true, force: true }); }
  }
 } catch (error) {
  console.error('Init error: ' + error.message);
  process.exitCode = 1;
 }
}
init();
