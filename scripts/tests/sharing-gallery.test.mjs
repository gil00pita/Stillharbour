import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const read = (name) =>
  readFileSync(new URL('../../src-tauri/src/sharing/gallery.' + name, import.meta.url), 'utf8');
const token = 'a'.repeat(32);
const tick = () => new Promise((resolve) => setImmediate(resolve));
const galleryId = '36330639-e3d8-426a-92eb-d6b174331b10';
function page(t, fetch, url = 'https://photos.example:8443/s/#' + token) {
  const dom = new JSDOM(read('html'), {
    url,
    runScripts: 'outside-only',
  });
  const { window } = dom;
  t.after(() => window.close());
  window.fetch = fetch;
  window.TextEncoder = TextEncoder;
  window.URL.createObjectURL = () => 'blob:reviewed';
  window.URL.revokeObjectURL = () => {};
  window.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  window.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  window.eval(read('js'));
  return window.document;
}

test('a gallery address selects its own share and a missing fragment sends no requests', async (t) => {
  const path = 'https://photos.example:8443/s/' + galleryId;
  const calls = [];
  const fetch = async (url, options) => {
    calls.push({ url, headers: options.headers });
    return url === '/s/gallery'
      ? Response.json({
          title: 'Photos',
          count: 1,
          expires: String(Date.now() + 86400000),
          download: false,
          upload: false,
        })
      : new Response('photo', { headers: { 'Content-Type': 'image/jpeg' } });
  };
  const incomplete = page(t, fetch, path);
  await tick();
  assert.equal(calls.length, 0);
  assert.match(incomplete.body.textContent, /link is incomplete/);
  page(t, fetch, path + '#' + token);
  await tick();
  assert.deepEqual(
    calls.map((call) => call.url),
    ['/s/gallery', '/s/photo/0'],
  );
  for (const { headers } of calls) {
    assert.equal(headers['X-Gallery-Id'], galleryId);
    assert.equal(headers.Authorization, 'Bearer ' + token);
  }
});

test('gallery keeps credentials out of paths, gates all images and treats the title as text', async (t) => {
  const calls = [];
  const doc = page(t, async (path, options) => {
    calls.push({ path, options });
    if (options.headers['X-Gallery-Code'] !== 'utf8.cGFzcw==')
      return new Response('', { status: 401 });
    return path === '/s/gallery'
      ? Response.json({
          title: '<img onerror=alert(1)>',
          count: 2,
          expires: String(Date.now() + 10 * 86400000),
          download: true,
          upload: false,
        })
      : new Response('photo', { headers: { 'Content-Type': 'image/jpeg' } });
  });
  await tick();
  assert.equal(doc.querySelector('form').hidden, false);
  assert.equal(calls.length, 1);
  doc.querySelector('#password').value = 'pass';
  doc.querySelector('form button').click();
  await tick();
  assert.deepEqual(
    calls.map((c) => c.path),
    ['/s/gallery', '/s/gallery', '/s/photo/0', '/s/photo/1'],
  );
  for (const { options } of calls) {
    assert.equal(options.headers.Authorization, 'Bearer ' + token);
    assert.equal(options.redirect, 'error');
    assert.equal(options.credentials, 'omit');
  }
  assert.equal(doc.querySelector('h1').textContent, '<img onerror=alert(1)>');
  assert.equal(doc.querySelector('h1 img'), null);
  assert.match(doc.querySelector('#remaining').textContent, /10 days to view or download/);
  assert.equal(doc.querySelector('#upload').hidden, true);
  doc.querySelector('section button').click();
  assert.equal(doc.querySelector('dialog').open, true);
  doc.querySelector('#next').click();
  assert.equal(doc.querySelector('dialog img').alt, 'Photo 2');
  assert.equal(doc.querySelector('#download').hidden, false);
  doc.defaultView.HTMLAnchorElement.prototype.click = function () {
    assert.equal(this.download, 'photo-2.jpg');
  };
  doc.querySelector('#download').click();
  await tick();
  assert.equal(calls.at(-1).path, '/s/download/1');
});

test('an open gallery picks up extensions and revocation without loading photos again', async (t) => {
  let days = 1;
  let photos = 0;
  const doc = page(t, async (path) => {
    if (path === '/s/gallery')
      return days
        ? Response.json({ title: 'Trip', count: 1, expires: Date.now() + days * 86400000 })
        : new Response('', { status: 404 });
    photos++;
    return new Response('photo', { headers: { 'Content-Type': 'image/jpeg' } });
  });
  await tick();
  Object.defineProperty(doc, 'hidden', { value: false });
  const visible = () => doc.dispatchEvent(new doc.defaultView.Event('visibilitychange'));
  days = 10;
  visible();
  await tick();
  assert.match(doc.querySelector('#remaining').textContent, /10 days/);
  assert.equal(photos, 1);
  days = 0;
  visible();
  await tick();
  assert.equal(doc.querySelectorAll('section button').length, 0);
  assert.match(doc.querySelector('#state').textContent, /unavailable/);
});

test('gallery refuses to show partial results when a link is revoked', async (t) => {
  const doc = page(t, async (path) =>
    path === '/s/gallery'
      ? Response.json({ title: 'Review', count: 1, expires: Date.now() + 86400000 })
      : new Response('', { status: 404 }),
  );
  await tick();
  assert.match(doc.querySelector('p').textContent, /unavailable/);
  assert.equal(doc.querySelectorAll('section button').length, 0);
});

test('view and contribute offers no download and never adds an upload to the shared grid', async (t) => {
  const sent = [];
  const doc = page(t, async (path, opts) => {
    if (path === '/s/gallery')
      return Response.json({
        title: 'Family',
        count: 1,
        expires: Date.now() + 86400000,
        download: false,
        upload: true,
      });
    if (opts.method === 'POST') {
      sent.push([path, opts]);
      return new Response('', { status: 201 });
    }
    return new Response('photo', { headers: { 'Content-Type': 'image/jpeg' } });
  });
  await tick();
  doc.querySelector('section button').click();
  assert.equal(doc.querySelector('#download').hidden, true);
  assert.equal(doc.querySelector('#upload').hidden, false);
  const file = new doc.defaultView.File(['fixture'], 'private.jpg', { type: 'image/jpeg' });
  const files = doc.querySelector('#files');
  Object.defineProperty(files, 'files', { value: [file] });
  await files.onchange();
  assert.equal(sent.length, 1);
  assert.equal(sent[0][0], '/s/upload');
  assert.equal(sent[0][1].body, file);
  assert.equal(sent[0][1].headers.Authorization, 'Bearer ' + token);
  assert.equal(doc.querySelectorAll('section button').length, 1);
  assert.match(doc.querySelector('#message').textContent, /1 photo sent/);
});

test('expired links render no photos or actions', async (t) => {
  const doc = page(t, async () =>
    Response.json({
      title: 'Gone',
      count: 1,
      expires: Date.now() - 1,
      download: true,
      upload: true,
    }),
  );
  await tick();
  assert.match(doc.querySelector('#state').textContent, /expired/);
  assert.equal(doc.querySelector('#upload').hidden, true);
  assert.equal(doc.querySelectorAll('section button').length, 0);
});
