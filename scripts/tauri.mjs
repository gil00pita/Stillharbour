import { run } from './process.mjs';
import { resolve } from 'node:path';
const args = process.argv.slice(2);
if (args.some((argument) => ['build', 'dev'].includes(argument))) {
  const desktopDev = args[0] === 'dev' && process.env.STILLHARBOUR_DESKTOP_DEV === '1';
  const flags = desktopDev ? ['--download', '--missing-only'] : ['--check'];
  run(process.execPath, [resolve('scripts/backup-helpers.mjs'), ...flags]);
}
run(process.execPath, [resolve('node_modules/@tauri-apps/cli/tauri.js'), ...args]);
