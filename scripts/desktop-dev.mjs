import { spawn } from 'node:child_process';
import path from 'node:path';
import process from 'node:process';

const developmentUrl = 'http://127.0.0.1:4173';
const npmExecutable = process.platform === 'win32' ? 'npm.cmd' : 'npm';
const electronExecutable = process.platform === 'win32'
  ? path.resolve('node_modules', 'electron', 'dist', 'electron.exe')
  : path.resolve('node_modules', '.bin', 'electron');
const vite = spawn(npmExecutable, ['run', 'dev'], { stdio: 'inherit' });
let electron;

async function waitForRenderer() {
  for (let attempt = 0; attempt < 100; attempt += 1) {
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

function stop() {
  if (electron && !electron.killed) electron.kill();
  if (!vite.killed) vite.kill();
}

try {
  await waitForRenderer();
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

process.on('SIGINT', stop);
process.on('SIGTERM', stop);
