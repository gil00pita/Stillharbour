import html from '../src-tauri/src/sharing/gallery.html?raw';
import script from '../src-tauri/src/sharing/gallery.js?url';
import '../src-tauri/src/sharing/gallery.css';
import logo from '../assets/branding/stillharbour-logo.svg';

const page = new DOMParser().parseFromString(html, 'text/html');
document.title = page.title;
page.querySelector('header img')?.setAttribute('src', logo);
document.body.replaceChildren(...Array.from(page.body.children));
// Probe without a capability or password. A second SPA fallback must never
// receive gallery credentials or trigger desktop bootstrap recursively.
try {
  if (location.protocol !== 'https:') throw new Error();
  const ready = await fetch('/s/ready', {
    credentials: 'omit',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(8000),
  });
  if (ready.status !== 204) throw new Error();
  const client = document.createElement('script');
  client.src = script;
  client.onerror = () => {
    document.querySelector('#state')!.textContent =
      'Could not load the gallery. Reload to try again.';
  };
  document.head.append(client);
} catch {
  document.querySelector('#state')!.textContent =
    'This address is not reaching the photo gallery. Ask the owner to keep Stillharbour open and forward /s/ to the desktop sharing host over HTTPS.';
}
