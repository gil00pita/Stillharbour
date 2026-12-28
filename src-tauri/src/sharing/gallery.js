'use strict';
const token = location.hash.slice(1);
window.addEventListener('hashchange', () => location.reload());
const form = document.querySelector('form');
const input = form.querySelector('input');
const statusLine = document.querySelector('p');
const gallery = document.querySelector('section');
const dialog = document.querySelector('dialog');
const photo = dialog.querySelector('img');
const previous = document.querySelector('#prev');
const next = document.querySelector('#next');
const urls = [];
let current = 0;

function show(index) {
  if (!urls[index]) return;
  current = index;
  photo.src = urls[index];
  photo.alt = 'Photo ' + (index + 1);
  dialog.querySelector('span').textContent = index + 1 + ' / ' + gallery.childElementCount;
  previous.disabled = !urls[index - 1];
  next.disabled = !urls[index + 1];
  if (!dialog.open) dialog.showModal();
}

document.querySelector('#close').onclick = () => dialog.close();
previous.onclick = () => show(current - 1);
next.onclick = () => show(current + 1);
dialog.onkeydown = (event) => {
  if (event.key === 'ArrowLeft') show(current - 1);
  if (event.key === 'ArrowRight') show(current + 1);
};
let startX;
photo.ontouchstart = (event) => {
  startX = event.touches.length === 1 ? event.touches.item(0)?.clientX : undefined;
};
photo.ontouchend = (event) => {
  const end = event.changedTouches.item(0);
  if (startX === undefined || !end) return;
  const delta = startX - end.clientX;
  startX = undefined;
  if (Math.abs(delta) > 60) show(current + Math.sign(delta));
};

async function openGallery() {
  const controller = new AbortController();
  const headers = { Authorization: 'Bearer ' + token };
  if (input.value) headers['X-Gallery-Code'] = input.value.trim();
  form.hidden = true;
  try {
    if (!/^[a-f0-9]{32}$/.test(token)) throw new Error();
    const get = (path) =>
      fetch('/s/' + path, {
        headers,
        redirect: 'error',
        credentials: 'omit',
        cache: 'no-store',
        signal: controller.signal,
      });
    const response = await get('gallery');
    if (response.status === 401) {
      statusLine.textContent = input.value
        ? 'Check the passcode and try again.'
        : 'Enter the passcode from the sender.';
      form.hidden = false;
      input.select();
      input.focus();
      return;
    }
    if (!response.ok) throw new Error();
    const { title, count } = await response.json();
    document.querySelector('h1').textContent = title;
    statusLine.textContent = count === 1 ? '1 photo' : count + ' photos';
    input.value = '';
    const buttons = Array.from({ length: count }, (_, i) => {
      const button = document.createElement('button');
      button.disabled = true;
      button.textContent = 'Loading photo ' + (i + 1);
      button.onclick = () => show(i);
      gallery.append(button);
      return button;
    });
    let cursor = 0;
    async function load() {
      while (cursor < count) {
        const i = cursor++;
        const result = await get('photo/' + i);
        if (!result.ok) throw new Error();
        const image = new Image();
        image.alt = 'Photo ' + (i + 1);
        image.loading = 'lazy';
        urls[i] = URL.createObjectURL(await result.blob());
        image.src = urls[i];
        buttons[i].replaceChildren(image);
        buttons[i].disabled = false;
        if (dialog.open) show(current);
      }
    }
    await Promise.all([load(), load(), load()]);
  } catch {
    controller.abort();
    for (const url of urls) if (url) URL.revokeObjectURL(url);
    statusLine.textContent =
      'This gallery is unavailable. The link may have expired or the desktop may be offline.';
    dialog.close();
    gallery.replaceChildren();
  }
}
form.onsubmit = (event) => {
  event.preventDefault();
  void openGallery();
};
void openGallery();
