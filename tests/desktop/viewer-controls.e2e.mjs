import assert from 'node:assert/strict';
import { browser, $ } from '@wdio/globals';
import { assertViewerControlsOverlay, zoomToMaximum } from './viewer-controls.mjs';

const toastSelector = '[data-scope="toast"][data-part="root"]';
const previewError = 'The requested preview asset is unavailable.';

async function wheelOverPhoto(deltaY) {
  return browser.execute((deltaY) => {
    const viewport = document.querySelector('.viewer-canvas');
    return viewport.dispatchEvent(
      new WheelEvent('wheel', { deltaY, bubbles: true, cancelable: true }),
    );
  }, deltaY);
}

async function showPickerError(message) {
  await $('button[aria-label="Settings"]').click();
  await browser.execute((message) => {
    window.__wdio_mocks__.foundation_request = () => {
      throw new Error(message);
    };
  }, message);
  await $('button=Add photo folder').click();
  await $(toastSelector).waitForDisplayed();
  assert.equal(await $(`${toastSelector} [data-part="description"]`).getText(), message);
  await $('button[aria-label="Photos"]').click();
  await browser.waitUntil(() =>
    browser.execute(() =>
      [...document.querySelectorAll('.asset img')].some(
        (image) => image.complete && image.naturalWidth > 0,
      ),
    ),
  );
  await browser.execute(() => {
    const tile = [...document.querySelectorAll('.asset')].find((tile) =>
      [...tile.querySelectorAll('img')].some((image) => image.complete && image.naturalWidth > 0),
    );
    tile.querySelector('.asset-open').click();
  });
  await $('.photo-viewer[open]').waitForDisplayed();
}

describe('Viewer controls after an expected generated-preview error', () => {
  it('acknowledges the fixture notification before testing targets and preserves unexpected errors', async function () {
    this.timeout(60000);
    const selection = await browser.tauri.execute(async ({ core }) =>
      core.invoke('test_library_fixture', { verify: false }),
    );
    await browser.execute((selection) => {
      window.__wdio_mocks__ ??= {};
      window.__wdio_mocks__.foundation_request = () => ({ kind: 'directory', data: selection });
    }, selection);
    await $('.welcome button.primary').click();
    await $('.selected-folder').waitForDisplayed();
    await $('.root-setup input[required]').setValue('Generated viewer controls');
    await $('button=Save & Start scanning').click();
    await $('.asset-open', { strict: false }).waitForDisplayed({ timeout: 45000 });

    // Use the existing test-only picker interceptor to reproduce the same
    // application error state seen in CI, without changing files or CSS.
    await showPickerError(previewError);
    const observations = {};
    for (const info of [false, true]) {
      if (info) await $('button[aria-label="Info"]').click();
      for (const [width, height] of [
        [1180, 780],
        [981, 600],
        [851, 600],
        [761, 560],
        [660, 560],
      ]) {
        await browser.setWindowSize(width, height);
        await assertViewerControlsOverlay(observations);
        assert.equal(await $(toastSelector).isExisting(), false);
      }
    }
    assert.deepEqual(observations.viewerPreviewErrorsAcknowledged, [previewError]);
    assert.equal(await wheelOverPhoto(-100), false);
    await $('.viewer-minimap').waitForDisplayed();
    assert.equal(await wheelOverPhoto(100), false);
    await $('.viewer-minimap').waitForExist({ reverse: true });
    await $('button[aria-label="Zoom in"]').click();
    await $('.viewer-minimap').waitForDisplayed();
    await browser.waitUntil(() =>
      browser.execute(() => {
        const viewport = document.querySelector('.viewer-canvas');
        const map = document.querySelector('.viewer-minimap').getBoundingClientRect();
        const marker = document.querySelector('.viewer-minimap span').getBoundingClientRect();
        const bar = document.querySelector('.viewer-controls').getBoundingClientRect();
        const next = document.querySelector('.viewer-next').getBoundingClientRect();
        const expectedWidth = (map.width * viewport.clientWidth) / viewport.scrollWidth;
        const expectedHeight = (map.height * viewport.clientHeight) / viewport.scrollHeight;
        return (
          map.bottom < bar.top &&
          (map.right < next.left || map.top > next.bottom) &&
          Math.abs(marker.width - expectedWidth) < 1 &&
          Math.abs(marker.height - expectedHeight) < 1 &&
          Math.min(marker.width / map.width, marker.height / map.height) < 0.85
        );
      }),
    );
    await zoomToMaximum();
    const maximum = await browser.execute(() => {
      const viewport = document.querySelector('.viewer-canvas');
      const image = [...viewport.querySelectorAll('img')]
        .reverse()
        .find((image) => image.complete && image.naturalWidth > 0);
      const fit = Math.min(
        viewport.offsetWidth / image.naturalWidth,
        viewport.offsetHeight / image.naturalHeight,
      );
      const bounds = image.getBoundingClientRect();
      const scale = Math.max(8, fit * 1.25);
      return {
        width: bounds.width,
        height: bounds.height,
        expectedWidth: image.naturalWidth * scale,
        expectedHeight: image.naturalHeight * scale,
        rendering: getComputedStyle(image).imageRendering,
      };
    });
    assert.equal(maximum.rendering, 'pixelated');
    assert(Math.abs(maximum.width - maximum.expectedWidth) < 1, JSON.stringify(maximum));
    assert(Math.abs(maximum.height - maximum.expectedHeight) < 1, JSON.stringify(maximum));
    await $('button[aria-label="Fit image"]').click();
    await $('.viewer-minimap').waitForExist({ reverse: true });
    await $('.viewer-back').click();
    await $('.photo-viewer').waitForExist({ reverse: true });
    if (process.platform === 'darwin') {
      await browser.execute(() => {
        delete window.__wdio_mocks__.foundation_request;
      });
      await $('button[aria-label="Settings"]').click();
      await $('.settings-defaults-form input[value="zoom"]:checked').waitForExist();
      await browser.execute(() =>
        document.querySelector('.settings-defaults-form input[value="scroll"]').click(),
      );
      await $('.settings-defaults-form input[value="scroll"]:checked').waitForExist();
      await $('button=Save defaults').click();
      await $('.settings-saved').waitForDisplayed();
      const saved = await browser.tauri.execute(async ({ core }) =>
        core.invoke('foundation_request', { request: { kind: 'get_preferences' } }),
      );
      assert.equal(saved.data.photoWheelAction, 'scroll');
    }
    await showPickerError('Generated unexpected catalog failure');
    await assert.rejects(
      assertViewerControlsOverlay(),
      /Unexpected application error before viewer control checks/,
    );
    assert.equal(await $(toastSelector).isDisplayed(), true);
    assert.match(await $(toastSelector).getText(), /Generated unexpected catalog failure/);
    await $('button[aria-label="Dismiss error"]').click();
    await $(toastSelector).waitForExist({ reverse: true });
    if (process.platform === 'darwin') {
      await $('button[aria-label="Zoom in"]').waitForEnabled();
      await $('button[aria-label="Zoom in"]').click();
      await $('.viewer-minimap').waitForDisplayed();
      assert.equal(await wheelOverPhoto(100), true);
      assert.equal(await $('input[aria-label="Preview zoom"]').getValue(), '1');
    }
    const verified = await browser.tauri.execute(async ({ core }) =>
      core.invoke('test_library_fixture', { verify: true }),
    );
    assert(verified.verifiedFiles > 20);
  });
});
