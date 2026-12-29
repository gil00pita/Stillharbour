import assert from 'node:assert/strict';
import { browser, $, $$ } from '@wdio/globals';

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
    await $('bdi=Generated portraits').waitForDisplayed();
    assert.match(await $('main').getText(), /3 items/);
    assert.equal(await $('main input[type="radio"]').isExisting(), false);
    await $('button=Scan photos').waitForEnabled();
    await browser.saveScreenshot('.context/screenshots/people-scope.png');
    // Simulate a WebView interruption after the first real detection. The
    // replacement document will get an unmodified Worker prototype.
    await browser.execute(() => {
      const post = Worker.prototype.postMessage;
      let photos = 0;
      Worker.prototype.postMessage = function (message, ...args) {
        if (typeof message === 'string' && ++photos === 2) return;
        return post.call(this, message, ...args);
      };
      window.addEventListener('beforeunload', (event) => event.stopImmediatePropagation(), {
        capture: true,
      });
    });
    await $('button=Scan photos').click();
    await $('[aria-label="Face scan progress"]').waitForDisplayed();
    await $('button[aria-label="Photos"]').click();
    await $('.asset-open', { strict: false }).waitForDisplayed();
    await $('button[aria-label="People"]').click();
    await $('button*=Person 1').waitForDisplayed({ timeout: 65000 });
    const saved = await invoke('library_request', { request: { kind: 'read_people_scan' } });
    assert.equal(saved.data.scanned, 1);
    const status = await invoke('library_request', { request: { kind: 'status' } });
    assert.equal(saved.data.rootId, status.data.roots[0].id);
    assert.ok(saved.data.detections.length);
    await $('button[aria-label="Photos"]').click();
    await $('button[aria-label="Activity"]').click();
    const faceJob = await $('.activity-drawer [data-job-kind="faces"]');
    await faceJob.waitForDisplayed();
    assert.match(await faceJob.getText(), /1 photo scanned/);
    await faceJob.$('[role="progressbar"]').waitForDisplayed();
    await faceJob.$('button=Details').click();
    await faceJob.$('button=Cancel face scan').waitForDisplayed();
    await browser.saveScreenshot('.context/screenshots/people-activity.png');
    await $('button[aria-label="Close activity"]').click();
    await browser.refresh();
    await $('button[aria-label="People"]').waitForEnabled({ timeout: 30000 });
    await $('button[aria-label="People"]').click();
    await $('button=Resume scan').waitForEnabled();
    await $('button=Resume scan').click();
    await $('button=Clear results').waitForDisplayed({ timeout: 65000 });
    assert.equal(
      (await invoke('library_request', { request: { kind: 'read_people_scan' } })).data,
      null,
    );
    assert.match(await $('main').getText(), /2 photos scanned · 0 skipped · (WebGL|CPU)/);
    assert.match(await $('main').getText(), /2 people/);
    await $('button[aria-label="Activity"]').click();
    await $('.activity-drawer [data-job-kind="faces"]').waitForDisplayed();
    assert.match(
      await $('.activity-drawer [data-job-kind="faces"]').getText(),
      /Face scan completed/,
    );
    await $('button[aria-label="Close activity"]').click();
    const checkGrid = async () => {
      await browser.waitUntil(() =>
        browser.execute(() => {
          const images = [...document.querySelectorAll('main button [data-face-portrait] img')];
          return (
            images.length === 2 && images.every((image) => image.complete && image.naturalWidth > 0)
          );
        }),
      );
      const tiles = await browser.execute(() =>
        Array.from(document.querySelectorAll('main button [data-face-portrait]'), (tile) => {
          const { width, height, top } = tile.getBoundingClientRect();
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
    await browser.saveScreenshot('.context/screenshots/people-groups.png');
    const personChecks = await $$('main input[type="checkbox"][aria-label^="Select Person"]');
    assert.equal(personChecks.length, 2);
    await personChecks[1].click();
    await $('button=Hide person').click();
    await $('button=Hidden').click();
    await $('button[aria-label^="Show Person"]').click();
    await browser.waitUntil(async () => (await $('main').getText()).includes('2 people'));
    const restored = await $$('main input[type="checkbox"][aria-label^="Select Person"]');
    await restored[0].click();
    await restored[1].click();
    await $('button=Merge people').waitForEnabled();
    await browser.saveScreenshot('.context/screenshots/people-selected.png');
    await $('button=Merge people').click();
    await $('button=Show photos').waitForDisplayed();
    assert.match(await $('main').getText(), /Two faces in the same photo/);
    await $('button=Back to people').click();
    await $('button*=2 photos').click();
    await $('button=Show photos').waitForDisplayed();
    await checkGrid();
    await browser.saveScreenshot('.context/screenshots/people-review.png');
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
    await $('button=Cancel').click();
    assert.equal(
      await $('main input[placeholder="Enter a name or reuse a tag"]').getValue(),
      'Sam',
    );
    await $('button=Tag 2 photos').click();
    await $('button=Confirm').click();
    await browser.waitUntil(async () => (await $('main').getText()).includes('Tagged 2 photos'));
    await $('button*=Person').click();
    await $('button[aria-label="Together.jpg"]').waitForDisplayed();
    await $('main input[placeholder="Enter a name or reuse a tag"]').setValue('Lee');
    await $('button=Tag 1 photo').waitForEnabled();
    await $('button=Tag 1 photo').click();
    await $('button=Confirm').click();
    await browser.waitUntil(async () => (await $('main').getText()).includes('Tagged 1 photo'));
    // Restore saved matches without starting inference, then verify the
    // unchanged library needs no worker or new detections.
    await browser.refresh();
    await $('button[aria-label="People"]').waitForEnabled({ timeout: 30000 });
    await $('button[aria-label="People"]').click();
    await $('button=Scan changes').waitForEnabled();
    assert.match(await $('button*=Sam').getText(), /2 photos/);
    await browser.execute(() => {
      window.__faceRequests = 0;
      const post = Worker.prototype.postMessage;
      Worker.prototype.postMessage = function (message, ...args) {
        if (typeof message === 'string') window.__faceRequests++;
        return post.call(this, message, ...args);
      };
    });
    await $('button=Scan changes').click();
    await browser.waitUntil(
      async () =>
        (await $('main').getText()).includes('2 photos reused') &&
        (await $('main').getText()).includes('0 photos scanned'),
    );
    await $('button=Rescan all').waitForEnabled();
    assert.equal(await browser.execute(() => window.__faceRequests), 0);
    await browser.saveScreenshot('.context/screenshots/people-saved.png');
    await $('button=Rescan all').click();
    await browser.waitUntil(async () => await browser.execute(() => window.__faceRequests === 2), {
      timeout: 65000,
    });
    await $('button=Clear results').waitForEnabled({ timeout: 65000 });
    // A fresh worker has no saved identities. Recover both links from the
    // catalog even though the shared photo has both whole-photo tags.
    await $('button=Clear results').click();
    await $('button=Scan photos').waitForEnabled();
    await $('button=Scan photos').click();
    await $('button=Clear results').waitForDisplayed({ timeout: 65000 });
    await $('button*=Sam').waitForDisplayed();
    assert.match(await $('button*=Sam').getText(), /2 photos/);
    assert.match(await $('button*=Lee').getText(), /1 photo/);
    await $('button*=Lee').click();
    await $('button[aria-label="Together.jpg"]').waitForDisplayed();
    await $('button=Back to people').click();
    await $('button*=Sam').click();
    await $('button[aria-label="Solo.jpg"]').click();
    await $('main input[placeholder="Enter a name or reuse a tag"]').setValue('Robin');
    await $('button=Replace on 1 photo').click();
    await $('button=Confirm').click();
    await $('button*=Robin').waitForDisplayed();
    await $('button*=Robin').click();
    await $('button[aria-label="Solo.jpg"]').click();
    await $('button=Remove person from 1 photo').click();
    await $('button=Confirm').click();
    await $('button*=Person').waitForDisplayed();
    await $('button*=Person').click();
    await $('button=Merge people').click();
    await $('button*=Sam').click();
    await $('button=Merge 1 photo').click();
    await $('button=Confirm').click();
    await browser.waitUntil(async () => (await $('main').getText()).includes('Tagged 1 photo'));
    await $('button[aria-label="Albums / Tags"]').click();
    await $('button[aria-label="Sam, 2 photos, From tags"]').waitForDisplayed();
    await $('button[aria-label="Lee, 1 photo, From tags"]').waitForDisplayed();
    await $('button[aria-label="Photos"]').click();
    await $('button[aria-label="Open Together.jpg"]').waitForDisplayed();
    await $('button[aria-label="Open Together.jpg"]').click();
    await $('button[aria-label="Info"]').waitForDisplayed();
    const names =
      '.photo-viewer[data-motion="open"] .viewer-image-frame [aria-label="Recognized faces"]';
    await $(names).waitForDisplayed();
    const checkNames = async () => {
      const labels = await browser.execute((selector) => {
        const layer = document.querySelector(selector);
        const frame = layer.getBoundingClientRect();
        return Array.from(layer.querySelectorAll('li'), (label) => {
          const box = label.getBoundingClientRect();
          return {
            name: label.textContent,
            x: (box.left + box.width / 2 - frame.left) / frame.width,
            inside: box.top >= frame.top && box.bottom <= frame.bottom,
          };
        }).sort((a, b) => a.x - b.x);
      }, names);
      assert.deepEqual(
        labels.map(({ name }) => name),
        ['Sam', 'Lee'],
      );
      assert.ok(labels[0].x < 0.5 && labels[1].x > 0.5 && labels.every((label) => label.inside));
    };
    await checkNames();
    await browser.saveScreenshot('.context/screenshots/people-viewer-names.png');
    await $('button[aria-label="Info"]').click();
    await $('button=Show face positions').waitForDisplayed();
    await checkNames();
    await $('button=Show face positions').click();
    await browser.waitUntil(async () =>
      browser.execute(() => document.querySelector('.inspector img')?.naturalWidth === 512),
    );
    const positions = await browser.execute(() => {
      const centre = (el) => {
        const rect = el.getBoundingClientRect();
        return rect.x + rect.width / 2;
      };
      return ['Sam', 'Lee'].map(
        (name) =>
          centre(
            document.querySelector('.inspector [role="img"][aria-label^="' + name + ' at "]'),
          ) - centre(document.querySelector('.inspector img')),
      );
    });
    assert.ok(positions[0] < 0 && positions[1] > 0, 'Sam stays on the left and Lee on the right');
    const aligned = () =>
      browser.execute((selector) => {
        const layer = document.querySelector(selector);
        const frame = layer.getBoundingClientRect();
        const square = document.querySelector('.inspector img').getBoundingClientRect();
        const scale = Math.max(frame.width, frame.height) / square.width;
        const labels = Array.from(layer.querySelectorAll('li'));
        return (
          labels.length === 2 &&
          labels.every((label) => {
            const face = document
              .querySelector('.inspector [role="img"][aria-label^="' + label.textContent + ' at "]')
              .getBoundingClientRect();
            const box = label.getBoundingClientRect();
            const x = (face.left + face.width / 2 - square.left - square.width / 2) * scale;
            const y = (face.bottom - square.top - square.height / 2) * scale;
            const dx = box.left + box.width / 2 - frame.left - frame.width / 2 - x;
            const dy = box.top - frame.top - frame.height / 2 - y;
            return Math.abs(dx) < 3 && dy > 0 && dy < 16;
          })
        );
      }, names);
    await browser.waitUntil(aligned);
    await $('button[aria-label="Zoom in"]').click();
    await $('button[aria-label="Photo minimap"]').waitForDisplayed();
    await browser.waitUntil(aligned);
    const originals = await invoke('test_library_fixture', { verify: true });
    assert.equal(originals.verifiedFiles, 3);
  });
});
