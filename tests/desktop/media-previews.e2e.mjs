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
    // Exercise the missing-player notice without changing the host installation.
    await browser.execute(() => {
      window.__wdio_mocks__.foundation_request = ({ request }) => {
        if (request.kind !== 'check_video_support') throw new Error('Unexpected setup request');
        delete window.__wdio_mocks__.foundation_request;
        return {
          kind: 'video_support',
          data: { platform: 'windows', vlc: false, decoder: 'missing' },
        };
      };
    });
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
    const install = await $('button=Get VLC');
    await install.waitForDisplayed();
    await browser.saveScreenshot('.context/screenshots/video-support-missing.png');
    const support = await browser.tauri.execute(({ core }) =>
      core.invoke('foundation_request', { request: { kind: 'check_video_support' } }),
    );
    assert.equal(support.kind, 'video_support');
    const refresh = await $('button=Check again');
    await refresh.click();
    if (
      support.data.vlc &&
      (support.data.platform !== 'windows' || support.data.decoder === 'ready')
    ) {
      await install.waitForExist({ reverse: true, timeout: 10000 });
    }
    const dismiss = await $('button[aria-label="Dismiss video notification"]');
    await dismiss.click();
    await dismiss.waitForExist({ reverse: true });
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
              video.autoplay,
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
            video.playbackRate = 0.5;
          });
          await browser.waitUntil(async () =>
            browser.execute(() => document.querySelector('video')?.currentTime > 0.05),
          );
          const picture = await $('.video-preview video');
          await picture.click();
          await browser.waitUntil(async () =>
            browser.execute(() => {
              const video = document.querySelector('video');
              return video.paused && !video.ended;
            }),
          );
          await picture.click();
          await browser.waitUntil(async () =>
            browser.execute(() => !document.querySelector('video').paused),
          );
          await picture.click();
          await browser.execute(() => {
            document.querySelector('video').currentTime = 0.6;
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
          assert.equal(await position.getAttribute('max'), '1');
          const frame = await $('.video-preview img');
          await browser.waitUntil(async () => (await position.getValue()) === '1');
          const last = await frame.getAttribute('src');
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
          await browser.waitUntil(async () => (await frame.getAttribute('src')) !== last);
          assert.equal(await position.getValue(), '0');
          assert.equal(await $('button=Prepare playback copy').isExisting(), false);
          assert.equal(await $('.video-preview .viewer-quality').isExisting(), false);
        }
      }
      if (codec) {
        assert.equal(await $('button=Open with').isDisplayed(), true);
        await $('.video-preview button[aria-label="Full screen"]').click();
        await $('.photo-viewer[data-fullscreen="true"]').waitForDisplayed();
        assert.equal(await $('.viewer-toolbar').isDisplayed(), false);
        await $('.video-preview button[aria-label="Exit full screen"]').click();
        await $('.viewer-toolbar').waitForDisplayed();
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
    const legacy = await $(tile('Legacy.AVI'));
    await legacy.waitForDisplayed();
    await legacy.click();
    await browser.waitUntil(
      async () =>
        browser.execute(() =>
          Boolean(
            document.querySelector('.video-preview video')?.readyState >= 1 ||
            document.querySelector('.video-preview canvas') ||
            document.querySelector('.video-preview')?.textContent.includes('can’t be decoded here'),
          ),
        ),
      { timeout: 15000 },
    );
    const hasDecoder = await $('.video-preview canvas').isExisting();
    if (hasDecoder) {
      assert.equal(support.data.decoder, 'ready');
      await $('button=Pause').waitForDisplayed({ timeout: 10000 });
      await $('.video-preview canvas').click();
      await $('button=Play').waitForDisplayed();
      await browser.waitUntil(async () =>
        browser.execute(() => {
          const canvas = document.querySelector('.video-preview canvas');
          return (
            canvas &&
            !canvas.hidden &&
            canvas.width === 64 &&
            canvas.height === 48 &&
            canvas
              .getContext('2d')
              .getImageData(0, 0, 64, 48)
              .data.some((v, i) => i % 4 !== 3 && v > 50)
          );
        }),
      );
      await $('button=Mute').click();
      await $('button=Unmute').waitForDisplayed();
      await $('button=Open with').click();
      const vlc = await $('[role="menuitem"][data-value="vlc"]');
      await vlc.waitForDisplayed();
      assert.equal((await vlc.getText()).trim(), 'VLC');
      await browser.saveScreenshot('.context/screenshots/avi-embedded.png');
      await browser.keys('Escape');
      await vlc.waitForDisplayed({ reverse: true });
      await $('.video-preview button[aria-label="Full screen"]').click();
      await $('.photo-viewer[data-fullscreen="true"]').waitForDisplayed();
      await $('.video-preview button[aria-label="Exit full screen"]').click();
      await $('.viewer-toolbar').waitForDisplayed();
      await $('button=Play').click();
      await $('button=Replay').waitForDisplayed({ timeout: 10000 });
      await $('button=Replay').click();
      await $('button=Pause').waitForDisplayed({ timeout: 10000 });
    }
    await $('button[aria-label="Close video player"]').click();
    await $('.video-preview').waitForExist({ reverse: true });

    for (const [name, width, height] of [
      ['Portrait.MP4', 192, 256],
      ['Sunset-PQ.mov', 128, 96],
      ['Sunset-HLG.mov', 128, 96],
    ]) {
      const selector = tile(name);
      await $(selector).waitForDisplayed();
      await browser.waitUntil(
        async () =>
          browser.execute(
            (selector, width, height, expectDecoder) => {
              const tile = document.querySelector(selector);
              const ready = Array.from(tile.querySelectorAll('img')).some(
                (img) => img.complete && img.naturalWidth === width && img.naturalHeight === height,
              );
              return (
                ready ||
                (!expectDecoder && tile.textContent.includes('Open the video to try playback.'))
              );
            },
            selector,
            width,
            height,
            hasDecoder,
          ),
        {
          timeout: 30000,
          timeoutMsg: 'Expected a poster or a playback hint without VLC for ' + name,
        },
      );
    }
    await browser.saveScreenshot('.context/screenshots/video-portrait.png');
    const result = await browser.tauri.execute(({ core }) =>
      core.invoke('test_library_fixture', { verify: true }),
    );
    assert.equal(result.verifiedFiles, 7);
  });
});
