import assert from 'node:assert/strict';
import { browser, $ } from '@wdio/globals';
import { native } from './m5-metadata-helpers.mjs';
import { fixtureDisplayPath } from './fixture-display-path.mjs';

const dialog = '.maintenance-review[role="dialog"]';
const remove = 'button[aria-label="Remove library Generated review"]';
const confirm = 'button=Remove library and its previews';

describe('Activity and Settings with generated photos', () => {
  it('expands a live job and removes only the reviewed library and cached previews', async function () {
    this.timeout(100000);
    const fixture = await browser.tauri.execute(({ core }) =>
      core.invoke('test_library_fixture', { verify: false, geographic: true }),
    );
    await browser.tauri.execute(({ core }) =>
      core.invoke('test_performance', { action: 'initial_previews_hold', rows: null }),
    );
    try {
      await native({
        kind: 'save_and_scan',
        selection_id: fixture.id,
        label: 'Generated review',
        mode: 'referenced',
        filter: {
          version: 1,
          includeGlobs: [],
          excludeGlobs: [],
          excludedFolders: [],
          extensions: ['jpg'],
          includeHiddenFiles: false,
          includeHiddenFolders: false,
          minBytes: null,
          maxBytes: null,
          fromDate: null,
          throughDate: null,
        },
      });
      await browser.waitUntil(async () =>
        (await native({ kind: 'status' })).data.jobs.some(
          (job) => job.kind === 'thumbnails' && job.discovered > 0 && job.state === 'running',
        ),
      );
      await $('button[aria-label="People"]').waitForEnabled();
      await $('button[aria-label="People"]').click();
      await $('button=Scan photos').waitForEnabled();
      await $('button=Scan photos').click();
      await $('h2=Face scan queued').waitForDisplayed();
      await $('button=Pause scan').waitForEnabled();
      await $('button=Pause scan').click();
      await $('h2=Face scan paused').waitForDisplayed();
      await $('button=Resume scan').waitForEnabled();
      await $('button=Resume scan').click();
      await $('h2=Face scan queued').waitForDisplayed();
      const status = (await native({ kind: 'status' })).data;
      const faceId = status.activityQueue.find((entry) => entry.id.startsWith('faces:')).id;
      const inspection = (
        await native({
          kind: 'inspection_start',
          input: {
            rootIds: [status.roots[0].id],
            scope: 'all_eligible_files',
            task: { kind: 'storage' },
          },
        })
      ).data;
      await $('button[aria-label="Activity"]').click();
      const face = await $('.activity-drawer [data-job-kind="faces"]');
      const check = await $('.activity-drawer [data-job-kind="inspection"]');
      await check.$('button[aria-label="Move up in queue"]').waitForEnabled();
      await check.$('button[aria-label="Move up in queue"]').click();
      await browser.waitUntil(async () => {
        const queue = (await native({ kind: 'status' })).data.activityQueue;
        return (
          queue
            .filter((entry) => entry.state === 'queued')
            .map((entry) => entry.id)
            .join() === [inspection.id, faceId].join()
        );
      });
      await face.$('button=Pause').click();
      await face.$('button=Resume').waitForEnabled();
      await browser.execute(() => {
        document.querySelector('.activity-feed').scrollTop = 0;
      });
      await browser.saveScreenshot('.context/screenshots/activity-queue.png');
      const card = await $('.activity-drawer .job-row[data-job-kind="thumbnails"]');
      await card.waitForDisplayed();
      await card.$('h3=Preparing thumbnails').waitForDisplayed();
      await card.$('[role="progressbar"]').waitForDisplayed();
      const activity = '.activity-drawer [data-job-kind="thumbnails"] h3 .job-activity';
      const readDots = () =>
        browser.execute((selector) => {
          const dots = document.querySelector(selector);
          const style = getComputedStyle(dots);
          return {
            reduced: matchMedia('(prefers-reduced-motion: reduce)').matches,
            animation: style.animationName,
            clip: style.clipPath,
            width: dots.parentElement.getBoundingClientRect().width,
          };
        }, activity);
      const start = await readDots();
      assert.equal(start.animation, start.reduced ? 'none' : 'job-dots');
      if (!start.reduced) {
        // The fixture holds the count still while the title cycles.
        await browser.waitUntil(async () => (await readDots()).clip !== start.clip);
        assert.equal((await readDots()).width, start.width);
      }
      const thumbnail = (await native({ kind: 'status' })).data.jobs.find(
        (job) => job.kind === 'thumbnails' && job.state === 'running',
      );
      assert.ok(thumbnail);
      assert.equal(await card.$('button=Pause').isDisplayed(), true);
      assert.equal(await card.$('button=Cancel thumbnails').isExisting(), false);
      await browser.saveScreenshot('.context/screenshots/job-card-collapsed.png');
      await card.$('button=Details').click();
      await card.$('button=Cancel thumbnails').waitForEnabled();
      await browser.saveScreenshot('.context/screenshots/job-card-expanded.png');
      await card.$('button=Pause').click();
      await card.$('button=Resume').waitForEnabled();
      assert.equal(await card.$('h3').getText(), 'Thumbnail generation paused');
      assert.equal(await $(activity).isExisting(), false);
      assert.equal(await card.$('.job-progress .help').getText(), 'Generated review');
      assert.equal(
        (await native({ kind: 'job_details', job_id: thumbnail.id })).data.job.state,
        'paused',
      );
      await browser.waitUntil(
        async () => {
          const { data } = await native({ kind: 'inspection_job', job_id: inspection.id });
          return ['completed', 'partial'].includes(data.state);
        },
        { timeout: 30000 },
      );
      assert.equal(
        (await native({ kind: 'status' })).data.activityQueue.find((entry) => entry.id === faceId)
          .state,
        'paused',
      );
      await face.$('button=Details').click();
      await face.$('button=Cancel face scan').click();
      await face.$('h3=Face scan cancelled').waitForDisplayed();
      await card.$('button=Resume').click();
      await card.$('button=Pause').waitForEnabled();
      await $(activity).waitForExist();
      assert.equal(
        (await native({ kind: 'job_details', job_id: thumbnail.id })).data.job.state,
        'running',
      );
      await card.$('button=Hide details').click();
      assert.equal(await card.$('button=Cancel thumbnails').isExisting(), false);
      await $('button[aria-label="Close activity"]').click();
    } finally {
      await browser.tauri.execute(({ core }) =>
        core.invoke('test_performance', { action: 'initial_previews_release', rows: null }),
      );
    }
    await browser.waitUntil(
      async () =>
        (await native({ kind: 'status' })).data.jobs.every((job) =>
          ['completed', 'partial'].includes(job.state),
        ),
      { timeout: 45000 },
    );
    // Close Photos before adding the second library. Visible tiles can request
    // additional preview sizes even after the background job has finished.
    await $('button[aria-label="Settings"]').click();
    await $(remove).waitForEnabled();
    const other = await browser.tauri.execute(({ core }) =>
      core.invoke('test_performance', { action: 'import_comparison_fixture', rows: null }),
    );
    await browser.waitUntil(
      async () => {
        const status = (await native({ kind: 'status' })).data;
        const jobs = status.jobs.filter((job) => job.rootId === other.job.rootId);
        return (
          jobs.some((job) => job.kind === 'thumbnails' && job.indexed > 0) &&
          jobs.every((job) => ['completed', 'partial'].includes(job.state))
        );
      },
      { timeout: 45000 },
    );
    const otherPreviews = async () =>
      (
        await native({
          kind: 'prepare_maintenance',
          target: { kind: 'library', root_id: other.job.rootId },
        })
      ).data.cachedPreviews;
    const retainedCount = await otherPreviews();
    assert.ok(retainedCount > 0);
    await $(remove).waitForEnabled();
    const original = (await native({ kind: 'status' })).data.roots.find(
      (root) => root.label === 'Generated review',
    );
    const display = fixtureDisplayPath(original.displayPath);
    assert.equal(
      await browser.execute(
        (selector) =>
          document
            .querySelector(selector)
            .closest('li')
            .querySelector('button.path[role="link"] bdi').textContent,
        remove,
      ),
      display,
    );
    // Exercise the actual native permission boundary without launching a
    // visible Explorer/Finder window on the host running desktop automation.
    const denied = await browser.tauri.execute(async ({ core }, id) => {
      const rejected = async (request) => {
        try {
          await core.invoke('library_request', { request });
          return false;
        } catch {
          return true;
        }
      };
      return [
        await rejected({ kind: 'open_library_folder', root_id: 'unregistered' }),
        await rejected({ kind: 'open_library_folder', root_id: id, path: 'unexpected' }),
      ];
    }, original.id);
    assert.deepEqual(denied, [true, true]);
    await browser.saveScreenshot('.context/screenshots/settings-folder-link.png');
    await $(remove).click();
    await $(dialog).waitForDisplayed();
    await $(confirm).waitForEnabled();
    assert.equal(await $(dialog).$('.path bdi').getText(), display);
    assert.match(await $(dialog).getText(), /[1-9]\d* cached previews/);
    assert.equal(
      await browser.execute(() => Boolean(document.activeElement.closest('[role="dialog"]'))),
      true,
    );
    await browser.saveScreenshot('.context/screenshots/maintenance-review.png');
    await browser.keys('Escape');
    await browser.waitUntil(() => $(remove).isFocused());
    assert.equal((await native({ kind: 'status' })).data.roots.length, 2);
    await browser.setWindowSize(660, 560);
    await $(remove).click();
    await $(confirm).waitForEnabled();
    assert.equal(
      await browser.execute(() => {
        const review = document.querySelector('.maintenance-review[role="dialog"]');
        const bounds = review.getBoundingClientRect();
        const action = review.querySelector('button[type="submit"]').getBoundingClientRect();
        return (
          bounds.left >= 0 &&
          bounds.right <= innerWidth &&
          action.top >= 0 &&
          action.bottom <= innerHeight
        );
      }),
      true,
    );
    await browser.saveScreenshot('.context/screenshots/maintenance-minimum.png');
    await $(confirm).click();
    await browser.waitUntil(async () => {
      const text = await $(dialog).getText();
      assert.doesNotMatch(text, /requires native platform validation/);
      return (
        text.includes('Library removed.') || (await $(dialog).$('[role="alert"]').isExisting())
      );
    });
    assert.match(
      await $(dialog).getText(),
      /Library removed\. Original photos and sidecars are unchanged/,
    );
    const retained = (await native({ kind: 'status' })).data.roots;
    assert.deepEqual(
      retained.map((root) => root.id),
      [other.job.rootId],
    );
    await $('button=Done').click();
    await $(dialog).waitForExist({ reverse: true });
    assert.equal(await otherPreviews(), retainedCount);
    const finished = await browser.tauri.execute(({ core }) =>
      core.invoke('test_performance', { action: 'import_comparison_finish', rows: null }),
    );
    assert.equal(finished.removedRoot, other.job.rootId);
    assert.equal(finished.sourceFilesRemoved, false);
    assert.equal(finished.comparisonVerifiedEntries, other.comparisonVerifiedEntries);
    assert.equal((await native({ kind: 'status' })).data.roots.length, 0);
    const verification = await browser.tauri.execute(({ core }) =>
      core.invoke('test_library_fixture', { verify: true }),
    );
    assert.equal(verification.verifiedFiles, 9);
  });
});
