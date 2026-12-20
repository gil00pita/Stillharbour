import assert from 'node:assert/strict';
import { browser, $ } from '@wdio/globals';
import { native } from './m5-metadata-helpers.mjs';

describe('Map refresh during a generated library scan', () => {
  it('keeps the original thumbnail while a count grows and another location appears', async function () {
    this.timeout(90000);
    const fixture = await browser.tauri.execute(({ core }) =>
      core.invoke('test_library_fixture', { verify: false, geographic: true }),
    );
    const filter = {
      version: 1,
      includeGlobs: ['Zero.jpg'],
      excludeGlobs: [],
      excludedFolders: [],
      extensions: ['jpg'],
      includeHiddenFiles: false,
      includeHiddenFolders: false,
      minBytes: null,
      maxBytes: null,
      fromDate: null,
      throughDate: null,
    };
    await native({
      kind: 'save_and_scan',
      selection_id: fixture.id,
      label: 'Generated map refresh',
      mode: 'referenced',
      filter,
    });
    await browser.waitUntil(
      async () => {
        const { jobs } = (await native({ kind: 'status' })).data;
        return jobs.length > 0 && jobs.every((job) => ['completed', 'partial'].includes(job.state));
      },
      { timeout: 45000 },
    );
    const [root] = (await native({ kind: 'status' })).data.roots;
    // Keep both the equator and London in view after zooming to separate cells.
    await browser.setWindowSize(900, 820);
    await $('button[aria-label="Map"]').waitForDisplayed();
    await $('button[aria-label="Map"]').click();
    await $('button[aria-label="Zoom in"]').waitForDisplayed();
    await $('button[aria-label="Zoom in"]').click();
    await browser.waitUntil(() =>
      browser.execute(() => {
        const marker = document.querySelector('.map-marker:enabled');
        const image = marker?.querySelector('img');
        return (
          document.querySelector('[aria-label="Zoom out"]:enabled') &&
          marker?.querySelector('.map-marker-count').textContent === '1' &&
          image?.naturalWidth === 256
        );
      }),
    );
    await $('.map-marker').click();
    await browser.waitUntil(() =>
      browser.execute(() => document.querySelector('.map-filmstrip img')?.naturalWidth === 256),
    );
    await browser.execute(() => {
      window.mapScanImages = ['.map-marker img', '.map-filmstrip img'].map((selector) => {
        const image = document.querySelector(selector);
        return { image, src: image.src };
      });
    });
    await native({
      kind: 'scan',
      root_id: root.id,
      filter: { ...filter, includeGlobs: ['Zero.jpg', 'Same.jpg', 'London.jpg'] },
    });
    await browser.waitUntil(
      () =>
        browser.execute(() => {
          const markers = [...document.querySelectorAll('.map-marker:enabled')];
          return (
            markers.length === 2 &&
            markers.every((marker) => marker.querySelector('img')?.naturalWidth > 0) &&
            document.querySelector('.map-marker.selected .map-marker-count')?.textContent === '2' &&
            document.querySelectorAll('.map-filmstrip button:enabled').length === 2
          );
        }),
      { timeout: 30000 },
    );
    assert.ok(
      await browser.execute(() =>
        window.mapScanImages.every(({ image, src }) => image.isConnected && image.src === src),
      ),
    );
    const audit = await browser.tauri.execute(({ core }) =>
      core.invoke('test_library_fixture', { verify: true }),
    );
    assert.equal(audit.verifiedFiles, 9);
  });
});
