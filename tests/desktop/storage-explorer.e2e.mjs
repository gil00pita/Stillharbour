import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { browser, $, $$ } from '@wdio/globals';

describe('Storage explorer · generated native observations', () => {
  it('filters and inspects proportional maps while preserving totals and originals', async function () {
    this.timeout(120000);
    await mkdir('.context/storage-native', { recursive: true });
    const invoke = (command, args) =>
      browser.tauri.execute(
        async ({ core }, command, args) => core.invoke(command, args),
        command,
        args,
      );
    await $('.welcome button.primary').waitForEnabled({ timeout: 30000 });
    const selection = await invoke('test_library_fixture', { verify: false });
    await browser.execute((selection) => {
      window.__wdio_mocks__ ??= {};
      window.__wdio_mocks__.foundation_request = () => ({ kind: 'directory', data: selection });
    }, selection);
    await $('.welcome button.primary').click();
    await $('.selected-folder').waitForDisplayed();
    await $('.root-setup input[required]').setValue('Generated storage smoke');
    await $('button=Save & Start scanning').click();
    await $('.asset-open', { strict: false }).waitForDisplayed({ timeout: 45000 });
    await $('button[aria-label="Storage"]').click();
    await $('.inspection-controls button.primary:enabled').waitForDisplayed();
    assert.equal(await $('button=Scan settings').isExisting(), false);
    await $('button=Measure storage').click();
    await $('.storage-explorer').waitForExist({ timeout: 45000 });
    await $('button=Scan settings').click();
    await $('dialog[aria-label="Storage measurement"]').$('button=Close').click();
    assert.equal(await $('button=Scan settings').isFocused(), true);
    assert.equal(
      await browser.execute(() => {
        const content = document.querySelector('.inspection-content');
        // Incomplete measurements can still display a warning above the overview.
        return (
          Boolean(content?.querySelector(':scope > .storage-explorer')) &&
          !content.innerText.includes('Latest scan finished') &&
          !content.querySelector(':scope > p time') &&
          !content.querySelector('.inspection-setup, .inspection-job, .inspection-coverage')
        );
      }),
      true,
    );
    const jobs = await invoke('library_request', { request: { kind: 'inspection_jobs' } });
    const job = jobs.data.find((job) => job.input.task.kind === 'storage');
    assert(['completed', 'partial'].includes(job.state), job.message);
    const search = await $('.app-page-header input[type="search"]');
    const filter = await $('.app-page-header button[aria-controls="storage-filter-panel"]');
    await search.waitForDisplayed();
    await filter.waitForDisplayed();
    await $('.storage-capacity').waitForDisplayed();
    assert.equal((await $$('.storage-overview .storage-bar')).length, 1);
    await $('.storage-bar[aria-label="Drive capacity by file type"]').waitForDisplayed();
    const overview = await $('.storage-overview').getText();
    assert.match(overview, /of .+ used/);
    assert.match(overview, /Other used space/);
    assert.match(overview, /Available/);
    const geometry = () =>
      browser.execute(() =>
        [...document.querySelectorAll('.storage-tile')].map((tile) => [
          tile.style.left,
          tile.style.top,
          tile.style.width,
          tile.style.height,
        ]),
      );
    const before = await geometry();
    assert(before.length > 0);
    const choose = (label, value) =>
      browser.execute(
        (label, value) => {
          const field = [
            ...document.querySelectorAll(
              '.storage-explorer [data-scope="field"][data-part="root"]',
            ),
          ].find((field) => field.querySelector('label')?.textContent === label);
          const select = field.querySelector('select');
          select.value = value;
          select.dispatchEvent(new Event('change', { bubbles: true }));
        },
        label,
        value,
      );
    await choose('Colour mode', 'Age');
    assert.deepEqual(await geometry(), before);
    await search.setValue('no-such-generated-file');
    await $('.storage-empty').waitForDisplayed();
    await search.clearValue();
    await $('.storage-tile', { strict: false }).waitForDisplayed();
    await filter.click();
    const sidebar = '#storage-filter-panel';
    await $(sidebar).waitForDisplayed();
    assert.equal((await $$(sidebar + ' [role="radiogroup"]')).length, 4);
    assert.equal((await $$(sidebar + ' select')).length, 0);
    const camera = await $(sidebar + ' label:has(input[value="Not camera media"])');
    await camera.click();
    await browser.waitUntil(async () => camera.$('input').isSelected());
    await browser.saveScreenshot('.context/storage-native/storage-filters.png');
    await $(sidebar).$('button=Apply filters').click();
    await $('.storage-chips button[aria-label="Remove camera filter"]').waitForDisplayed();
    assert.equal(await filter.isFocused(), true);
    assert.equal(await $('.storage-overview').getText(), overview);
    await filter.click();
    await $(sidebar).$('button=Reset filters').click();
    await $(sidebar).$('button=Apply filters').click();
    await $('.storage-chips').waitForExist({ reverse: true });
    await $('.storage-tile', { strict: false }).click();
    await $('.storage-inspector > h3').waitForDisplayed();
    assert((await $('.storage-inspector').getText()).includes('Last modified'));
    await $('.storage-toolbar').$('button=List').click();
    const rows = await browser.execute(() =>
      [...document.querySelectorAll('.storage-table tbody tr')].map((row) =>
        row.children[1].getAttribute('data-bytes'),
      ),
    );
    assert(rows.length > 0);
    assert(rows.every((bytes, index) => index === 0 || BigInt(bytes) <= BigInt(rows[index - 1])));
    await $('.storage-toolbar').$('button=Map').click();
    for (const [width, height] of [
      [2048, 1000],
      [660, 560],
    ]) {
      await browser.setWindowSize(width, height);
      await $('.storage-capacity').scrollIntoView({ block: 'start' });
      const widths = await browser.execute(() => {
        const content = document.querySelector('.inspection-content');
        const style = getComputedStyle(content);
        return {
          available:
            content.clientWidth - parseFloat(style.paddingLeft) - parseFloat(style.paddingRight),
          panel: document.querySelector('.storage-capacity').getBoundingClientRect().width,
          search: document.querySelector('.app-page-header .fixed-search').getBoundingClientRect()
            .width,
          overflow:
            document.querySelector('.app-page-header').scrollWidth >
            document.querySelector('.app-page-header').clientWidth,
        };
      });
      assert(Math.abs(widths.panel - widths.available) <= 1, JSON.stringify(widths));
      assert(widths.search > 80 && !widths.overflow, JSON.stringify(widths));
      assert.equal(
        await browser.execute(() => document.documentElement.scrollWidth <= innerWidth),
        true,
      );
      await browser.saveScreenshot(`.context/storage-native/storage-${width}.png`);
      await filter.click();
      await $(sidebar).waitForDisplayed();
      await browser.keys('Escape');
      await $(sidebar).waitForExist({ reverse: true });
      assert.equal(await filter.isFocused(), true);
    }
    await browser.setWindowSize(1180, 780);
    await $('button=Scan settings').click();
    await $('dialog[aria-label="Storage measurement"] .inspection-job').waitForDisplayed();
    const updated = await $('dialog[aria-label="Storage measurement"] time');
    assert.match(await updated.getText(), /just now|\d+ min ago/);
    assert(await updated.getAttribute('title'));
    await browser.keys('Escape');
    await $('dialog[aria-label="Storage measurement"]').waitForExist({ reverse: true });
    assert.equal(await $('button=Scan settings').isFocused(), true);
    await $('.storage-toolbar').$('button=Map').click();
    assert.equal(await $('.storage-workspace details').isExisting(), false);
    assert.doesNotMatch(await $('.storage-workspace').getText(), /Area represents logical size/);
    await $('.storage-map-group > button', { strict: false }).click();
    await $('.storage-inspector').$('button=Open folder').click();
    const parent = await $('.storage-breadcrumbs').$('button=Parent folder');
    await parent.waitForEnabled();
    await parent.click();
    await $('.storage-breadcrumbs').waitForExist({ reverse: true });
    await $(
      '.storage-map-group > button[aria-label^="Generated storage smoke:"]',
    ).waitForDisplayed();
    const verified = await invoke('test_library_fixture', { verify: true });
    assert(verified.verifiedFiles > 20);
    await writeFile(
      '.context/storage-native/receipt.json',
      JSON.stringify(
        {
          job,
          displayedByteCounts: rows,
          verified,
          geometryPreserved: true,
          physicalTotalsPreserved: true,
          productionMutation: false,
        },
        null,
        2,
      ),
    );
  });
});
