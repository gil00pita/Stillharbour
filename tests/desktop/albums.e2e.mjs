import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { get, request as httpRequest } from 'node:http';
import { browser, $, $$ } from '@wdio/globals';

const testOrigin = 'https://photos.invalid:8443';

// Generated media only. No DNS, TLS, public interface or external proxy.
async function checkOwnerLogin(request) {
  const read = (path, body, token, local = false) =>
    new Promise((resolve, reject) => {
      const headers = local
        ? { Origin: 'http://127.0.0.1:47831' }
        : {
            Host: 'photos.invalid:8443',
            Origin: testOrigin,
            'X-Forwarded-Proto': 'https',
          };
      if (token) headers.Authorization = 'Bearer ' + token;
      if (body) headers['Content-Length'] = Buffer.byteLength(body);
      const req = httpRequest(
        {
          host: '127.0.0.1',
          port: 47831,
          path,
          method: body ? 'POST' : 'GET',
          headers,
          agent: false,
        },
        (res) => {
          const chunks = [];
          res.on('data', (chunk) => chunks.push(chunk));
          res.on('end', () =>
            resolve({ status: res.statusCode, body: Buffer.concat(chunks).toString() }),
          );
          res.on('error', reject);
        },
      );
      req.setTimeout(10000, () => req.destroy(new Error('Local browser login timed out.')));
      req.on('error', reject);
      req.end(body);
    });
  assert.equal((await request({ kind: 'web_server_status' })).enabled, false);
  assert.equal((await read('/')).status, 404);
  const password = 'generated-photos-only';
  const status = await request({ kind: 'set_web_password', login: { password } });
  assert.equal(status.passwordSet, true);
  assert.equal(status.enabled, false);
  try {
    const enabled = await request({
      kind: 'enable_web_server',
      origin: testOrigin,
      local_port: 47831,
    });
    assert.equal(enabled.enabled, true);
    assert.equal(enabled.configuredOrigin, testOrigin);
    assert.match((await read('/', undefined, undefined, true)).body, /Login password/);
    const localLogin = await read('/online/login', password, undefined, true);
    assert.equal(localLogin.status, 200);
    assert.equal((await read('/online/session', undefined, localLogin.body, true)).status, 204);
    assert.match((await read('/')).body, /Login password/);
    assert.equal((await read('/online/page/0')).status, 401);
    const login = await read('/online/login', password);
    assert.equal(login.status, 200);
    const page = await read('/online/page/0', undefined, login.body);
    assert.equal(page.status, 200);
    const data = JSON.parse(page.body);
    assert.deepEqual(Object.keys(data).sort(), ['images', 'more', 'previous']);
    const encoded = data.images.find(Boolean);
    assert.ok(encoded, 'expected a generated cached preview');
    const jpeg = Buffer.from(encoded, 'base64');
    assert.equal(jpeg.readUInt16BE(0), 0xffd8);
    assert.equal(jpeg.includes(Buffer.from('Exif\0\0')), false);
    await request({ kind: 'set_web_password', login: { password: 'another-generated-password' } });
    assert.equal((await read('/online/page/0', undefined, login.body)).status, 401);
  } finally {
    assert.equal((await request({ kind: 'disable_web_server' })).enabled, false);
  }
  assert.equal((await read('/')).status, 404);
}

