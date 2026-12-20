import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { parse } from 'yaml';

const { jobs } = parse(readFileSync('.github/workflows/check.yml', 'utf8'));
const { scripts } = JSON.parse(readFileSync('package.json', 'utf8'));

for (const [platform, runner] of [
  ['macos', 'macos-15'],
  ['windows', 'windows-latest'],
]) {
  test(`native (${runner}) requires all independent suites and keeps the local checks`, () => {
    const gate = jobs[platform];
    assert.equal(gate.name, `native (${runner})`);
    assert.equal(gate.if, 'always()');
    const suites = gate.needs.map((id) => jobs[id]);
    assert.equal(new Set(gate.needs).size, 4);
    const commands = [];
    for (const suite of suites) {
      assert.equal(suite['runs-on'], runner);
      assert.equal(suite.needs, undefined);
      assert.equal(suite['continue-on-error'], undefined);
      const upload = suite.steps.find((step) => step.uses?.startsWith('actions/upload-artifact@'));
      assert.equal(upload.if, 'always()');
      assert.ok(upload.with.name.includes('github.job'));
      for (const step of suite.steps.filter((step) => step.run)) {
        assert.equal(step['continue-on-error'], undefined);
        assert.equal(step.if, undefined);
        commands.push(step.run);
      }
    }
    const required = scripts.check
      .split(' && ')
      .flatMap((command) =>
        command === 'npm run rust:check'
          ? [command + ' -- --tests-only', command + ' -- --lint-only']
          : [command],
      );
    for (const command of [
      ...required,
      'npm run release:check',
      'npm run desktop:test:build',
      'npm run desktop:test',
      'npm run desktop:test:catalog',
      'npm run native:cross-volume',
    ]) {
      assert.equal(commands.filter((value) => value === command).length, 1, command);
    }
    assert.equal(commands.filter((value) => value.includes('--ignored')).length, 5);
    assert.ok(commands.some((value) => value.endsWith('catalog_restore -- --include-ignored')));
  });
}
