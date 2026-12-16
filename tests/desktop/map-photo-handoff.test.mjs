import { afterEach, expect, it, vi } from 'vitest';
import { clickReadyMapPhotoHandoff } from './map-photo-handoff.mjs';

afterEach(() => document.body.replaceChildren());

it('waits through a readiness gap without activating a disabled handoff', () => {
  document.body.innerHTML = '<section class="map-page"><button>Show in photos</button></section>';
  const button = document.querySelector('button');
  const showPhotos = vi.fn();
  button.addEventListener('click', showPhotos);
  expect(button.disabled).toBe(false);
  // A refresh can invalidate the earlier WebDriver waitForEnabled result.
  button.disabled = true;
  button.click();
  expect(showPhotos).not.toHaveBeenCalled();
  expect(clickReadyMapPhotoHandoff()).toBe(false);
  expect(showPhotos).not.toHaveBeenCalled();
  button.disabled = false;
  expect(clickReadyMapPhotoHandoff()).toBe(true);
  expect(showPhotos).toHaveBeenCalledOnce();
});

it('requires the current Map action, ignoring detached and other-page controls', () => {
  document.body.innerHTML =
    '<button>Show in photos</button><section class="map-page"><button disabled>Show in photos</button></section>';
  const outside = document.querySelector('button');
  const old = document.querySelector('.map-page button');
  const stale = vi.fn();
  outside.addEventListener('click', stale);
  old.addEventListener('click', stale);
  expect(clickReadyMapPhotoHandoff()).toBe(false);
  old.remove();
  expect(clickReadyMapPhotoHandoff()).toBe(false);
  const replacement = document.createElement('button');
  replacement.textContent = 'Show in photos';
  const current = vi.fn();
  replacement.addEventListener('click', current);
  document.querySelector('.map-page').append(replacement);
  expect(clickReadyMapPhotoHandoff()).toBe(true);
  expect(current).toHaveBeenCalledOnce();
  expect(stale).not.toHaveBeenCalled();
  document.querySelector('.map-page').remove();
  expect(clickReadyMapPhotoHandoff()).toBe(false);
});
