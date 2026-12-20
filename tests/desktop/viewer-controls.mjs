import assert from 'node:assert/strict';
import { writeFile } from 'node:fs/promises';
import { browser, $ } from '@wdio/globals';

export async function assertViewerCanvasFocus() {
  // Programmatic focus inherits the native WebView's input modality.
  const focus = await browser.execute(() => {
    const canvas = document.querySelector('.viewer-canvas');
    canvas.focus({ preventScroll: true });
    const style = getComputedStyle(canvas);
    return {
      focused: document.activeElement === canvas,
      visible: canvas.matches(':focus-visible'),
      outline: style.outlineStyle,
      width: parseFloat(style.outlineWidth),
    };
  });
  assert.equal(focus.focused, true, JSON.stringify(focus));
  assert.equal(focus.outline, focus.visible ? 'solid' : 'none', JSON.stringify(focus));
  if (focus.visible) assert.ok(focus.width >= 2, JSON.stringify(focus));
}

export async function zoomToMaximum() {
  await browser.execute(() => {
    const range = document.querySelector('input[aria-label="Preview zoom"]');
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(range, range.max);
    range.dispatchEvent(new Event('input', { bubbles: true }));
    range.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await $('button[aria-label="Zoom in"]').waitForEnabled({ reverse: true });
}

export async function assertViewerControlsBar(observations = {}) {
  const notification = $('[data-scope="toast"][data-part="root"]');
  if (await notification.isExisting()) {
    await notification.waitForDisplayed();
    const message = await notification.$('[data-part="description"]').getText();
    // Malformed/unavailable generated previews can leave a persistent error
    // over the bottom toolbar. Acknowledge only that known fixture outcome;
    // unrelated errors must remain visible and fail this scenario.
    assert.equal(
      message,
      'The requested preview asset is unavailable.',
      'Unexpected application error before viewer control checks',
    );
    await notification.$('button[aria-label="Dismiss error"]').click();
    await notification.waitForExist({ reverse: true });
    observations.viewerPreviewErrorsAcknowledged ??= [];
    observations.viewerPreviewErrorsAcknowledged.push(message);
  }
  const before = await browser.execute(() => {
    const viewer = document.querySelector('.photo-viewer');
    const canvas = viewer.querySelector('.viewer-canvas').getBoundingClientRect();
    const frame = viewer.querySelector('.viewer-image-frame').getBoundingClientRect();
    return {
      motion: viewer.dataset.motion,
      viewport: { width: innerWidth, height: innerHeight },
      canvas: { width: canvas.width, height: canvas.height },
      frame: { width: frame.width, height: frame.height },
    };
  });
  observations.viewerReadiness ??= [];
  observations.viewerReadiness.push(before);
  await browser.waitUntil(
    async () =>
      browser.execute(() => {
        const viewer = document.querySelector('.photo-viewer');
        const canvas = viewer.querySelector('.viewer-canvas').getBoundingClientRect();
        const frame = viewer.querySelector('.viewer-image-frame').getBoundingClientRect();
        return (
          viewer.dataset.motion === 'open' &&
          frame.width > 0 &&
          frame.height > 0 &&
          frame.left >= canvas.left - 1 &&
          frame.right <= canvas.right + 1 &&
          frame.top >= canvas.top - 1 &&
          frame.bottom <= canvas.bottom + 1
        );
      }),
    { timeoutMsg: 'Viewer opening and fitted image geometry did not settle' },
  );
  const geometry = await browser.execute(() => {
    const controls = document.querySelector('.viewer-controls');
    const bar = controls.getBoundingClientRect();
    const zoom = controls.querySelector('input[type="range"]');
    const range = zoom.getBoundingClientRect();
    const viewer = document.querySelector('.photo-viewer').getBoundingClientRect();
    const body = document.querySelector('.viewer-body').getBoundingClientRect();
    const main = document.querySelector('.viewer-main').getBoundingClientRect();
    const details = document.querySelector('.photo-viewer .inspector')?.getBoundingClientRect();
    const header = document.querySelector('.viewer-toolbar').getBoundingClientRect();
    const heart = controls.querySelector('.viewer-favorite');
    const buttons = [...controls.querySelectorAll('button')];
    const groups = [...controls.children].map((item) => item.getBoundingClientRect());
    function target(button) {
      const bounds = button.getBoundingClientRect();
      const hit = document.elementFromPoint(
        bounds.left + bounds.width / 2,
        bounds.top + bounds.height / 2,
      );
      return {
        label: button.getAttribute('aria-label'),
        disabled: button.disabled,
        left: bounds.left,
        top: bounds.top,
        width: bounds.width,
        height: bounds.height,
        reachable: button.contains(hit),
        hit: hit && {
          tag: hit.tagName,
          className: hit.getAttribute('class'),
          control: hit.closest('button')?.getAttribute('aria-label') ?? null,
        },
      };
    }
    const buttonBounds = buttons.map(target);
    const navigationBounds = [...document.querySelectorAll('.viewer-previous, .viewer-next')].map(
      target,
    );
    return {
      fullWidthBars:
        Math.abs(header.left - viewer.left) < 1 &&
        Math.abs(header.right - viewer.right) < 1 &&
        Math.abs(bar.left - viewer.left) < 1 &&
        Math.abs(bar.right - viewer.right) < 1 &&
        Math.abs(header.top - viewer.top) < 1 &&
        Math.abs(bar.bottom - viewer.bottom) < 1,
      separateCanvas: header.bottom <= body.top + 1 && body.bottom <= bar.top + 1,
      detailsAtRight:
        !details ||
        (details.left >= main.right - 1 &&
          Math.abs(details.right - viewer.right) < 1 &&
          Math.abs(details.top - main.top) < 1 &&
          details.height > 0 &&
          main.width > 0),
      heartBeforeInfo: heart.nextElementSibling?.getAttribute('aria-label') === 'Info',
      groupsFit:
        groups.every(
          (a, i) =>
            a.left >= bar.left &&
            a.right <= bar.right + 1 &&
            groups.slice(i + 1).every((b) => a.right <= b.left || a.bottom <= b.top),
        ) &&
        (bar.width <= 880 || groups.every((g) => Math.abs(g.top - groups[0].top) < 1)),
      buttonsReachable: buttonBounds.every((button) => button.reachable),
      targetsFit: buttonBounds.every(
        (button) =>
          button.width >= 44 &&
          button.height >= 44 &&
          button.left >= bar.left &&
          button.left + button.width <= bar.right + 1,
      ),
      navigationReachable: navigationBounds.every((button) => button.reachable),
      zoomControlsFit:
        range.width >= 24 &&
        range.height >= 24 &&
        range.left >= bar.left &&
        range.right <= bar.right &&
        zoom.contains(
          document.elementFromPoint(range.left + range.width / 2, range.top + range.height / 2),
        ) &&
        !controls.querySelector('output'),
      buttonBounds,
      navigationBounds,
    };
  });
  const { buttonBounds, navigationBounds, ...checks } = geometry;
  try {
    assert.deepEqual(
      checks,
      {
        fullWidthBars: true,
        separateCanvas: true,
        detailsAtRight: true,
        heartBeforeInfo: true,
        groupsFit: true,
        buttonsReachable: true,
        targetsFit: true,
        navigationReachable: true,
        zoomControlsFit: true,
      },
      JSON.stringify({ buttonBounds, navigationBounds }),
    );
  } catch (error) {
    await writeFile(
      '.context/screenshots/viewer-controls-failure.json',
      JSON.stringify({ before, ...geometry }, null, 2),
    );
    await browser.saveScreenshot('.context/screenshots/viewer-controls-failure.png');
    throw error;
  }
}
