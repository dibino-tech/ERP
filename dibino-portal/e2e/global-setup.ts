import fs from 'node:fs';
import path from 'node:path';
import { buildFixture } from './fixture';

export default function globalSetup() {
  const dir = path.join(process.cwd(), 'e2e', '.data');
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'workspace.json'), JSON.stringify(buildFixture(), null, 2), 'utf8');
}
