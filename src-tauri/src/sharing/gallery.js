'use strict';
const token = location.hash.slice(1);
const galleryId = location.pathname.match(
  /^\/s\/([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})$/,
)?.[1];
const el = (selector) => document.querySelector(selector);
const form = el('form');
const input = el('#password');
const statusLine = el('#state');
const message = el('#message');
const grid = el('section');
const dialog = el('dialog');
const photo = el('dialog img');
const previous = el('#prev');
const next = el('#next');
const download = el('#download');
const files = el('#files');
const urls = [];
let current = 0;
let timer;
let controller;
let request;
let gallery;
let serverOffset = 0;

function unavailable(text) {
  clearTimeout(timer);
  controller?.abort();
  gallery = null;
  form.hidden = true;
  input.value = '';
  dialog.close();
  photo.removeAttribute('src');
  grid.replaceChildren();
  for (const url of urls.splice(0)) if (url) URL.revokeObjectURL(url);
  el('#upload').hidden = el('#rules').hidden = el('#notice').hidden = true;
  message.textContent = '';
  el('h1').textContent = 'Shared photos';
  statusLine.textContent =
    text || 'This gallery is unavailable. The link may have expired or the desktop may be offline.';
}
window.addEventListener('hashchange', () => {
  unavailable();
  location.reload();
});
window.addEventListener('pageshow', (event) => {
  if (event.persisted) location.reload();
});

function countdown() {
  clearTimeout(timer);
  if (!gallery) return;
  const left = Number(gallery.expires) - Date.now() - serverOffset;
  if (!(left > 0)) return unavailable('This gallery has expired. Ask the owner for a new link.');
  const unit = left >= 86400000 ? 'day' : left >= 3600000 ? 'hour' : 'minute';
  const time = Math.ceil(left / { day: 86400000, hour: 3600000, minute: 60000 }[unit]);
  const action = gallery.download ? 'view or download' : 'view';
  el('#remaining').textContent =
    'You have ' + time + ' ' + unit + (time === 1 ? '' : 's') + ' to ' + action + ' these photos.';
  el('#deadline').textContent = 'Expires ' + new Date(Number(gallery.expires)).toLocaleString();
  el('#notice').hidden = false;
  // Recheck just before expiry so a recent extension reaches the open page.
  timer =
    left > 5000
      ? setTimeout(refreshExpiry, Math.min(left - 5000, 60000))
      : setTimeout(countdown, left);
}

let refreshing = false;
async function refreshExpiry() {
  if (!gallery) return;
  if (refreshing) return countdown();
  refreshing = true;
  // Keep the previous deadline in force while waiting on an offline host.
  clearTimeout(timer);
  const remaining = Number(gallery.expires) - Date.now() - serverOffset;
  timer = setTimeout(countdown, Math.max(0, Math.min(remaining, 60000)));
  try {
    const response = await request('gallery', undefined, true);
    if (response.status === 404 || response.status === 401) return unavailable();
    if (!response.ok) return;
    const data = await response.json();
    if (gallery && Number.isFinite(Number(data.expires))) gallery.expires = data.expires;
  } catch {
    // A temporary network failure cannot extend the last known deadline.
  } finally {
    refreshing = false;
    countdown();
  }
}
document.addEventListener('visibilitychange', () => {
  if (!document.hidden) void refreshExpiry();
});