async function checkSharing(invoke, album) {
  const request = async (request) => (await invoke('library_request', { request })).data;
  const [first, second] = album.covers;
  const single = await request({
    kind: 'share_prepare',
    origin: testOrigin,
    source: {
      kind: 'photo',
      id: first.id,
      revision: first.revision,
      rotation_version: first.rotation?.version ?? 0,
    },
  });
  assert.equal(single.previews.length, 1);
  await request({ kind: 'share_discard', id: single.id });
  const draft = await request({
    kind: 'share_prepare',
    origin: testOrigin,
    source: { kind: 'selection', selection: { kind: 'ids', ids: [first.id, second.id] }, count: 2 },
  });
  assert.equal(draft.origin, testOrigin);
  const link = await request({
    kind: 'share_publish',
    id: draft.id,
    origin: testOrigin,
    title: 'Generated gallery',
    days: 1,
    protected: true,
    access: { password: null, expires: null, download: true, upload: true },
  });
  let albumLink;
  const read = (path, passcode) =>
    new Promise((resolve, reject) => {
      const headers = {
        Host: 'photos.invalid:8443',
        Authorization: 'Bearer ' + new URL(link.url).hash.slice(1),
      };
      if (passcode) headers['X-Gallery-Code'] = passcode;
      const req = get({ host: '127.0.0.1', port: 47831, path, headers, agent: false }, (res) => {
        const chunks = [];
        res.on('data', (chunk) => chunks.push(chunk));
        res.on('end', () => resolve({ status: res.statusCode, body: Buffer.concat(chunks) }));
        res.on('error', reject);
      });
      req.setTimeout(5000, () => req.destroy(new Error('Local gallery timed out.')));
      req.on('error', reject);
    });
  try {
    await checkOwnerLogin(request);
    assert.equal((await read('/s/gallery')).status, 401);
    const manifest = await read('/s/gallery', link.passcode);
    assert.deepEqual(JSON.parse(manifest.body), {
      title: 'Generated gallery',
      count: 2,
      expires: link.expires,
      download: true,
      upload: true,
    });
    const path = new URL(link.url).pathname;
    assert.equal(path, '/s/' + link.id);
    assert.equal((await read('/s/ready')).status, 204);
    const guest = await read(path);
    assert.match(guest.body.toString(), /Shared photos/);
    assert.doesNotMatch(guest.body.toString(), /src\/main|library_request/);
    const download = await read('/s/download/0', link.passcode);
    assert.equal(download.status, 200);
    const image = await read('/s/photo/0', link.passcode);
    assert.equal(image.status, 200);
    assert.equal(image.body.readUInt16BE(0), 0xffd8);
    assert.equal(image.body.includes(Buffer.from('Exif\0\0')), false);
    const reviewed = await request({
      kind: 'share_prepare',
      origin: testOrigin,
      source: { kind: 'album', query: album.query, count: album.photoCount },
    });
    albumLink = await request({
      kind: 'share_publish',
      id: reviewed.id,
      origin: testOrigin,
      title: 'Weekend outdoors',
      days: 7,
      protected: false,
      access: { password: null, expires: null, download: false, upload: false },
    });
    assert.notEqual(new URL(albumLink.url).pathname, path);
    assert.equal(albumLink.album, 'Outdoors');
    assert.equal(link.album, null);
    const photos = await request({ kind: 'share_contents', id: albumLink.id });
    assert.equal(photos.length, 2);
    assert.deepEqual(photos[0], albumLink.cover);
    assert(photos[0].name);
    await $('button[aria-label="Shared"]').click();
    const selection = await $('[data-share-id="' + link.id + '"]');
    const row = await $('[data-share-id="' + albumLink.id + '"]');
    await row.waitForDisplayed();
    assert.match(await row.getText(), /Outdoors/);
    await browser.saveScreenshot('.context/screenshots/shared-page.png');
    await row.$('button=Review photos').click();
    await row.$('input[readonly]').waitForDisplayed();
    assert.equal((await row.$$('img')).length, 3);
    await row.$('button=Review photos').click();
    await selection.$('button=Extend expiry').click();
    await selection.$('button=Save new date').click();
    await browser.waitUntil(async () => !(await $('button=Save new date').isExisting()));
    const updated = (await request({ kind: 'share_list' })).find((item) => item.id === link.id);
    assert(Number(updated.expires) > Number(link.expires));
    assert.equal(updated.url, link.url);
    assert.equal(
      JSON.parse((await read('/s/gallery', link.passcode)).body).expires,
      updated.expires,
    );
    await $('[data-share-id="' + link.id + '"]')
      .$('button=Delete share')
      .click();
    await $('button=Confirm deletion').click();
    await browser.waitUntil(
      async () => !(await $('[data-share-id="' + link.id + '"]').isExisting()),
    );
    assert.equal((await read('/s/gallery', link.passcode)).status, 404);
    assert.deepEqual(
      (await request({ kind: 'share_list' })).map((item) => item.id),
      [albumLink.id],
    );
    await $('button[aria-label="Albums / Tags"]').click();
    await $('button=All albums').waitForDisplayed();
  } finally {
    if (albumLink) await request({ kind: 'share_revoke', id: albumLink.id });
    const remaining = await request({ kind: 'share_revoke', id: link.id });
    assert.equal(remaining.length, 0);
  }
  try {
    assert.equal((await read('/s/photo/0', link.passcode)).status, 404);
  } catch (error) {
    if (error.code !== 'ECONNREFUSED') throw error;
  }
}

