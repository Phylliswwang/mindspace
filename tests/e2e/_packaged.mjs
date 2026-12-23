// Sanity check that the packaged app (win-unpacked) boots and renders the workspace.
import { _electron as electron } from 'playwright';
import { mkdtempSync, mkdirSync, readdirSync, rmSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const exe = process.argv[2] ?? 'release/win-unpacked/MindSpace.exe';
const artifactsBefore = new Set(readdirSync(os.tmpdir()).filter((n) => n.startsWith('playwright-artifacts-')));
const tmp = mkdtempSync(path.join(os.tmpdir(), 'mindspace-packaged-'));
const testDir = path.join(tmp, 'test'); mkdirSync(testDir);
const userData = path.join(tmp, 'userdata'); mkdirSync(userData);
const app = await electron.launch({
  executablePath: path.resolve(exe),
  args: [],
  env: { ...process.env, MINDSPACE_TEST_DIR: testDir, MINDSPACE_USER_DATA: userData },
});
try {
  const page = await app.firstWindow();
  const errors = [];
  page.on('pageerror', (e) => errors.push(e.message));
  page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
  await page.waitForSelector('[data-testid="project-menu-button"]', { timeout: 20000 });
  await page.waitForTimeout(800);
  const info = await page.evaluate(() => ({
    title: document.title,
    version: window.__mindspaceDebug ? 'debug-hook-present' : 'no-debug-hook',
    name: window.__mindspaceDebug?.doc().name,
    hasBridge: typeof window.mindspace?.getAppState === 'function',
    nodeRequire: typeof window.require,
  }));
  const appState = await page.evaluate(() => window.mindspace.getAppState());
  console.log(JSON.stringify({ info, appState: { version: appState.version, platform: appState.platform, recents: appState.recentProjects.length, last: appState.lastProjectPath, recovery: appState.recovery }, errors }, null, 2));
} finally {
  await app.close();
  // Clean up the temporary env and the empty Playwright artifacts folder created by this check.
  try { rmSync(tmp, { recursive: true, force: true, maxRetries: 8, retryDelay: 120 }); } catch { /* best effort */ }
  for (const name of readdirSync(os.tmpdir())) {
    if (name.startsWith('playwright-artifacts-') && !artifactsBefore.has(name)) {
      try { rmSync(path.join(os.tmpdir(), name), { recursive: true, force: true, maxRetries: 4, retryDelay: 100 }); } catch { /* best effort */ }
    }
  }
}
