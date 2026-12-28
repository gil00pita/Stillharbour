import assert from 'node:assert/strict';
import { browser, $ } from '@wdio/globals';
import { photoControlsReady } from './photo-controls-ready.mjs';

async function activateWithFocus(selector) {
  // Match native pointer order; the embedded click adapter focuses after dispatch.
  // This is the same focus-first activation used by the catalog navigation smoke.
  await browser.execute((selector) => {
    const button = document.querySelector(selector);
    button.focus();
    button.click();
  }, selector);
}
async function back() {
  await activateWithFocus('button[aria-label="Close activity"]');
  await browser.waitUntil(async () => $('button[aria-label="Activity"]').isFocused());
}

describe('Activity drawer — generated native fixture', () => {
  it('opens a drawer before registration and retains gallery state, counts and native history', async function () {
    this.timeout(90000);
    await $('.welcome button.primary').waitForEnabled();
    assert.equal(await browser.getTitle(), '[Testing] Stillharbour');
    assert.equal(
      await browser.tauri.execute(async ({ core }) =>
        core.invoke('plugin:window|title', { label: 'main' }),
      ),
      '[Testing] Stillharbour',
    );
    await activateWithFocus('button[aria-label="Activity"]');
    await $('.activity-drawer').waitForDisplayed();
    await browser.waitUntil(async () => $('.activity-drawer h1').isFocused());
    assert.equal(await $('.activity-drawer h1').getText(), 'Activity');
    assert.equal(await $('button[aria-label="Back from Jobs"]').isExisting(), false);
    assert.equal(await $('button=Generate Thumbnails').isExisting(), false);
    await browser.keys('Escape');
    await $('.activity-drawer').waitForExist({ reverse: true });
    await browser.waitUntil(async () => $('button[aria-label="Activity"]').isFocused());
    await $('.welcome').waitForDisplayed();

    // Use the same outer window bounds before and after the narrow layout check.
    await browser.setWindowSize(1180, 780);
    const selection = await browser.tauri.execute(async ({ core }) =>
      core.invoke('test_library_fixture', { verify: false, jobIssues: true }),
    );
    await browser.execute((selection) => {
      window.__wdio_mocks__ ??= {};
      window.__wdio_mocks__.foundation_request = () => ({ kind: 'directory', data: selection });
    }, selection);
    await $('.welcome button.primary').click();
    await $('.selected-folder').waitForDisplayed();
    await $('.root-setup input[required]').setValue('Generated Jobs page');
    await $('button=Save & Start scanning').click();
    await $('.asset-open', { strict: false }).waitForDisplayed({ timeout: 45000 });
    // A partial first page can reorder as discovery finishes. Measure the
    // drawer round trip from the complete feed, including the oversized file.
    await browser.waitUntil(
      async () => {
        const status = await browser.tauri.execute(({ core }) =>
          core.invoke('library_request', { request: { kind: 'status' } }),
        );
        const gallery = await browser.execute(() => ({
          count: Number(document.querySelector('.collection-main')?.dataset.feedCount ?? 0),
          preparing: Boolean(document.querySelector('.preparation-banner')),
        }));
        return photoControlsReady(status.data, gallery);
      },
      {
        timeout: 45000,
        timeoutMsg: 'The initial Activity fixture did not finish loading in Photos.',
      },
    );
    await $('button[aria-label="Select"]').click();
    await $('.asset-check', { strict: false }).waitForEnabled();
    await activateWithFocus('.asset-check');
    const before = await browser.execute(() => {
      const viewport = document.querySelector('.asset-viewport');
      viewport.scrollTop = Math.min(120, viewport.scrollHeight - viewport.clientHeight);
      return {
        top: viewport.scrollTop,
        selected: [...document.querySelectorAll('.asset-check:checked')].map(
          (input) => input.closest('[data-asset-id]').dataset.assetId,
        ),
      };
    });
    assert.ok(before.top > 0, 'The gallery must be scrolled before opening Activity.');
    assert.equal(before.selected.length, 1);
    await $('button[aria-label="Activity"]').click();
    await $('.activity-drawer').waitForDisplayed();
    assert.equal(await $('button[aria-label="Activity"]').getAttribute('aria-expanded'), 'true');
    assert.equal(await $('button[aria-label="Activity"]').getAttribute('aria-haspopup'), 'dialog');
    assert.equal(
      await browser.execute(() => {
        const page = document.querySelector('.activity-drawer');
        const workspace = document.querySelector('.workspace-page');
        return (
          page.matches('dialog[open]') &&
          !workspace.hidden &&
          !workspace.inert &&
          workspace.getBoundingClientRect().height > 0
        );
      }),
      true,
    );
    await browser.waitUntil(async () =>
      browser.execute(() => {
        const button = document.querySelector('button[aria-label="Activity"]');
        return (
          document.getElementById(button.getAttribute('aria-describedby')).textContent ===
          '0 unfinished tasks'
        );
      }),
    );
    assert.equal(await $('.activity-drawer [role="tab"]').isExisting(), false);
    await $('.activity-drawer .job-row[data-job-kind="scan"]').waitForDisplayed();
    await (await $('.activity-drawer .job-row[data-job-kind="scan"]')).$('button=Details').click();
    await $('.job-details').waitForDisplayed();
    const filter = (value) => `.job-details input[type="radio"][value="${value}"]`;
    await $('.job-details .segmented-control').waitForDisplayed();
    assert.equal(await $(filter('all')).isSelected(), true);
    for (const value of ['skipped', 'issue', 'all']) {
      await activateWithFocus(filter(value));
      await browser.waitUntil(() => $(filter(value)).isSelected());
      const details = await $('.job-details').getText();
      assert.equal(details.includes('.hidden.png'), value !== 'issue');
      assert.equal(details.includes('over-limit.jpg'), value !== 'skipped');
    }
    for (const [label, width, height] of [
      ['desktop', 1180, 780],
      ['minimum', 660, 560],
    ]) {
      await browser.setWindowSize(width, height);
      assert.equal(
        await browser.execute(() => {
          const drawer = document.querySelector('.activity-drawer');
          const feed = drawer.querySelector('.activity-feed');
          const title = drawer.querySelector('h1');
          const group = feed.querySelector('h2');
          return (
            document.documentElement.scrollWidth <= innerWidth &&
            feed.scrollWidth <= feed.clientWidth &&
            drawer.scrollHeight <= drawer.clientHeight &&
            parseFloat(getComputedStyle(title).fontSize) >
              parseFloat(getComputedStyle(group).fontSize)
          );
        }),
        true,
      );
      await browser.saveScreenshot(`.context/screenshots/jobs-page-${label}.png`);
    }
    await browser.setWindowSize(1180, 780);
    const original = await browser.tauri.execute(async ({ core }) => {
      const reply = await core.invoke('library_request', { request: { kind: 'status' } });
      return reply.data.jobs.find((job) => job.kind === 'scan');
    });
    assert.ok(original.errors > 0, 'The generated oversized file must produce a scan issue.');
    await activateWithFocus(filter('issue'));
    await browser.waitUntil(() => $(filter('issue')).isSelected());
    const issues = await $('.job-details').getText();
    assert.match(issues, /32 MiB limit/);
    assert.doesNotMatch(issues, /metadata\/preview worker/i);
    if (process.platform === 'win32') {
      assert.match(issues, /broken\.jpg/);
      assert.match(issues, /file header/i);
      assert.match(issues, /opening it in another app/i);
    }
    await browser.execute(() => {
      document.querySelector('.job-details').scrollIntoView({ block: 'start' });
    });
    await browser.saveScreenshot('.context/screenshots/jobs-page-issues.png');
    await $('.job-details').$('button=Retry scan').click();
    await browser.waitUntil(async () => $('.activity-drawer h1').isFocused());
    await browser.waitUntil(
      () =>
        browser.tauri.execute(async ({ core }, previous) => {
          const reply = await core.invoke('library_request', { request: { kind: 'status' } });
          return reply.data.jobs.some(
            (job) =>
              job.kind === 'scan' &&
              job.rootId === previous.rootId &&
              job.id !== previous.id &&
              ['completed', 'partial'].includes(job.state),
          );
        }, original),
      { timeout: 45000, timeoutMsg: 'The retried scan did not finish for the generated library.' },
    );
    // Discovery can finish before the UI observes its thumbnail handoff.
    await browser.waitUntil(() =>
      browser.execute(() => {
        const jobs = document.querySelector('button[aria-label="Activity"]');
        return (
          document
            .querySelector('.activity-drawer [role="status"]')
            ?.textContent.includes('The retry has finished') &&
          document.getElementById(jobs.getAttribute('aria-describedby')).textContent ===
            '0 unfinished tasks'
        );
      }),
    );
    await back();
    await $('.asset-viewport').waitForDisplayed();
    await browser.waitUntil(async () =>
      browser.execute(
        (before) => document.querySelector('.asset-viewport').scrollTop === before.top,
        before,
      ),
    );
    assert.deepEqual(
      await browser.execute(() =>
        [...document.querySelectorAll('.asset-check:checked')].map(
          (input) => input.closest('[data-asset-id]').dataset.assetId,
        ),
      ),
      before.selected,
    );
    await $('button[aria-label="Settings"]').click();
    await $('.thumbnail-job-action button').waitForEnabled();
    const previousIds = await browser.tauri.execute(async ({ core }) => {
      const reply = await core.invoke('library_request', { request: { kind: 'status' } });
      return reply.data.jobs.map((job) => job.id);
    });
    await activateWithFocus('.thumbnail-job-action button');
    await $('[role="menu"]').waitForDisplayed();
    await browser.waitUntil(async () =>
      browser.execute(() => document.activeElement?.getAttribute('role') === 'menu'),
    );
    await browser.keys('ArrowDown');
    await $('[role="menuitem"][data-highlighted]').waitForDisplayed();
    assert.equal(await $('[role="menuitem"][data-highlighted]').getText(), 'Generated Jobs page');
    await browser.saveScreenshot('.context/screenshots/jobs-thumbnail-menu.png');
    await browser.keys('Enter');
    await $('[role="menu"]').waitForDisplayed({ reverse: true });
    await browser.waitUntil(async () =>
      browser.tauri.execute(async ({ core }, previousIds) => {
        const reply = await core.invoke('library_request', { request: { kind: 'status' } });
        return reply.data.jobs.some(
          (job) => job.kind === 'thumbnails' && !previousIds.includes(job.id),
        );
      }, previousIds),
    );
    await $('button[aria-label="Activity"]').click();
    await $('.activity-drawer').waitForDisplayed();
    // A thumbnail job can finish between driver calls. Compare one DOM snapshot.
    assert.equal(
      await browser.execute(() => {
        const badge = document.querySelector('.jobs-trigger .jobs-count');
        const heading = document.querySelector('.activity-feed h2')?.textContent;
        if (!badge)
          return !heading?.startsWith('Activity queue') && !heading?.startsWith('In progress');
        const rect = badge.getBoundingClientRect();
        return (
          heading === `Activity queue (${badge.textContent})` &&
          rect.height > 0 &&
          rect.width >= rect.height
        );
      }),
      true,
    );
    await browser.saveScreenshot('.context/screenshots/activity-after-generation.png');
    await back();
    const verified = await browser.tauri.execute(async ({ core }) =>
      core.invoke('test_library_fixture', { verify: true }),
    );
    assert(verified.verifiedFiles > 20);
  });
});