describe('Albums and photo menus · generated library only', () => {
  it('groups scanned tags, creates persistent albums, adds photos and preserves originals', async function () {
    this.timeout(120000);
    await mkdir('.context/albums-native', { recursive: true });
    const invoke = (command, args) =>
      browser.tauri.execute(
        async ({ core }, command, args) => core.invoke(command, args),
        command,
        args,
      );
    const metadata = async (request) =>
      (await invoke('library_request', { request: { kind: 'catalog_metadata', request } })).data
        .data;
    await $('.welcome button.primary').waitForEnabled({ timeout: 30000 });
    const selection = await invoke('test_library_fixture', { verify: false, tagged: true });
    await browser.execute((selection) => {
      window.__wdio_mocks__ ??= {};
      window.__wdio_mocks__.foundation_request = () => ({ kind: 'directory', data: selection });
    }, selection);
    await $('.welcome button.primary').click();
    await $('.selected-folder').waitForDisplayed();
    await $('.root-setup input[required]').setValue('Generated albums');
    await $('button=Save & Start scanning').click();
    await $('.asset-open', { strict: false }).waitForDisplayed({ timeout: 45000 });
    await browser.waitUntil(
      async () => {
        const albums = await metadata({ kind: 'albums', search: '', offset: 0 });
        return albums.items.find((a) => a.name === 'Outdoors')?.photoCount === 2;
      },
      { timeout: 45000 },
    );
    await browser.waitUntil(
      async () => {
        const status = await invoke('library_request', { request: { kind: 'status' } });
        return status.data.jobs.every(
          (job) => !['queued', 'running', 'cancel_requested'].includes(job.state),
        );
      },
      { timeout: 45000 },
    );
    await $('button[aria-label="Albums / Tags"]').click();
    await $('button[aria-label="Coast, 1 photo, From tags"]').waitForDisplayed();
    await browser.saveScreenshot('.context/albums-native/tag-albums.png');
    const sourceAlbums = await metadata({ kind: 'albums', search: '', offset: 0 });
    assert.equal(sourceAlbums.items.find((a) => a.name === 'Coast').photoCount, 1);
    assert.equal(sourceAlbums.items.find((a) => a.name === 'Outdoors').photoCount, 2);
    // This tag contains exactly two valid generated JPEGs. The unfiltered picker also contains malformed files.
    await $('button[aria-label="Outdoors, 2 photos, From tags"]').click();
    await $('button=Share album').click();
    const review = await $('[role="dialog"]');
    await review.waitForDisplayed();
    const remember = await review.$('input[type="checkbox"]');
    await remember.click();
    await browser.waitUntil(() => remember.isSelected(), {
      timeoutMsg: 'The sharing warning preference was not checked.',
    });
    await review.$('button=Continue').click();
    await browser.waitUntil(
      async () =>
        browser.execute(() => {
          const review = document.querySelector('[role="dialog"]');
          return Boolean(review?.querySelector('[role="alert"], img[alt="Photo 2"]'));
        }),
      {
        timeout: 15000,
        timeoutMsg: 'The album review did not show its second preview or an error.',
      },
    );
    assert(await review.isDisplayed(), 'Continue must keep the sharing dialog open.');
    assert.equal(await review.$('[role="alert"]').isExisting(), false, await review.getText());
    await review.$('img[alt="Photo 2"]').waitForDisplayed();
    assert.equal(await $('[role="dialog"] img[alt="Photo 3"]').isExisting(), false);
    await $('[role="dialog"]').$('button=Cancel').click();
    await $('[role="dialog"]').waitForExist({ reverse: true });
    await $('button=Share album').click();
    await $('[role="dialog"] img[alt="Photo 2"]').waitForDisplayed();
    await $('label=Set a password').click();
    await $('[role="dialog"] input[type="password"]').waitForDisplayed();
    await $('label=Downloader: allow downloads').click();
    await $('label=Provider: allow photo uploads').click();
    await browser.saveScreenshot('.context/screenshots/share-permissions.png');
    await $('[role="dialog"]').$('button=Cancel').click();
    await $('[role="dialog"]').waitForExist({ reverse: true });
    if (process.env.STILLHARBOUR_TEST_SHARING === '1') {
      await checkSharing(
        invoke,
        sourceAlbums.items.find((a) => a.name === 'Outdoors'),
      );
    }
    await $('button=All albums').click();
    await $('button[aria-label="New album"]').click();
    await $('dialog[open] input[required]').setValue('Weekends');
    await $('dialog[open] .asset-check', { strict: false }).waitForDisplayed();
    assert(
      await browser.execute(() =>
        [...document.querySelectorAll('dialog[open] .thumbnail-selection')].every(
          (mark) => getComputedStyle(mark).opacity === '1',
        ),
      ),
      'Album picker selection marks must be visible before choosing any photo.',
    );
    const checks = await $$('dialog[open] .asset-check');
    await $('dialog[open] .asset-open', { strict: false }).click();
    assert((await $('dialog[open] footer').getText()).includes('1 photo selected'));
    assert(!(await metadata({ kind: 'collections' })).some((c) => c.name === 'Weekends'));
    await checks[1].click();
    assert(
      await browser.execute(() => {
        const dialog = document.querySelector('dialog[open]').getBoundingClientRect();
        const save = document
          .querySelector('dialog[open] footer button.primary')
          .getBoundingClientRect();
        return save.bottom <= dialog.bottom - 8 && save.top >= dialog.top;
      }),
      'The album save action must remain fully visible.',
    );
    await browser.saveScreenshot('.context/albums-native/album-picker.png');
    await $('dialog[open]').$('button=Create album').click();
    await $('button[aria-label="Weekends, 2 photos"]').waitForDisplayed();
    const custom = (await metadata({ kind: 'collections' })).find((c) => c.name === 'Weekends');
    assert.equal(custom.memberCount, 2);
    await $('button[aria-label="Weekends, 2 photos"]').click();
    await $('button=Add photos').click();
    await $('dialog[open] .asset-check', { strict: false }).waitForDisplayed();
    const more = await $$('dialog[open] .asset-check');
    await more[2].click();
    await $('dialog[open]').$('button=Add photos').click();
    await browser.waitUntil(
      async () =>
        (await metadata({ kind: 'collections' })).find((c) => c.id === custom.id).memberCount === 3,
    );
    await $('button=All albums').click();
    await $('button[aria-label="New album"]').click();
    await $('dialog[open] input[required]').setValue('weekends');
    await $('dialog[open]').$('button=Create album').click();
    await $('dialog[open] [role="alert"]').waitForDisplayed();
    assert((await $('dialog[open] [role="alert"]').getText()).includes('already exists'));
    await $('dialog[open]').$('button=Cancel').click();
    await $('button[aria-label="Photos"]').click();
    const photo = $('.asset-open', { strict: false });
    await photo.waitForDisplayed();
    // The pinned embedded driver emits secondary pointer events without the
    // browser's contextmenu event. Dispatch that event in the native WebView;
    // ordinary menu buttons and picker actions still use driver input.
    await browser.execute(() => {
      const node = document.querySelector('.asset-open');
      const rect = node.getBoundingClientRect();
      node.dispatchEvent(
        new MouseEvent('contextmenu', {
          bubbles: true,
          cancelable: true,
          button: 2,
          clientX: rect.left + 20,
          clientY: rect.top + 20,
        }),
      );
    });
    await browser.saveScreenshot('.context/albums-native/right-click.png');
    await $('[role="menuitem"][data-value="add-to-album"]').waitForDisplayed();
    await $('[role="menuitem"][data-value="add-to-album"]').click();
    await $('dialog[open]').$('button*=Weekends').click();
    const countAfter = (await metadata({ kind: 'collections' })).find(
      (c) => c.id === custom.id,
    ).memberCount;
    const openContext = async () =>
      browser.execute(() => {
        const node = document.querySelector('.asset-open');
        const rect = node.getBoundingClientRect();
        node.dispatchEvent(
          new MouseEvent('contextmenu', {
            bubbles: true,
            cancelable: true,
            clientX: rect.left + 20,
            clientY: rect.top + 20,
          }),
        );
      });
    assert.equal(await $('.photo-album-menu-button').isExisting(), false);
    await openContext();
    await $('[role="menuitem"][data-value="add-to-album"]').click();
    await $('dialog[open]').$('button*=Weekends').click();
    assert.equal(
      (await metadata({ kind: 'collections' })).find((c) => c.id === custom.id).memberCount,
      countAfter,
    );
    await openContext();
    await $('[role="menuitem"][data-value="add-to-album"]').click();
    await $('dialog[open]').$('button=+ Create new album').click();
    await $('dialog[open] input[required]').setValue('Little moments');
    assert((await $('dialog[open] footer').getText()).includes('1 photo selected'));
    await $('dialog[open]').$('button=Create album').click();
    await browser.waitUntil(async () =>
      (await metadata({ kind: 'collections' })).some(
        (c) => c.name === 'Little moments' && c.memberCount === 1,
      ),
    );
    await browser.refresh();
    await $('button[aria-label="Albums / Tags"]').waitForDisplayed();
    await $('button[aria-label="Albums / Tags"]').click();
    await $('button[aria-label="Little moments, 1 photo"]').waitForDisplayed();
    for (const [width, height] of [
      [1440, 1000],
      [660, 560],
    ]) {
      await browser.setWindowSize(width, height);
      await browser.waitUntil(async () =>
        browser.execute(() => document.documentElement.scrollWidth <= innerWidth),
      );
      await browser.saveScreenshot(`.context/albums-native/albums-${width}.png`);
    }
    await $('button[aria-label="New album"]').click();
    await $('dialog[open]').waitForDisplayed();
    assert(
      await browser.execute(() => {
        const dialog = document.querySelector('dialog[open]').getBoundingClientRect();
        const save = document
          .querySelector('dialog[open] footer button.primary')
          .getBoundingClientRect();
        return (
          save.bottom <= dialog.bottom - 8 && save.left >= dialog.left && save.right <= dialog.right
        );
      }),
      'The narrow album dialog must retain its save action.',
    );
    await browser.saveScreenshot('.context/albums-native/album-picker-660.png');
    await $('dialog[open]').$('button=Cancel').click();
    const originals = await invoke('test_library_fixture', { verify: true });
    assert(originals.verifiedFiles > 0);
    const foundation = await invoke('foundation_request', { request: { kind: 'status' } });
    assert.equal(foundation.data.originalMutationsEnabled, false);
    await writeFile(
      '.context/albums-native/receipt.json',
      JSON.stringify(
        {
          platform: process.platform,
          sharingLoopbackChecked: process.env.STILLHARBOUR_TEST_SHARING === '1',
          generatedSourcesVerifiedUnchanged: originals.verifiedFiles,
          originalMutationsEnabled: foundation.data.originalMutationsEnabled,
          customAlbums: (await metadata({ kind: 'collections' }))
            .filter((c) => c.kind === 'album')
            .map((c) => ({ name: c.name, photoCount: c.memberCount })),
          tagAlbums: (await metadata({ kind: 'albums', search: '', offset: 0 })).items
            .filter((c) => c.fromTags)
            .map((c) => ({ name: c.name, photoCount: c.photoCount })),
          sizes: [
            [1440, 1000],
            [660, 560],
          ],
          contextMenuInput:
            'Dispatched contextmenu in the native WebView; embedded driver lacks secondary-click synthesis.',
        },
        null,
        2,
      ),
    );
  });
});
