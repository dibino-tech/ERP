import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const isWin = process.platform === 'win32';
const tscBin = path.join(process.cwd(), 'node_modules', '.bin', isWin ? 'tsc.cmd' : 'tsc');
const outDir = path.join(process.cwd(), '.test-dist');

fs.rmSync(outDir, { recursive: true, force: true });
execFileSync(tscBin, ['-p', 'tsconfig.test.json'], { stdio: 'inherit', shell: isWin });
fs.writeFileSync(path.join(outDir, 'package.json'), JSON.stringify({ type: 'commonjs' }, null, 2));
const testFiles = fs
  .readdirSync(path.join(outDir, 'tests'))
  .filter((f) => f.endsWith('.test.js'))
  .map((f) => path.join(outDir, 'tests', f));
execFileSync(process.execPath, ['--test', '--test-concurrency=1', ...testFiles], { stdio: 'inherit' });
