// A proxy pointing at the desktop frontend cannot serve the native login or gallery.
// Keep this page independent of the catalog, preferences and authentication clients.
import '../src-tauri/src/sharing/gallery.css';
import logo from '../assets/branding/stillharbour-logo.svg';

document.title = 'Check the web address · Stillharbour';
const header = document.createElement('header');
const mark = document.createElement('img');
mark.src = logo;
mark.width = mark.height = 32;
mark.alt = '';
header.append(mark, 'Stillharbour');

const main = document.createElement('main');
const title = document.createElement('h1');
title.textContent = 'This address opens the desktop interface';
const guest = document.createElement('p');
guest.textContent =
  'For a shared photo, open the complete link from the sender, including everything after /s/.';
const owner = document.createElement('p');
owner.textContent =
  'To sign in, open Settings → Web server in the desktop app, enable it and copy the login URL.';
const proxy = document.createElement('p');
proxy.textContent =
  'If you manage this address, forward /s/* to the local proxy target in Settings → Hostname. Keep the full path and Host header. Browser login also needs / and /online/*.';

main.append(title, guest, owner, proxy);
document.body.replaceChildren(header, main);
