import assert from 'node:assert/strict';
import { browser, $ } from '@wdio/globals';

describe('Generated movies and tagged image', () => {
  it('scans default extensions and displays cached video frames and camera details', async function () {
    this.timeout(90000);
    const selection = await browser.tauri.execute(({ core }) =>
      core.invoke('test_library_fixture', { verify: false, media: true }),
    );
    await browser.execute((selection) => {
      window.__wdio_mocks__ ??= {};
      window.__wdio_mocks__.foundation_request = () => ({ kind: 'directory', data: selection });
    }, selection);
    await $('.welcome button.primary').click();
    await $('.selected-folder').waitForDisplayed();
    await $('.root-setup input[required]').setValue('Generated movies');
    await $('button=Save & Start scanning').click();
    const tile = (name) => `.asset-open[aria-label="Open ${name}"]`;
    for (const name of ['Pattern.MP4', 'Motion.AVI', 'Camera.jpg']) {
      await browser.waitUntil(
        async () =>
          browser.execute(
            (selector) =>
              Array.from(document.querySelectorAll(selector + ' img')).some((img) => {
                const style = getComputedStyle(img);
                return (
                  img.complete &&
                  img.naturalWidth === 64 &&
                  img.src.includes('/256/') &&
                  style.filter === 'none' &&
                  style.opacity === '1' &&
                  style.transitionDuration === '0s'
                );
              }),
            tile(name),
          ),
        { timeout: 45000, timeoutMsg: 'Expected a generated preview for ' + name },
      );
    }
    await browser.saveScreenshot('.context/screenshots/video-gallery.png');
    for (const [name, codec] of [
      ['Pattern.MP4', 'H.264'],
      ['Motion.AVI', 'Motion JPEG'],
      ['Camera.jpg', null],
    ]) {
      const button = await $(tile(name));
      assert.equal(await button.$('.video-badge').isExisting(), Boolean(codec));
      await button.click();
      await $('.photo-viewer[open]').waitForDisplayed();
      if (codec) {
        await browser.waitUntil(async () =>
          browser.execute(() => document.querySelector('.video-preview img')?.naturalWidth === 64),
        );
        assert.equal(await $('.photo-viewer .original-image').isExisting(), false);
      }
      if (!(await $('.photo-viewer .inspector').isExisting()))
        await $('button[aria-label="Info"]').click();
      const fields = await $('.photo-viewer .inspector dl');
      await fields.waitForDisplayed();
      assert.equal(
        await $('.photo-viewer .inspector h2').getText(),
        codec ? 'Video details' : 'Photo details',
      );
      const text = await fields.getText();
      for (const value of codec
        ? [codec, '0:01', '2 fps']
        : ['Canon Test', 'f/2.8', '1/125 s', '50 mm', '400', 'Prime 50mm']) {
        assert.ok(text.includes(value), `Missing ${value} in ${text}`);
      }
      await browser.saveScreenshot(`.context/screenshots/media-${name}.png`);
      await $(
        codec
          ? 'button[aria-label="Close video preview"]'
          : 'button[aria-label="Close photo viewer"]',
      ).click();
      await $('.photo-viewer[open]').waitForExist({ reverse: true });
    }
    const result = await browser.tauri.execute(({ core }) =>
      core.invoke('test_library_fixture', { verify: true }),
    );
    assert.equal(result.verifiedFiles, 3);
  });
});
