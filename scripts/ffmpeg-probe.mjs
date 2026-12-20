// Local generated fixtures only. No downloads or installation into the desktop runtime.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { delimiter, dirname, join, resolve } from 'node:path';

assert.equal(process.platform, 'win32');
assert.equal(process.arch, 'x64');
const root = resolve('.context/video-probe');
const name = 'ffmpeg-n8.1.4-43-gfc652537fd-win64-lgpl-shared-8.1';
const archive = readFileSync(join(root, 'ffmpeg.zip'));
assert.equal(
  createHash('sha256').update(archive).digest('hex'),
  '3fb0f39d042aa5ad724ec7b32286dc25154c1b7843fa973cc46458648cdc022f',
  'Unexpected FFmpeg archive. See docs/DEVELOPMENT.md.',
);
const temp = mkdtempSync(join(root, 'sdk-'));
try {
  const sdk = join(temp, name);
  execFileSync(
    'tar.exe',
    ['-xf', '-', '-C', temp, name + '/include', name + '/lib', name + '/bin'],
    {
      input: archive,
    },
  );
  const target = join(root, 'target');
  mkdirSync(target, { recursive: true });
  const env = {
    ...process.env,
    STILLHARBOUR_FFMPEG_SDK: sdk,
    CARGO_TARGET_DIR: target,
    PATH: [join(sdk, 'bin'), process.env.PATH].join(delimiter),
  };
  const args = ['test', '--locked', '-p', 'stillharbour-core', '--features', 'ffmpeg-probe'];
  execFileSync('cargo', [...args, '--test', 'ffmpeg_probe'], { env, stdio: 'inherit' });
  execFileSync('cargo', [...args, '--lib', 'playback_worker_'], {
    env,
    stdio: 'inherit',
  });
  if (process.argv.includes('--benchmark')) {
    execFileSync('python', ['scripts/ffmpeg-benchmark.py'], { env, stdio: 'inherit' });
  }
} finally {
  assert.equal(dirname(temp), root);
  rmSync(temp, { recursive: true, force: true, maxRetries: 3 });
}
