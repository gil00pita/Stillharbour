import { browser } from '@wdio/globals';

// Keep the open setup or display draft mounted while testing both palettes.
// The appearance suite exercises the actual Settings control.
export async function changeThemeFromAnotherWindow(theme) {
  await browser.execute((theme) => {
    const key = 'stillharbour-appearance';
    const oldValue = localStorage.getItem(key);
    localStorage.setItem(key, theme);
    window.dispatchEvent(new StorageEvent('storage', { key, oldValue, newValue: theme }));
  }, theme);
  await browser.waitUntil(() =>
    browser.execute((theme) => document.documentElement.classList.contains(theme), theme),
  );
}
