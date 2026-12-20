import assert from 'node:assert/strict';
import { browser, $ } from '@wdio/globals';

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
  await activateWithFocus('button[aria-label="Jobs"][aria-current="page"]');
  await browser.waitUntil(async () => $('button[aria-label="Jobs"]').isFocused());
}

describe('Jobs page — generated native fixture', () => {
  it('opens a full page before registration and retains gallery state, counts and native history', async function () {
    this.timeout(90000);
    await $('.welcome button.primary').waitForEnabled();
    assert.equal(await browser.getTitle(), '[Testing] Stillharbour');
    assert.equal(
      await browser.tauri.execute(async ({ core }) =>
        core.invoke('plugin:window|title', { label: 'main' }),
      ),
      '[Testing] Stillharbour',
    );
    await activateWithFocus('button[aria-label="Jobs"]');
    await $('.jobs-page').waitForDisplayed();
    await browser.waitUntil(async () => $('.jobs-page h1').isFocused());
    assert.equal(await $('.jobs-page h1').getText(), 'Jobs');
    assert.equal(await $('button[aria-label="Back from Jobs"]').isExisting(), false);
    assert.equal(await $('button=Generate Thumbnails').isEnabled(), false);
    await browser.keys('Escape');
    assert.equal(await $('.jobs-page').isDisplayed(), true);
    await back();
    await $('.welcome').waitForDisplayed();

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
    await $('button[aria-label="Jobs"]').click();
    await $('.jobs-page').waitForDisplayed();
    assert.equal(await $('button[aria-label="Jobs"]').getAttribute('aria-current'), 'page');
    assert.equal(await $('button[aria-label="Jobs"]').getAttribute('aria-haspopup'), null);
    assert.equal(
      await browser.execute(() => {
        const page = document.querySelector('.jobs-page');
        const workspace = document.querySelector('.workspace-page');
        return (
          Boolean(page.closest('main')) &&
          !page.closest('dialog') &&
          workspace.hidden &&
          workspace.inert
        );
      }),
      true,
    );
    await browser.waitUntil(async () =>
      browser.tauri.execute(async ({ core }) => {
        const status = await core.invoke('library_request', { request: { kind: 'status' } });
        return (
          status.data.jobs.length > 0 &&
          status.data.jobs.every(
            (job) =>
              !['queued', 'running', 'cancel_requested', 'pause_requested', 'paused'].includes(
                job.state,
              ),
          )
        );
      }),
    );
    await browser.waitUntil(async () =>
      browser.execute(() => {
        const button = document.querySelector('button[aria-label="Jobs"]');
        return (
          document.getElementById(button.getAttribute('aria-describedby')).textContent ===
          '0 running jobs'
        );
      }),
    );
    assert.equal(
      await $('.jobs-page [role="tab"][aria-selected="true"]').getText(),
      'Current Jobs',
    );
    await $('.jobs-page button[data-value="past"]').click();
    await $('.jobs-page [role="tabpanel"][data-state="open"]').waitForDisplayed();
    await $('.jobs-page .job-row[data-job-kind="scan"]').waitForDisplayed();
    await (await $('.jobs-page .job-row[data-job-kind="scan"]')).$('button=Details').click();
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
        await browser.execute(() => document.documentElement.scrollWidth <= innerWidth),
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
    await browser.waitUntil(
      async () =>
        (await $('.jobs-page button[data-value="current"]').getAttribute('aria-selected')) ===
        'true',
    );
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
        const jobs = document.querySelector('button[aria-label="Jobs"]');
        return (
          document
            .querySelector('.jobs-page [role="status"]')
            ?.textContent.includes('The retry has finished') &&
          document.getElementById(jobs.getAttribute('aria-describedby')).textContent ===
            '0 running jobs'
        );
      }),
    );
    await $('.jobs-page button[data-value="past"]').click();
    await $('.jobs-page [role="tabpanel"][data-state="open"]').waitForDisplayed();
    const previousIds = await browser.tauri.execute(async ({ core }) => {
      const reply = await core.invoke('library_request', { request: { kind: 'status' } });
      return reply.data.jobs.map((job) => job.id);
    });
    await activateWithFocus('button[data-scope="menu"][data-part="trigger"]');
    await $('[role="menu"]').waitForDisplayed();
    await browser.waitUntil(async () =>
      browser.execute(() => document.activeElement?.getAttribute('role') === 'menu'),
    );
    await browser.keys('ArrowDown');
    await $('[role="menuitem"][data-highlighted]').waitForDisplayed();
    assert.equal(await $('[role="menuitem"][data-highlighted]').getText(), 'Generated Jobs page');
    await browser.saveScreenshot('.context/screenshots/jobs-thumbnail-menu.png');
    await browser.keys('Enter');
    await browser.waitUntil(async () =>
      $('.jobs-page button[data-value="current"]')
        .getAttribute('aria-selected')
        .then((value) => value === 'true'),
    );
    await browser.waitUntil(async () =>
      browser.tauri.execute(async ({ core }, previousIds) => {
        const reply = await core.invoke('library_request', { request: { kind: 'status' } });
        return reply.data.jobs.some(
          (job) => job.kind === 'thumbnails' && !previousIds.includes(job.id),
        );
      }, previousIds),
    );
    // The job can finish between driver calls. Compare the tab and sidebar
    // in a single render, including the empty state on faster machines.
    assert.equal(
      await browser.execute(() => {
        const count = document.querySelector('.jobs-trigger .jobs-count')?.textContent;
        const tab = document.querySelector('.jobs-page [role="tab"][data-value="current"]');
        if (!count) return tab.textContent === 'Current Jobs';
        const badge = tab.querySelector('span');
        if (badge?.textContent !== count) return false;
        const style = getComputedStyle(badge);
        const rect = badge.getBoundingClientRect();
        return (
          tab.getAttribute('aria-label') === `Current Jobs (${count})` &&
          parseFloat(style.borderRadius) >= rect.height / 2 &&
          rect.width >= rect.height &&
          rect.height > 0
        );
      }),
      true,
    );
    await browser.saveScreenshot('.context/screenshots/jobs-current.png');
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
    const verified = await browser.tauri.execute(async ({ core }) =>
      core.invoke('test_library_fixture', { verify: true }),
    );
    assert(verified.verifiedFiles > 20);
  });
});
