import assert from 'node:assert/strict';
import { browser } from '@wdio/globals';

export async function assertPhotoToolbarActions() {
  const actions = await browser.execute(() =>
    [...document.querySelectorAll('.photo-toolbar button')].map((button) =>
      button.getAttribute('aria-controls') === 'library-filter-panel'
        ? 'Filter'
        : (button.getAttribute('aria-label') ?? button.textContent.trim()),
    ),
  );
  assert.deepEqual(actions, ['Import', 'Display options', 'Filter', 'Select']);
}
