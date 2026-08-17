import { spawn } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';

const developmentUrl = 'http://127.0.0.1:4173';

/**
 * שער גרסה מפורש. `engines` ב־package.json הוא אזהרה בלבד ב־npm, ולכן גרסה ישנה
 * הייתה נכשלת בהמשך עם שגיאה סתומה. כאן היא נכשלת מיד, עם המספר שנמצא בפועל.
 */
const MINIMUM_NODE = [20, 12];
const [major, minor] = process.versions.node.split('.').map(Number);
if (major < MINIMUM_NODE[0] || (major === MINIMUM_NODE[0] && minor < MINIMUM_NODE[1])) {
  console.error(
    `נדרש Node ${MINIMUM_NODE.join('.')} ומעלה כדי להריץ את סביבת הפיתוח; נמצא Node ${process.versions.node}.`,
  );
  process.exit(1);
}

const electronExecutable = process.platform === 'win32'
  ? path.resolve('node_modules', 'electron', 'dist', 'electron.exe')
  : path.resolve('node_modules', '.bin', 'electron');

/**
 * Vite is started through the current Node binary and not through `npm run dev`.
 *
 * Since the Node security fix (18.20.2 / 20.12.2 and later) spawning a `.cmd`
 * shim without `shell: true` throws `EINVAL`, which is exactly what
 * `spawn('npm.cmd', …)` did here on every Windows machine running a current
 * Node. Calling `vite.js` directly removes both the shim and the extra npm
 * process that used to sit between this script and the dev server.
 */
const viteEntry = path.resolve('node_modules', 'vite', 'bin', 'vite.js');
const vite = spawn(process.execPath, [viteEntry], { stdio: 'inherit' });
let electron;
let stopping = false;

async function waitForRenderer() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    if (vite.exitCode !== null) throw new Error('שרת הפיתוח של Vite נסגר לפני שהספיק לעלות.');
    try {
      const response = await fetch(developmentUrl);
      if (response.ok) return;
    } catch {
      // The local renderer is still starting.
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  throw new Error('The local Three.js renderer did not start in time.');
}

/**
 * `child.kill()` signals only the direct child. Vite spawns its own workers, and
 * on Windows an unkilled tree keeps port 4173 bound — so `Ctrl+C` used to leave
 * an orphan that blocked the next run. `taskkill /T` removes the whole tree.
 */
function killTree(child) {
  if (!child || child.killed || child.exitCode !== null) return;
  if (process.platform === 'win32' && child.pid !== undefined) {
    spawn('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    return;
  }
  child.kill('SIGTERM');
}

function stop() {
  if (stopping) return;
  stopping = true;
  killTree(electron);
  killTree(vite);
}

try {
  await waitForRenderer();
  /** @type {NodeJS.ProcessEnv} */
  const environment = { ...process.env, VITE_DEV_SERVER_URL: developmentUrl };
  delete environment.ELECTRON_RUN_AS_NODE;
  electron = spawn(electronExecutable, ['.'], { stdio: 'inherit', env: environment });
  electron.on('exit', (code) => {
    stop();
    process.exit(code ?? 0);
  });
} catch (error) {
  stop();
  throw error;
}

process.on('SIGINT', () => {
  stop();
  process.exit(0);
});
process.on('SIGTERM', () => {
  stop();
  process.exit(0);
});
