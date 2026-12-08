import { readdirSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawnSync } from 'node:child_process';

const root = resolve(process.cwd(), 'server', 'tests');

function collectTests(directory) {
  const files = [];
  for (const entry of readdirSync(directory, { withFileTypes: true })) {
    const fullPath = resolve(directory, entry.name);
    if (entry.isDirectory()) files.push(...collectTests(fullPath));
    else if (entry.isFile() && /\.(?:test|spec)\.js$/i.test(entry.name)) files.push(fullPath);
  }
  return files.sort();
}

let tests;
try {
  tests = collectTests(root);
} catch (error) {
  console.error(`[TEST] Could not read ${root}: ${error.message}`);
  process.exit(1);
}

if (tests.length === 0) {
  console.error('[TEST] No server test files were found.');
  process.exit(1);
}

console.log(`[TEST] Running ${tests.length} test file(s) from server/tests only.`);
const result = spawnSync(process.execPath, ['--test', ...tests], {
  cwd: process.cwd(),
  stdio: 'inherit',
});
if (result.error) {
  console.error(`[TEST] Could not start Node test runner: ${result.error.message}`);
  process.exit(1);
}
process.exit(result.status ?? 1);
