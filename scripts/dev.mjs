/**
 * Development launcher:
 *   1. starts the Vite dev server for the renderer
 *   2. bundles + watches Electron main/preload with esbuild
 *   3. launches Electron and restarts it when main/preload change
 */
import { createServer } from 'vite';
import { context } from 'esbuild';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';
import electronPath from 'electron';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const mainOut = path.join(root, 'dist-electron/main.cjs');
const preloadOut = path.join(root, 'dist-electron/preload.cjs');

let electronProc = null;
let restarting = false;
let shuttingDown = false;
let restartTimer = null;

function startElectron(url) {
  electronProc = spawn(String(electronPath), ['.'], {
    cwd: root,
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_ENV: 'development',
      VITE_DEV_SERVER_URL: url,
    },
  });
  electronProc.on('exit', (code) => {
    if (restarting || shuttingDown) return;
    shutdown(code ?? 0);
  });
}

function scheduleRestart(url) {
  if (shuttingDown) return;
  clearTimeout(restartTimer);
  restartTimer = setTimeout(() => {
    if (shuttingDown) return;
    restarting = true;
    const proc = electronProc;
    const launch = () => {
      restarting = false;
      if (!shuttingDown) startElectron(url);
    };
    if (proc && !proc.killed) {
      proc.once('exit', launch);
      proc.kill();
      setTimeout(() => {
        // In case the process already exited before the listener was attached.
        if (restarting) launch();
      }, 1500);
    } else {
      launch();
    }
  }, 150);
}

async function shutdown(code = 0) {
  if (shuttingDown) return;
  shuttingDown = true;
  try {
    if (electronProc && !electronProc.killed) electronProc.kill();
  } catch {
    /* ignore */
  }
  try {
    await ctxMain.dispose();
    await ctxPreload.dispose();
  } catch {
    /* ignore */
  }
  process.exit(code);
}

const server = await createServer({ configFile: path.join(root, 'vite.config.ts') });
await server.listen();
const url = server.resolvedUrls?.local?.[0] ?? 'http://localhost:5173/';
console.log(`[dev] renderer ready at ${url}`);

const onRebuild = {
  name: 'mindspace-restart',
  setup(build) {
    let first = true;
    build.onEnd((result) => {
      if (first) {
        first = false;
        return;
      }
      if (result.errors.length === 0) {
        console.log('[dev] electron bundle changed, restarting…');
        scheduleRestart(url);
      }
    });
  },
};

const base = {
  bundle: true,
  platform: 'node',
  target: 'node22',
  format: 'cjs',
  external: ['electron'],
  sourcemap: 'inline',
  logLevel: 'info',
  define: { 'process.env.NODE_ENV': '"development"' },
};

const ctxMain = await context({
  ...base,
  entryPoints: [path.join(root, 'electron/main.ts')],
  outfile: mainOut,
  plugins: [onRebuild],
});
const ctxPreload = await context({
  ...base,
  entryPoints: [path.join(root, 'electron/preload.ts')],
  outfile: preloadOut,
  plugins: [onRebuild],
});

await ctxMain.rebuild();
await ctxPreload.rebuild();
startElectron(url);

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
