import assert from 'node:assert/strict';
import { browser, $ } from '@wdio/globals';

describe('People · generated portraits only', () => {
  it('matches a face across photos, tags both people in a shared photo and skips video', async function () {
    this.timeout(150000);
    const invoke = (command, args) =>
      browser.tauri.execute(
        async ({ core }, command, args) => core.invoke(command, args),
        command,
        args,
      );
    await $('.welcome button.primary').waitForEnabled({ timeout: 30000 });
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
    await browser.waitUntil(
      async () => {
        const { data } = await invoke('library_request', { request: { kind: 'status' } });
        return (
          data.roots[0]?.fileCount === 3 &&
          data.jobs.every((job) => !['queued', 'running', 'cancel_requested'].includes(job.state))
        );
      },
      { timeout: 45000 },
    );
    await $('button[aria-label="People"]').click();
    const picker = await $('main select').getSize();
    assert.ok(picker.height < 64 && picker.width > picker.height, 'Compact folder picker');
    await $('button=Scan photos').click();
    await $('[aria-label="Face scan progress"]').waitForDisplayed();
    await $('button[aria-label="Photos"]').click();
    await $('.asset-open', { strict: false }).waitForDisplayed();
    await $('button[aria-label="People"]').click();
    await $('button*=Group 1').waitForDisplayed({ timeout: 65000 });
    await $('button=Clear results').waitForDisplayed({ timeout: 65000 });
    assert.match(await $('main').getText(), /2 photos scanned · 0 skipped/);
    assert.match(await $('main').getText(), /2 face groups/);
    const checkGrid = async () => {
      const tiles = await browser.execute(() =>
        Array.from(document.querySelectorAll('main button img'), (image) => {
          const { width, height, top } = image.getBoundingClientRect();
          return { width, height, top };
        }),
      );
      assert.equal(tiles.length, 2);
      assert.ok(Math.abs(tiles[0].top - tiles[1].top) < 2, 'Both portraits share the first row');
      for (const { width, height } of tiles) {
        assert.ok(width >= 80 && width <= 220, 'Portraits have a bounded, readable size');
        assert.ok(
          Math.abs(width - height) < 2,
          `Expected a square face crop, got ${width} × ${height}`,
        );
      }
    };
    await checkGrid();
    await $('button*=2 photos').click();
    await $('button=Show photos').waitForDisplayed();
    await checkGrid();
    await $('button=Show photos').click();
    await browser.waitUntil(async () =>
      browser.execute(() => {
        const images = [...document.querySelectorAll('main button[aria-pressed] img')];
        return images.length === 2 && images.every((image) => image.naturalWidth > 0);
      }),
    );
    await $('button[aria-label="Solo.jpg"]').click();
    await $('button=Tag 1 photo').waitForDisplayed();
    await $('button=Show faces').click();
    await checkGrid();
    await $('button[aria-label="Solo.jpg"]').click();
    await $('main input[placeholder="Enter a name or reuse a tag"]').setValue('Sam');
    await $('button=Tag 2 photos').waitForEnabled();
    await $('button=Tag 2 photos').click();
    await browser.waitUntil(async () => (await $('main').getText()).includes('Tagged 2 photos'));
    await $('button*=Group').click();
    await $('button[aria-label="Together.jpg"]').waitForDisplayed();
    await $('main input[placeholder="Enter a name or reuse a tag"]').setValue('Lee');
    await $('button=Tag 1 photo').waitForEnabled();
    await $('button=Tag 1 photo').click();
    await browser.waitUntil(async () => (await $('main').getText()).includes('Tagged 1 photo'));
    await $('button*=Sam').click();
    await $('button[aria-label="Solo.jpg"]').click();
    await $('main input[placeholder="Enter a name or reuse a tag"]').setValue('Robin');
    await $('button=Replace on 1 photo').click();
    await $('button*=Robin').waitForDisplayed();
    await $('button*=Robin').click();
    await $('button[aria-label="Solo.jpg"]').click();
    await $('button=Remove person from 1 photo').click();
    await $('button*=Group').waitForDisplayed();
    await $('button*=Group').click();
    await $('button=Merge groups').click();
    await $('button*=Sam').click();
    await $('button=Merge 1 photo').click();
    await browser.waitUntil(async () => (await $('main').getText()).includes('Tagged 1 photo'));
    await $('button[aria-label="Albums / Tags"]').click();
    await $('button[aria-label="Sam, 2 photos, From tags"]').waitForDisplayed();
    await $('button[aria-label="Lee, 1 photo, From tags"]').waitForDisplayed();
    const originals = await invoke('test_library_fixture', { verify: true });
    assert.equal(originals.verifiedFiles, 3);
  });
});
