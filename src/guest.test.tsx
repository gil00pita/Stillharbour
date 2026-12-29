import { afterEach, expect, it, vi } from 'vitest';

const desktop = vi.hoisted(() => vi.fn());
vi.mock('./main', () => {
  desktop();
  return {};
});

afterEach(() => {
  document.body.replaceChildren();
  document.head.querySelectorAll('script[data-guest]').forEach((element) => element.remove());
  desktop.mockClear();
  vi.unstubAllGlobals();
  vi.resetModules();
});

it.each([204, 200])(
  'opens shared URLs before desktop startup, with readiness status %i',
  async (status) => {
    const fetch = vi.fn().mockResolvedValue({ status });
    vi.stubGlobal('location', { protocol: 'https:', pathname: '/s/', hash: '#' + 'a'.repeat(32) });
    vi.stubGlobal('fetch', fetch);
    await import('./bootstrap');
    expect(desktop).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      '/s/ready',
      expect.objectContaining({ redirect: 'error', credentials: 'omit' }),
    );
    expect(fetch.mock.calls[0]![1]).not.toHaveProperty('headers');
    const script = document.head.querySelector<HTMLScriptElement>('script[src*="gallery.js"]');
    if (status === 204) {
      expect(script).toBeTruthy();
      script?.setAttribute('data-guest', '');
      expect(document.querySelector('section[aria-label="Photos"]')).toBeTruthy();
    } else {
      expect(script).toBeNull();
      expect(document.querySelector('#state')).toHaveTextContent('not reaching the photo gallery');
    }
  },
);

it.each(['/', '/settings', '/online/login'])(
  'keeps ordinary browsers out of the desktop shell at %s',
  async (pathname) => {
    const fetch = vi.fn();
    vi.stubGlobal('location', { protocol: 'https:', pathname, hash: '' });
    vi.stubGlobal('fetch', fetch);
    await import('./bootstrap');
    expect(desktop).not.toHaveBeenCalled();
    expect(fetch).not.toHaveBeenCalled();
    expect(document.querySelector('main')).toHaveTextContent('complete link');
    expect(document.querySelector('main')).toHaveTextContent('Settings → Web server');
    expect(document.querySelector('form')).toBeNull();
  },
);

it.each(['/s/36330639-e3d8-426a-92eb-d6b174331b10', '/', '/index.html'])(
  'recognises a shared image even if the proxy rewrites its path to %s',
  async (pathname) => {
    const fetch = vi.fn().mockResolvedValue({ status: 200 });
    vi.stubGlobal('location', { protocol: 'https:', pathname, hash: '#' + 'b'.repeat(32) });
    vi.stubGlobal('fetch', fetch);
    await import('./bootstrap');
    expect(desktop).not.toHaveBeenCalled();
    expect(fetch).toHaveBeenCalledExactlyOnceWith(
      '/s/ready',
      expect.objectContaining({ credentials: 'omit' }),
    );
    expect(document.querySelector('#state')).toHaveTextContent('not reaching the photo gallery');
  },
);

it('starts the catalog inside the native app', async () => {
  vi.stubGlobal('isTauri', true);
  await import('./bootstrap');
  expect(desktop).toHaveBeenCalledOnce();
});
