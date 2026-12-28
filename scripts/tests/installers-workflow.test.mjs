import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';

const workflow = parse(readFileSync('.github/workflows/installers.yml', 'utf8'));
const job = workflow.jobs.installer;

test('installer builds only run for version tags and cannot publish releases', () => {
  assert.deepEqual(workflow.on, { push: { tags: ['v[0-9]+.[0-9]+.[0-9]+'] } });
  assert.equal(job.if, 'github.event.deleted == false');
  assert.deepEqual(workflow.permissions, { contents: 'read' });
  assert.equal(job.permissions, undefined);
});

test('each native runner uploads only its installer after production checks', () => {
  assert.equal(job['runs-on'], '${{ matrix.runner }}');
  assert.deepEqual(job.strategy.matrix.include, [
    {
      runner: 'windows-latest',
      bundle: 'nsis',
      executable: 'target/release/stillharbour.exe',
      installer: 'target/release/bundle/nsis/*-setup.exe',
    },
    {
      runner: 'macos-15',
      bundle: 'dmg',
      executable: 'target/release/stillharbour',
      installer: 'target/release/bundle/dmg/*.dmg',
    },
  ]);
  const steps = job.steps;
  const build = steps.findIndex((step) => step.run?.includes('scripts/tauri.mjs build'));
  assert.ok(
    steps.slice(0, build).some((step) => step.run === 'node scripts/backup-helpers.mjs --download'),
  );
  assert.equal(steps[build].env.BUNDLE, '${{ matrix.bundle }}');
  assert.match(steps[build].run, /GITHUB_REF_NAME#v/);
  assert.match(steps[build].run, /--bundles "\$BUNDLE"/);
  assert.match(steps[build].run, /-- --locked/);
  assert.doesNotMatch(steps[build].run, /--debug|--features|desktop-test/);
  assert.deepEqual(steps.slice(build + 1, -1), [
    { run: 'npm run release:check' },
    { run: 'npm run release:smoke -- ${{ matrix.executable }}' },
  ]);
  const upload = steps.at(-1);
  assert.match(upload.uses, /^actions\/upload-artifact@/);
  assert.equal(upload.if, undefined);
  assert.equal(upload.with.path, '${{ matrix.installer }}');
  assert.equal(upload.with.archive, false);
  assert.equal(upload.with['if-no-files-found'], 'error');
});
