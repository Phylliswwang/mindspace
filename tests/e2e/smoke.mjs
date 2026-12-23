import { _electron as electron } from 'playwright';
import { mkdtempSync, mkdirSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const electronPath = require('electron');
const root = process.cwd();
const tmp = mkdtempSync(path.join(os.tmpdir(), 'mindspace-smoke-'));
const testDir = path.join(tmp, 'test');
mkdirSync(testDir);
const userData = path.join(tmp, 'userdata');
mkdirSync(userData);

const app = await electron.launch({
  executablePath: electronPath,
  args: ['.'],
  cwd: root,
  env: { ...process.env, MINDSPACE_TEST_DIR: testDir, MINDSPACE_USER_DATA: userData },
});
const page = await app.firstWindow();
page.on('console', (m) => console.log('[console]', m.type(), m.text()));
page.on('pageerror', (e) => console.log('[pageerror]', e.message));
await page.waitForSelector('[data-testid="project-menu-button"]', { timeout: 15000 });
await page.waitForTimeout(1000);
console.log('title:', await page.title());
console.log('root html length:', (await page.locator('#root').innerHTML()).length);
const shot = path.join(tmp, 'smoke.png');
await page.screenshot({ path: shot });
console.log('screenshot:', shot);
await app.close();