function show(index) {
  if (!urls[index] || !gallery) return;
  current = index;
  photo.src = urls[index];
  photo.alt = 'Photo ' + (index + 1);
  el('dialog span').textContent = index + 1 + ' / ' + grid.childElementCount;
  previous.disabled = !urls[index - 1];
  next.disabled = !urls[index + 1];
  download.hidden = !gallery.download;
  if (!dialog.open) dialog.showModal();
}
el('#close').onclick = () => dialog.close();
previous.onclick = () => show(current - 1);
next.onclick = () => show(current + 1);
dialog.onkeydown = (event) => {
  if (event.key === 'ArrowLeft') show(current - 1);
  if (event.key === 'ArrowRight') show(current + 1);
};
download.onclick = async () => {
  if (!gallery?.download || download.disabled) return;
  const index = current;
  const feedback = el('#viewer-message');
  feedback.textContent = '';
  download.disabled = true;
  try {
    const result = await request('download/' + index);
    if (!result.ok || result.headers.get('content-type') !== 'image/jpeg') throw new Error();
    const link = document.createElement('a');
    const data = await result.blob();
    if (!gallery) return;
    link.href = URL.createObjectURL(data);
    link.download = 'photo-' + (index + 1) + '.jpg';
    link.click();
    setTimeout(() => URL.revokeObjectURL(link.href), 1000);
  } catch {
    feedback.textContent = 'Could not download this photo. The link may have expired.';
  } finally {
    download.disabled = false;
  }
};
files.onchange = async () => {
  if (!gallery?.upload || files.disabled) return;
  const selected = Array.from(files.files);
  files.value = '';
  if (!selected.length) return;
  if (selected.length > 24) {
    message.textContent = 'Choose up to 24 photos at a time.';
    return;
  }
  files.disabled = true;
  let sent = 0;
  try {
    for (const file of selected) {
      if (!gallery) return;
      message.textContent = 'Sending photo ' + (sent + 1) + ' of ' + selected.length + '…';
      if (
        !['image/jpeg', 'image/png'].includes(file.type) ||
        !file.size ||
        file.size > 8 * 1024 * 1024
      )
        throw new Error();
      const result = await request('upload', file);
      if (result.status !== 201) throw new Error();
      sent++;
    }
    message.textContent = sent + (sent === 1 ? ' photo sent' : ' photos sent') + ' to the owner.';
  } catch {
    if (gallery)
      message.textContent =
        sent +
        ' of ' +
        selected.length +
        ' sent. Check the format and size or ask the owner to check their inbox. Remaining photos were not sent.';
  } finally {
    files.disabled = false;
  }
};

async function openGallery() {
  controller = new AbortController();
  const headers = { Authorization: 'Bearer ' + token };
  const password = input.value;
  input.value = '';
  form.hidden = true;
  try {
    if (!/^[a-f0-9]{32}$/.test(token))
      return unavailable(
        'This link is incomplete. Ask the sender to use Copy link in Shared and send the entire address.',
      );
    if (galleryId) headers['X-Gallery-Id'] = galleryId;
    if (password)
      headers['X-Gallery-Code'] =
        'utf8.' + btoa(String.fromCharCode(...new TextEncoder().encode(password)));
    request = (path, file, recheck) =>
      fetch('/s/' + path, {
        ...(file ? { method: 'POST', body: file } : {}),
        headers: recheck ? { ...headers, 'X-Gallery-Recheck': '1' } : headers,
        redirect: 'error',
        credentials: 'omit',
        cache: 'no-store',
        signal: controller.signal,
      });
    const response = await request('gallery');
    if (response.status === 401 || response.status === 429) {
      statusLine.textContent =
        response.status === 429
          ? 'Too many attempts. Try again in 30 seconds.'
          : password
            ? 'Check the password or passcode and try again.'
            : 'Enter the password or passcode from the sender.';
      form.hidden = false;
      input.focus();
      return;
    }
    if (!response.ok) throw new Error();
    if (response.headers.get('content-type')?.startsWith('text/html'))
      return unavailable(
        'The sharing address is opening the desktop site. Ask the owner to forward /s/ to the Stillharbour gallery.',
      );
    const data = await response.json();
    if (
      !Number.isInteger(data.count) ||
      data.count < 1 ||
      data.count > 100 ||
      !Number.isFinite(Number(data.expires))
    )
      throw new Error();
    const server = Date.parse(response.headers.get('date'));
    serverOffset = Number.isFinite(server) ? server - Date.now() : 0;
    gallery = data;
    el('h1').textContent = data.title;
    statusLine.textContent = data.count === 1 ? '1 photo' : data.count + ' photos';
    el('#upload').hidden = el('#rules').hidden = !data.upload;
    countdown();
    if (!gallery) return;
    const buttons = Array.from({ length: data.count }, (_, i) => {
      const button = document.createElement('button');
      button.disabled = true;
      button.textContent = 'Loading photo ' + (i + 1);
      button.onclick = () => show(i);
      grid.append(button);
      return button;
    });
    let cursor = 0;
    async function load() {
      while (cursor < data.count && gallery) {
        const i = cursor++;
        const result = await request('photo/' + i);
        if (!result.ok || result.headers.get('content-type') !== 'image/jpeg') throw new Error();
        const blob = await result.blob();
        if (!gallery) return;
        const image = new Image();
        image.alt = 'Photo ' + (i + 1);
        image.loading = 'lazy';
        urls[i] = URL.createObjectURL(blob);
        image.src = urls[i];
        buttons[i].replaceChildren(image);
        buttons[i].disabled = false;
        if (dialog.open) show(current);
      }
    }
    await Promise.all([load(), load(), load()]);
  } catch {
    if (!controller.signal.aborted) unavailable();
  }
}
form.onsubmit = (event) => {
  event.preventDefault();
  void openGallery();
};
void openGallery();
