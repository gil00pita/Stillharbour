import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const read = (name) =>
  readFileSync(new URL('../../src-tauri/src/sharing/gallery.' + name, import.meta.url), 'utf8');
const token = 'a'.repeat(32);
const tick = () => new Promise((resolve) => setImmediate(resolve));
function page(t, fetch) {
  const dom = new JSDOM(read('html'), {
    url: 'https://photos.example:8443/s/#' + token,
    runScripts: 'outside-only',
  });
  const { window } = dom;
  t.after(() => window.close());
  window.fetch = fetch;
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

test('gallery keeps credentials out of paths, gates all images and treats the title as text', async (t) => {
  const calls = [];
  const doc = page(t, async (path, options) => {
    calls.push({ path, options });
    if (options.headers['X-Gallery-Code'] !== 'pass') return new Response('', { status: 401 });
    return path === '/s/gallery'
      ? Response.json({ title: '<img onerror=alert(1)>', count: 2 })
      : new Response('photo');
  });
  await tick();
  assert.equal(doc.querySelector('form').hidden, false);
  assert.equal(calls.length, 1);
  doc.querySelector('input').value = 'pass';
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
  doc.querySelector('section button').click();
  assert.equal(doc.querySelector('dialog').open, true);
  doc.querySelector('#next').click();
  assert.equal(doc.querySelector('dialog img').alt, 'Photo 2');
});

test('gallery refuses to show partial results when a link is revoked', async (t) => {
  const doc = page(t, async (path) =>
    path === '/s/gallery'
      ? Response.json({ title: 'Review', count: 1 })
      : new Response('', { status: 404 }),
  );
  await tick();
  assert.match(doc.querySelector('p').textContent, /unavailable/);
  assert.equal(doc.querySelectorAll('section button').length, 0);
});
