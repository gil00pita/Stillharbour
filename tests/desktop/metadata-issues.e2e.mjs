import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import { browser, $ } from '@wdio/globals';
import { assertPhotoToolbarActions } from './photo-toolbar.mjs';

describe('Review photo metadata · disposable generated portraits', () => {
  it('keeps the info scroll position, updates one photo and returns to the same filtered list', async function () {
    this.timeout(120000);
    await mkdir('.context/metadata-issues', { recursive: true });
    const invoke = (command, args) =>
      browser.tauri.execute(
        async ({ core }, command, args) => core.invoke(command, args),
        command,
        args,
      );
    const library = async (request) => (await invoke('library_request', { request })).data;
    const selection = await invoke('test_library_fixture', { verify: false, people: true });
    await browser.execute((selection) => {
      window.__wdio_mocks__ ??= {};
      window.__wdio_mocks__.foundation_request = () => ({ kind: 'directory', data: selection });
    }, selection);
    await $('.welcome button.primary').waitForEnabled();
    await $('.welcome button.primary').click();
    await $('.root-setup input[required]').setValue('Generated portraits');
    await $('button=Save & Start scanning').click();
    const first = () => $('.asset-open', { strict: false });
    await first().waitForDisplayed({ timeout: 45000 });
    await assertPhotoToolbarActions();
    await $('input[aria-label="Search filenames, dates or places"]').setValue('jpg');
    await $('button[aria-controls="library-filter-panel"]').click();
    await $('#library-filter-panel[open]').waitForDisplayed();
    await browser.execute(() => {
      const select = document.querySelector('select[name="metadataIssue"]');
      select.value = 'creator';
      select.dispatchEvent(new Event('change', { bubbles: true }));
      select.scrollIntoView({ block: 'center' });
    });
    await $('button[aria-label="Remove metadata issue filter"]').waitForDisplayed();
    await browser.saveScreenshot('.context/metadata-issues/filters.png');
    await $('button[aria-label="Close filters"]').click();
    const ids = () =>
      browser.execute(() =>
        [...document.querySelectorAll('.asset-viewport [data-asset-id]')].map(
          (el) => el.dataset.assetId,
        ),
      );
    await browser.waitUntil(async () => (await ids()).length === 2, { timeout: 30000 });
    const [one, two] = await ids();
    const detail = (asset_id) => library({ kind: 'detail', asset_id });
    const before = await detail(two);
    assert.ok(before.corrections.issues.includes('creator'));
    await first().click();
    await $('.inspector input[name="creator"]').waitForExist();
    const position = await browser.execute(() => {
      const panel = document.querySelector('.inspector');
      panel.scrollTop = 320;
      return panel.scrollTop;
    });
    assert.ok(position > 0);
    await $('.viewer-next').waitForEnabled();
    await $('.viewer-next').click();
    await browser.waitUntil(() =>
      browser.execute(
        (name) => document.querySelector('.inspector h3')?.textContent === name,
        before.asset.name,
      ),
    );
    assert.equal(
      await browser.execute(() => document.querySelector('.inspector').scrollTop),
      position,
    );
    await browser.saveScreenshot('.context/metadata-issues/editor.png');
    await $('.inspector input[name="creator"]').setValue('Lee');
    await $('.inspector input[name="tags"]').setValue('Portrait');
    await $('button=Save metadata').click();
    await browser.waitUntil(async () => !(await $('.photo-viewer[open]').isExisting()));
    await browser.waitUntil(async () => (await ids()).length === 1);
    assert.deepEqual(await ids(), [one]);
    assert.equal(
      await $('input[aria-label="Search filenames, dates or places"]').getValue(),
      'jpg',
    );
    const after = await detail(two);
    assert.equal(after.corrections.values.creator, 'Lee');
    assert.deepEqual(after.asset.tags, ['Portrait']);
    assert.equal(after.rawMetadata, before.rawMetadata);
    assert.equal((await detail(one)).corrections.version, 0);
    assert.equal((await invoke('test_library_fixture', { verify: true })).verifiedFiles, 3);
  });
});
