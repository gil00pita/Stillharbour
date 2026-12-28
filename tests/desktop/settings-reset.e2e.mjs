import assert from 'node:assert/strict';
import { browser, $ } from '@wdio/globals';

describe('Settings reset · isolated desktop session', () => {
  it('checks the phrase natively and lets the user cancel without losing the catalog', async () => {
    const invoke = (command, request) =>
      browser.tauri.execute(
        async ({ core }, command, request) => core.invoke(command, { request }),
        command,
        request,
      );
    await $('.sidebar button[aria-label="Settings"]').waitForEnabled();
    const { data: before } = await invoke('foundation_request', { kind: 'status' });
    const { data: library } = await invoke('library_request', { kind: 'status' });
    await $('.sidebar button[aria-label="Settings"]').click();
    await $('button=Review reset').waitForEnabled();
    await $('button=Review reset').click();
    const entry = await $('section[aria-labelledby="danger-zone-title"] input');
    const submit = await $('button=Clear all app data');
    assert.equal(await submit.isEnabled(), false);
    await entry.setValue('RESET');
    await submit.waitForEnabled();
    assert.ok(await submit.isDisplayed({ withinViewport: true }));
    await browser.saveScreenshot('.context/settings-reset.png');
    await $('section[aria-labelledby="danger-zone-title"]').$('button=Cancel').click();
    await $('button=Review reset').waitForEnabled();
    await $('button=Review reset').click();
    await browser.keys('Escape');
    await $('button=Review reset').waitForEnabled();
    await assert.rejects(() =>
      invoke('foundation_request', {
        kind: 'reset_app_data',
        catalog_id: before.catalogId,
        revision: library.revision,
        confirmation: 'wrong',
      }),
    );
    const { data: after } = await invoke('foundation_request', { kind: 'status' });
    assert.equal(after.catalogId, before.catalogId);
    assert.equal(
      (await invoke('library_request', { kind: 'status' })).data.revision,
      library.revision,
    );
  });
});
