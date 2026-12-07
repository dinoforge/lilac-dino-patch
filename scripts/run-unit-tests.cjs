'use strict';

const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');

const root = path.resolve(__dirname, '..');
const testRoot = path.join(root, 'tests');

function collectTests(directory, result = []) {
  for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
    const file = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      collectTests(file, result);
    } else if (entry.isFile() && /\.test\.(?:cjs|mjs|js)$/i.test(entry.name)) {
      result.push(file);
    }
  }
  return result;
}

if (!fs.existsSync(testRoot) || !fs.statSync(testRoot).isDirectory()) {
  process.stderr.write('Project tests directory is missing.\n');
  process.exit(2);
}

const tests = collectTests(testRoot).sort();
if (tests.length === 0) {
  process.stderr.write('No project unit tests matched *.test.{cjs,mjs,js}.\n');
  process.exit(2);
}

const result = spawnSync(process.execPath, ['--test', ...tests], {
  cwd: root,
  stdio: 'inherit',
  windowsHide: true,
});

if (result.error) {
  process.stderr.write(`Unable to start Node test runner: ${result.error.message}\n`);
  process.exit(1);
}
process.exit(result.status ?? 1);
