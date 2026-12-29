(() => {
  'use strict';
  const byId = (id) => document.getElementById(id);
  const form = byId('login');
  const input = byId('password');
  const submit = byId('submit');
  const library = byId('library');
  const message = byId('message');
  const dialog = document.querySelector('dialog');
  const preview = byId('preview');
  const photos = byId('photos');
  const prev = byId('prev');
  const next = byId('next');
  const retry = byId('retry');
  const urls = [];
  let token = '';
  let revision = 0;
  let heartbeat;
  let expiry;

  function request(path, options = {}) {
    return fetch('/online/' + path, {
      credentials: 'omit',
      cache: 'no-store',
      redirect: 'error',
      headers: token ? { Authorization: 'Bearer ' + token } : {},
      ...options,
    });
  }
  function clearPhotos() {
    dialog.close();
    preview.removeAttribute('src');
    photos.replaceChildren();
    urls.splice(0).forEach((url) => URL.revokeObjectURL(url));
  }
  function lock(text) {
    revision++;
    token = '';
    clearInterval(heartbeat);
    clearTimeout(expiry);
    clearPhotos();
    library.hidden = true;
    form.hidden = false;
    byId('logout').hidden = true;
    input.value = '';
    input.disabled = false;
    submit.disabled = false;
    input.focus();
    message.textContent = text;
  }
  function signOut() {
    if (token) void request('logout', { method: 'POST', keepalive: true }).catch(() => {});
    lock('Signed out.');
  }
  const ended = 'Your session ended. Sign in again to continue.';
  async function checkSession() {
    const session = token;
    if (!session) return;
    const response = await request('session').catch(() => null);
    if (session === token && response?.status !== 204) lock(ended);
  }
  function photo(data, number) {
    if (!data) {
      const placeholder = document.createElement('span');
      placeholder.textContent = 'Preview unavailable';
      return placeholder;
    }
    const blob = new Blob([Uint8Array.from(atob(data), (value) => value.charCodeAt(0))], {
      type: 'image/jpeg',
    });
    const url = URL.createObjectURL(blob);
    urls.push(url);
    const image = document.createElement('img');
    image.src = url;
    image.alt = 'Photo ' + number;
    const button = document.createElement('button');
    button.append(image);
    button.onclick = () => {
      preview.src = url;
      preview.alt = image.alt;
      dialog.showModal();
    };
    return button;
  }
  async function showPage(number) {
    const current = ++revision;
    prev.disabled = next.disabled = true;
    retry.hidden = true;
    message.textContent = 'Loading previews…';
    try {
      const response = await request('page/' + number);
      if (current !== revision) return;
      if (response.status === 429 || response.status === 503) {
        message.textContent = 'Previews are busy or unavailable. Try again in a moment.';
        retry.hidden = false;
        retry.onclick = () => showPage(number);
        return;
      }
      if (!response.ok) return lock(ended);
      const page = await response.json();
      if (current !== revision) return;
      clearPhotos();
      page.images.forEach((data, index) => photos.append(photo(data, number * 12 + index + 1)));
      message.textContent = page.images.length ? '' : 'No photos on this page.';
      byId('page').textContent = 'Page ' + (number + 1);
      prev.textContent = page.previous ? 'Previous' : 'First page';
      prev.disabled = number === 0;
      prev.onclick = () => showPage(page.previous ? number - 1 : 0);
      next.disabled = !page.more;
      next.onclick = () => showPage(number + 1);
      byId('title').focus();
    } catch {
      if (current === revision)
        lock('Could not load previews. Check the desktop connection and sign in again.');
    }
  }
  const local =
    location.protocol === 'http:' &&
    ['127.0.0.1', 'localhost'].includes(location.hostname) &&
    Number(location.port) >= 1024;
  if (!local && location.protocol !== 'https:') {
    input.disabled = true;
    message.textContent = 'Use the HTTPS or local login address shown in Stillharbour Settings.';
    return;
  }
  submit.disabled = false;
  form.onsubmit = async (event) => {
    event.preventDefault();
    if (submit.disabled || token) return;
    const current = ++revision;
    submit.disabled = input.disabled = true;
    message.textContent = 'Signing in…';
    try {
      const pending = request('login', { method: 'POST', body: input.value });
      input.value = '';
      const response = await pending;
      if (current !== revision) return;
      if (response.status === 429) return lock('Too many attempts. Wait one minute and try again.');
      if (response.status === 401 || response.status === 413)
        return lock('Check your login password and try again.');
      if (!response.ok) throw new Error();
      const session = await response.text();
      if (current !== revision) return;
      if (!/^[0-9a-f]{64}$/.test(session)) throw new Error();
      token = session;
      form.hidden = true;
      library.hidden = false;
      byId('logout').hidden = false;
      heartbeat = setInterval(checkSession, 15000);
      expiry = setTimeout(() => lock(ended), 30 * 60000);
      await showPage(0);
    } catch {
      if (current === revision) lock('Could not sign in. Check that the desktop web server is on.');
    }
  };
  byId('close').onclick = () => dialog.close();
  byId('logout').onclick = signOut;
  window.addEventListener('pagehide', signOut);
  document.addEventListener('visibilitychange', () => {
    if (!document.hidden) void checkSession();
  });
})();
