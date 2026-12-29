import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';

const read = (ext) =>
  readFileSync(new URL('../../src-tauri/src/sharing/online.' + ext, import.meta.url), 'utf8');
const tick = () => new Promise((resolve) => setImmediate(resolve));
const token = 'a'.repeat(64);
const password = 'generated-only';
function page(t, fetch, url = 'https://photos.example/') {
  const { window } = new JSDOM(read('html'), { url, runScripts: 'outside-only' });
  t.after(() => window.close());
  window.fetch = fetch;
  const revoked = [];
  window.URL.createObjectURL = () => 'blob:preview';
  window.URL.revokeObjectURL = (url) => revoked.push(url);
  window.HTMLDialogElement.prototype.showModal = function () {
    this.open = true;
  };
  window.HTMLDialogElement.prototype.close = function () {
    this.open = false;
  };
  window.eval(read('js'));
  const get = (id) => window.document.getElementById(id);
  const submit = async () => {
    get('password').value = password;
    get('submit').click();
    await tick();
  };
  return { window, get, submit, revoked };
}

test('login refuses network HTTP and reports authentication errors without exposing the password', async (t) => {
  const insecure = page(t, () => assert.fail('no HTTP requests'), 'http://photos.example/');
  assert.equal(insecure.get('submit').disabled, true);
  assert.equal(insecure.get('password').disabled, true);
  for (const [status, message] of [
    [401, /Check your login password/],
    [429, /Too many attempts/],
  ]) {
    const { get, submit } = page(t, async () => new Response('', { status }));
    await submit();
    assert.match(get('message').textContent, message);
    assert.equal(get('password').value, '');
    assert.equal(get('library').hidden, true);
    assert.equal(get('submit').disabled, false);
  }
});

test('the private library keeps the Photos-style browser shell for sign-in and previews', async (t) => {
  const { get, submit } = page(t, async (path) =>
    path === '/online/login'
      ? new Response(token)
      : Response.json({ images: ['AA=='], more: false, previous: false }),
  );
  assert.equal(get('title').textContent, 'Photos');
  assert.equal(get('login-title').textContent, 'Sign in to your library');
  assert.equal(get('logout').hidden, true);
  await submit();
  assert.equal(get('title').textContent, 'Photos');
  assert.equal(get('logout').hidden, false);
  get('logout').click();
  await tick();
  assert.equal(get('logout').hidden, true);
});

test('the local listener accepts browser sign-in only at explicit loopback hosts and ports', async (t) => {
  for (const url of ['http://127.0.0.1:47831/', 'http://localhost:8132/']) {
    const { get, submit } = page(t, async () => new Response('', { status: 401 }), url);
    assert.equal(get('submit').disabled, false);
    await submit();
    assert.match(get('message').textContent, /Check your login password/);
  }
  for (const url of [
    'http://127.0.0.1/',
    'http://127.0.0.1.example:47831/',
    'http://192.168.1.10:47831/',
  ]) {
    const { get } = page(t, () => assert.fail('insecure login'), url);
    assert.equal(get('submit').disabled, true);
  }
});

test('browser keeps login in memory, pages through previews and clears them on logout', async (t) => {
  const calls = [];
  const { get, submit, revoked, window } = page(t, async (path, options) => {
    calls.push(path);
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.equal(options.cache, 'no-store');
    if (path === '/online/login') {
      assert.equal(options.method, 'POST');
      assert.equal(options.body, password);
      assert.equal(options.headers.Authorization, undefined);
      return new Response(token);
    }
    assert.equal(options.headers.Authorization, 'Bearer ' + token);
    if (path === '/online/logout') return new Response(null, { status: 204 });
    return Response.json({
      images: ['AA==', null],
      more: path.endsWith('/0'),
      previous: path.endsWith('/1'),
    });
  });
  await submit();
  assert.equal(get('login').hidden, true);
  assert.equal(get('password').value, '');
  assert.equal(get('photos').children.length, 2);
  assert.match(get('photos').textContent, /Preview unavailable/);
  get('photos').querySelector('button').click();
  assert.equal(get('preview').src, 'blob:preview');
  get('close').click();
  get('next').click();
  await tick();
  assert.equal(get('page').textContent, 'Page 2');
  assert.equal(get('next').disabled, true);
  assert.equal(window.localStorage.length + window.sessionStorage.length, 0);
  get('logout').click();
  await tick();
  assert.equal(get('photos').children.length, 0);
  assert.equal(get('preview').hasAttribute('src'), false);
  assert.deepEqual(revoked, ['blob:preview', 'blob:preview']);
  assert.deepEqual(calls, ['/online/login', '/online/page/0', '/online/page/1', '/online/logout']);
  assert.equal(get('login').hidden, false);
});

test('a stale page cannot restore previews after a session is revoked', async (t) => {
  let finish;
  const pending = new Promise((resolve) => {
    finish = resolve;
  });
  const { get, submit, window } = page(t, async (path) => {
    if (path === '/online/login') return new Response(token);
    if (path === '/online/session') return new Response('', { status: 401 });
    return pending;
  });
  await submit();
  Object.defineProperty(window.document, 'hidden', { value: false });
  window.document.dispatchEvent(new window.Event('visibilitychange'));
  await tick();
  finish(Response.json({ images: ['AA=='] }));
  await tick();
  assert.equal(get('login').hidden, false);
  assert.equal(get('photos').children.length, 0);
  assert.match(get('message').textContent, /session ended/);
});
