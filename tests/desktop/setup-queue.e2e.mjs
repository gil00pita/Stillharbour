import assert from 'node:assert/strict';
import { browser, $ } from '@wdio/globals';

describe('First-run queue · generated portraits only', () => {
  it('waits for import, runs both native scans and consumes the requests once', async function () {
    this.timeout(150000);
    const invoke = (command, args) =>
      browser.tauri.execute(
        async ({ core }, command, args) => core.invoke(command, args),
        command,
        args,
      );
    const inspections = async () =>
      (await invoke('library_request', { request: { kind: 'inspection_jobs' } })).data;
    await $('.welcome button.primary').waitForEnabled({ timeout: 30000 });
    const { data } = await invoke('foundation_request', { request: { kind: 'status' } });
    // Seed just the catalog-local handoff normally saved by Create library.
    const key = 'stillharbour.setup.v1.' + data.catalogId;
    await browser.execute((key) => {
      localStorage.setItem(key, JSON.stringify({ pending: ['faces', 'duplicates'] }));
    }, key);
    await browser.refresh();
    await $('.welcome button.primary').waitForEnabled({ timeout: 30000 });
    assert.deepEqual(await inspections(), []);
    const selection = await invoke('test_library_fixture', { verify: false, people: true });
    await browser.execute((selection) => {
      window.__wdio_mocks__ ??= {};
      window.__wdio_mocks__.foundation_request = () => ({ kind: 'directory', data: selection });
    }, selection);
    await $('.welcome button.primary').click();
    await $('.selected-folder').waitForDisplayed();
    await $('.root-setup input[required]').setValue('Generated portraits');
    await $('button=Save & Start scanning').click();
    await $('.asset-open', { strict: false }).waitForDisplayed({ timeout: 45000 });
    await $('button[aria-label="People"]').waitForEnabled({ timeout: 30000 });
    await $('button[aria-label="People"]').click();
    await $('h1=People').waitForDisplayed();
    await $('button=Clear results').waitForDisplayed({ timeout: 65000 });
    assert.match(await $('main').getText(), /2 photos scanned · 0 skipped/);
    await browser.waitUntil(async () => (await inspections())[0]?.state === 'completed');
    const [job] = await inspections();
    assert.equal(job.input.task.kind, 'duplicates');
    assert.equal(job.input.task.options.mode, 'exact_content');
    assert.deepEqual(
      await browser.execute((key) => JSON.parse(localStorage.getItem(key)).pending, key),
      [],
    );
    await browser.refresh();
    await $('button[aria-label="People"]').waitForEnabled({ timeout: 30000 });
    await $('button[aria-label="People"]').click();
    await $('button=Scan changes').waitForEnabled();
    assert.match(await $('main').getText(), /2 photos reused/);
    assert.deepEqual(
      (await inspections()).map((run) => run.id),
      [job.id],
    );
    assert.equal((await invoke('test_library_fixture', { verify: true })).verifiedFiles, 3);
  });
});
