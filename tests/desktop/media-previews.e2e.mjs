import assert from 'node:assert/strict';
import { browser, $ } from '@wdio/globals';

describe('Generated movies and tagged image', () => {
  it('scans default extensions, plays and seeks a movie, and displays camera details', async function () {
    this.timeout(90000);
    await $('.welcome button.primary').waitForEnabled({ timeout: 30000 });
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
    assert.equal(await $('video').isExisting(), false);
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
        await browser.waitUntil(
          async () =>
            browser.execute(
              () =>
                document.querySelector('.video-preview video')?.readyState >= 1 ||
                (document.querySelector('.video-preview img')?.naturalWidth === 64 &&
                  Boolean(document.querySelector('.video-preview input[type="range"]'))),
            ),
          { timeout: 15000, timeoutMsg: 'No video metadata or fallback poster for ' + name },
        );
        assert.equal(await $('.photo-viewer .original-image').isExisting(), false);
        assert.equal(await $('.viewer-zoom').isExisting(), false);
        if (name === 'Pattern.MP4' || (await $('.video-preview video').isExisting())) {
          const info = await browser.execute(() => {
            const video = document.querySelector('.video-preview video');
            if (!video) return null;
            return [
              video.controls,
              video.paused,
              video.videoWidth,
              video.duration,
              video.getBoundingClientRect().bottom <=
                document.querySelector('.viewer-actions').getBoundingClientRect().top,
            ];
          });
          assert.deepEqual(
            info,
            [true, true, 64, 1, true],
            name + ' should be playable with unobstructed controls',
          );
          await browser.execute(() => {
            const video = document.querySelector('video');
            video.muted = true;
            video.volume = 0.5;
            void video.play();
          });
          await browser.waitUntil(async () =>
            browser.execute(() => document.querySelector('video')?.currentTime > 0.05),
          );
          await browser.execute(() => {
            const video = document.querySelector('video');
            video.pause();
            video.currentTime = 0.6;
          });
          await browser.waitUntil(async () =>
            browser.execute(() => {
              const video = document.querySelector('video');
              return (
                video?.paused &&
                !video.seeking &&
                video.readyState >= 2 &&
                Math.abs(video.currentTime - 0.6) < 0.05
              );
            }),
          );
          if (name === 'Pattern.MP4') {
            const audio = await browser.execute(() => {
              const video = document.querySelector('video');
              return { volume: video.volume, decoded: video.webkitAudioDecodedByteCount ?? null };
            });
            assert.equal(audio.volume, 0.5);
            if (audio.decoded !== null) assert.ok(audio.decoded > 0, 'Expected decoded audio');
          }
        } else {
          const position = await $('.video-preview input[type="range"]');
          assert.equal(await position.getValue(), '0');
          assert.equal(await position.getAttribute('max'), '1');
          const frame = await $('.video-preview img');
          const first = await frame.getAttribute('src');
          await $('button=Play').click();
          await browser.waitUntil(async () => (await position.getValue()) === '1');
          assert.notEqual(await frame.getAttribute('src'), first);
          await $('button=Play').waitForDisplayed();
          // The embedded driver synthesizes key events without the native
          // range input default action. Use the same input path as Display.
          await browser.execute(() => {
            const slider = document.querySelector('.video-preview input[type="range"]');
            Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(
              slider,
              0,
            );
            slider.dispatchEvent(new Event('input', { bubbles: true }));
          });
          await browser.waitUntil(async () => (await frame.getAttribute('src')) === first);
          assert.equal(await position.getValue(), '0');
          assert.equal(await $('button=Prepare playback copy').isExisting(), false);
          assert.equal(await $('.video-preview .viewer-quality').isExisting(), false);
        }
      }
      if (!(await $('.photo-viewer .inspector').isExisting()))
        await $('button[aria-label="Info"]').click();
      if (name === 'Pattern.MP4') {
        const position = await browser.execute(() => document.querySelector('video')?.currentTime);
        assert.ok(Math.abs(position - 0.6) < 0.05, 'Info must preserve the playback position');
      }
      const fields = await $('.photo-viewer .inspector dl');
      await fields.waitForDisplayed();
      assert.equal(
        await $('.photo-viewer .inspector h2').getText(),
        codec ? 'Video details' : 'Photo details',
      );
      const text = await fields.getText();
      if (name === 'Pattern.MP4') assert.ok(text.includes('AAC'), 'Expected an AAC track in Info');
      for (const value of codec
        ? [codec, '0:01', '2 fps']
        : ['Canon Test', 'f/2.8', '1/125 s', '50 mm', '400', 'Prime 50mm']) {
        assert.ok(text.includes(value), `Missing ${value} in ${text}`);
      }
      await browser.saveScreenshot(`.context/screenshots/media-${name}.png`);
      await $(
        codec
          ? 'button[aria-label="Close video player"]'
          : 'button[aria-label="Close photo viewer"]',
      ).click();
      await $('.photo-viewer[open]').waitForExist({ reverse: true });
      assert.equal(await $('video').isExisting(), false);
    }
    const result = await browser.tauri.execute(({ core }) =>
      core.invoke('test_library_fixture', { verify: true }),
    );
    assert.equal(result.verifiedFiles, 3);
  });
});
