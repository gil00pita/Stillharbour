import assert from 'node:assert/strict';
import { browser, $ } from '@wdio/globals';
import { native } from './m5-metadata-helpers.mjs';
import { photoControlsReady } from './photo-controls-ready.mjs';
import {
  assertViewerCanvasFocus,
  assertViewerControlsBar,
  zoomToMaximum,
} from './viewer-controls.mjs';

const toastSelector = '[data-scope="toast"][data-part="root"]';
const previewError = 'The requested preview asset is unavailable.';
const photo = 'Generated-16.png';
const opener = `.asset-open[aria-label="Open ${photo}"]`;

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
  await $('button=Import photo folder').click();
  await $(toastSelector).waitForDisplayed();
  assert.equal(await $(`${toastSelector} [data-part="description"]`).getText(), message);
  await $('button[aria-label="Photos"]').click();
  // Keep the same tile mounted when the gallery reflows at the minimum width.
  await $('input[aria-label="Search filenames, dates or places"]').setValue(photo);
  await browser.waitUntil(() =>
    browser.execute((selector) => {
      const image = document.querySelector(`${selector} img`);
      return document.querySelectorAll('.asset-open').length === 1 && image?.naturalWidth > 0;
    }, opener),
  );
  await $(opener).click();
  await $('.photo-viewer[open]').waitForDisplayed();
}

describe('Viewer controls after an expected generated-preview error', () => {
  it('acknowledges the fixture notification before testing targets and preserves unexpected errors', async function () {
    this.timeout(95000);
    await $('.welcome button.primary').waitForEnabled({ timeout: 30000 });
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
    await browser.waitUntil(
      async () =>
        photoControlsReady(
          (await native({ kind: 'status' })).data,
          await browser.execute(() => ({
            count: Number(document.querySelector('.collection-main')?.dataset.feedCount ?? 0),
            preparing: Boolean(document.querySelector('.preparation-banner')),
          })),
        ),
      { timeout: 45000, timeoutMsg: 'Generated viewer gallery did not finish preparation' },
    );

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
        await assertViewerControlsBar(observations);
        assert.equal(await $(toastSelector).isExisting(), false);
      }
    }
    assert.deepEqual(observations.viewerPreviewErrorsAcknowledged, [previewError]);
    const themes = await browser.execute(() => {
      const root = document.documentElement;
      const previous = root.className;
      try {
        return ['light', 'dark'].map((theme) => {
          root.classList.remove('light', 'dark');
          root.classList.add(theme);
          const style = (selector) => getComputedStyle(document.querySelector(selector));
          const sidebar = style('#app-sidebar').backgroundColor;
          const header = style('.viewer-toolbar');
          const controls = style('.viewer-controls');
          return {
            sidebar,
            header: header.backgroundColor,
            controls: controls.backgroundColor,
            title: header.color,
            icons: controls.color,
          };
        });
      } finally {
        root.className = previous;
      }
    });
    assert.notEqual(themes[0].sidebar, themes[1].sidebar);
    assert.notEqual(themes[0].title, themes[1].title);
    for (const theme of themes) {
      assert.equal(theme.header, theme.sidebar);
      assert.equal(theme.controls, theme.sidebar);
      assert.equal(theme.icons, theme.title);
    }
    await assertViewerCanvasFocus();
    for (const [direction, clockwise] of [
      ['right', true],
      ['left', false],
    ]) {
      const rotate = $(`button[aria-label="Rotate ${direction}"]`);
      await rotate.waitForEnabled();
      await rotate.click();
      await browser.waitUntil(() =>
        browser.execute((clockwise) => {
          const viewer = document.querySelector('.photo-viewer');
          const image = [...viewer.querySelectorAll('.viewer-canvas img')]
            .reverse()
            .find((item) => item.complete && item.naturalWidth);
          if (
            !image ||
            !viewer
              .querySelector('.viewer-toolbar [role="status"]')
              ?.textContent.includes('saved in catalog')
          )
            return false;
          const matrix = new DOMMatrix(getComputedStyle(image).transform);
          const bounds = image.getBoundingClientRect();
          const frame = viewer.querySelector('.viewer-image-frame').getBoundingClientRect();
          return (
            Math.abs(matrix.b - (clockwise ? 1 : 0)) < 0.001 &&
            Math.abs(bounds.width - frame.width) < 1 &&
            Math.abs(bounds.height - frame.height) < 1
          );
        }, clockwise),
      );
      await assertViewerControlsBar(observations);
      if (clockwise) {
        await $('.viewer-back').click();
        await $('.photo-viewer').waitForExist({ reverse: true });
        await $(`${opener} .photo-layers[data-turns="1"]`).waitForDisplayed();
        await $(opener).click();
        await $('.photo-viewer[open]').waitForDisplayed();
        await $('button[aria-label="Info"]').click();
        await assertViewerControlsBar(observations);
        assert.equal(
          await browser.execute(() => {
            const image = document.querySelector('.viewer-canvas img');
            return new DOMMatrix(getComputedStyle(image).transform).b;
          }),
          1,
        );
      }
    }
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
    await $('button[aria-label="Info"]').click();
    await $('.photo-viewer .inspector').waitForExist({ reverse: true });
    await $('button[aria-label="Full screen"]').click();
    await $('.photo-viewer[data-fullscreen=true]').waitForDisplayed();
    await browser.saveScreenshot('.context/screenshots/viewer-fullscreen.png');
    await browser.waitUntil(() =>
      browser.execute(() => {
        const viewer = document.querySelector('.photo-viewer');
        const bounds = viewer.getBoundingClientRect();
        return (
          Math.abs(bounds.left) < 1 &&
          Math.abs(bounds.width - innerWidth) < 1 &&
          viewer.contains(document.elementFromPoint(3, innerHeight / 2))
        );
      }),
    );
    await browser.keys('Escape');
    await $('.photo-viewer[data-fullscreen=false]').waitForDisplayed();
    await $('button[aria-label="More options"]').click();
    await $('[role="menuitem"][data-value="print"]').waitForDisplayed();
    await browser.saveScreenshot('.context/screenshots/viewer-options.png');
    await browser.keys('Escape');
    await $('[role="menuitem"][data-value="print"]').waitForExist({ reverse: true });
    assert.equal(
      await browser.execute(() => document.querySelector('.photo-viewer[open]')?.dataset.motion),
      'open',
      'Escape should dismiss the options menu and leave the photo open',
    );
    await $('button[aria-label="Recognize text"]').waitForEnabled();
    await $('button[aria-label="Recognize text"]').click();
    await browser.waitUntil(
      () =>
        browser.execute(() => {
          const result = document.querySelector('[aria-label="Recognized text"]');
          return (
            (result && !result.textContent.includes('Recognizing text…')) ||
            !!document
              .querySelector('.viewer-notice')
              ?.textContent.includes('Text recognition is unavailable')
          );
        }),
      { timeout: 15000, timeoutMsg: 'No local OCR result or system language diagnostic' },
    );
    if (await $('button[aria-label="Close recognized text"]').isExisting()) {
      await $('button[aria-label="Close recognized text"]').click();
    }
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
      assertViewerControlsBar(),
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
