const readline = require('readline');

async function credentials(confirm = false) {
  if (!process.stdin.isTTY || !process.stdout.isTTY) throw new Error('Cần terminal tương tác để nhập thông tin khóa ký');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true });
  let muted = false;
  // ponytail: readline has no public silent-input API; replace with a supported API if Node adds one.
  const write = rl._writeToOutput.bind(rl);
  rl._writeToOutput = text => { if (!muted) write(text); };
  const ask = question => new Promise((resolve, reject) => {
    const closed = () => reject(new Error('Đã hủy nhập thông tin khóa ký'));
    rl.once('close', closed);
    rl.question(question, answer => { rl.removeListener('close', closed); resolve(answer); });
  });
  const secret = async question => {
    process.stdout.write(question);
    muted = true;
    try { return await ask(''); }
    finally { muted = false; process.stdout.write('\n'); }
  };
  try {
    const alias = (await ask('Key alias: ')).trim();
    if (!alias) throw new Error('Key alias không được để trống');
    const store = await secret('Mật khẩu keystore: ');
    const key = await secret('Mật khẩu key: ');
    if (store.length < 6 || key.length < 6) throw new Error('Mật khẩu phải có ít nhất 6 ký tự');
    if (confirm && (store !== await secret('Nhập lại mật khẩu keystore: ') || key !== await secret('Nhập lại mật khẩu key: '))) throw new Error('Mật khẩu nhập lại không khớp');
    return { APK_BUILDER_KEY_ALIAS: alias, APK_BUILDER_STORE_PASSWORD: store, APK_BUILDER_KEY_PASSWORD: key };
  } finally { rl.close(); }
}
module.exports = credentials;
