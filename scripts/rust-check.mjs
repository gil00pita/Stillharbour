import { run } from './process.mjs';

const [mode, ...extra] = process.argv.slice(2);
if (extra.length || ![undefined, '--lint-only', '--tests-only'].includes(mode)) {
  throw new Error('Usage: node scripts/rust-check.mjs [--lint-only | --tests-only]');
}
const workspace = [
  '--locked',
  '--workspace',
  '--features',
  'stillharbour-core/fixture-probes,stillharbour-core/copy-workflow,stillharbour-core/backup-workflow',
];
if (mode !== '--tests-only') {
  run('cargo', ['fmt', '--all', '--check']);
  run('cargo', ['clippy', '--locked', '-p', 'stillharbour-core', '--lib', '--', '-D', 'warnings']);
  run('cargo', ['clippy', ...workspace, '--all-targets', '--', '-D', 'warnings']);
}
if (mode !== '--lint-only') run('cargo', ['test', ...workspace]);
