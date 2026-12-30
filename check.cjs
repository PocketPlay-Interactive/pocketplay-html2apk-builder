const assert = require('assert');
const { spawnSync } = require('child_process');
const path = require('path');
const result = spawnSync(process.execPath, [path.join(__dirname, 'build.cjs'), 'invalid'], { encoding: 'utf8' });
assert.strictEqual(result.status, 1);
assert.match(result.stderr, /Usage:/);
