import assert from 'node:assert/strict';
import { browser, $ } from '@wdio/globals';
import { assertPhotoToolbarActions } from './photo-toolbar.mjs';

async function checkReportNavigation(settings, results) {
  for (const [button, target] of [
    ['Scan settings', settings],
    ['Results', results],
  ]) {
    const trigger = $(`button=${button}`);
    await trigger.waitForDisplayed();
    // Inspect the application's focus transfer without the embedded driver's
    // pointer emulation putting focus back on the toolbar button.
    await browser.execute(
      (element) => {
        element.focus();
        element.click();
      },
      await trigger,
    );
    await browser.waitUntil(() =>
      browser.execute((target) => {
        const header = document.querySelector('main .app-page-header')?.getBoundingClientRect();
        const section = document.activeElement;
        return (
          header &&
          header.top >= 0 &&
          section?.getAttribute('aria-label') === target &&
          section.getBoundingClientRect().top >= header.bottom - 1 &&
          section.getBoundingClientRect().top < innerHeight
        );
      }, target),
    );
  }
}

// A separate native process and generated catalog; never scan personal libraries.
describe('Utility scan lifecycle', () => {
  it('shows first-use settings, retains real reports and reconciles on return', async function () {
    this.timeout(120000);
    const invoke = (command, args) =>
      browser.tauri.execute(
        async ({ core }, command, args) => core.invoke(command, args),
        command,
        args,
      );
    const native = async (request) => (await invoke('library_request', { request })).data;
    // Let real startup status reads finish before installing a picker-only fixture.
    await $('.welcome button.primary').waitForEnabled({ timeout: 30000 });
    const selection = await invoke('test_library_fixture', { verify: false });
    await browser.execute((selection) => {
      window.__wdio_mocks__ ??= {};
      window.__wdio_mocks__.foundation_request = () => ({ kind: 'directory', data: selection });
    }, selection);
    await $('button[aria-label="Import"]').click();
    await $('button[aria-label="Folder"]').waitForDisplayed();
    await $('button[aria-label="Folder"]').click();
    await $('.selected-folder').waitForDisplayed();
    await $('h2=Review import').waitForDisplayed();
    const readOnly = $('.mode-field input');
    assert.equal(await readOnly.isEnabled(), false);
    assert.equal(await readOnly.isSelected(), true);
    await $('.root-setup input[required]').setValue('Generated utility lifecycle');
    await $('button=Save & Start scanning').click();
    await $('.asset-open', { strict: false }).waitForDisplayed({ timeout: 45000 });
    assert.equal((await native({ kind: 'status' })).roots[0].mode, 'referenced');
    await $('button[aria-label="Import"]').waitForEnabled();
    await assertPhotoToolbarActions();
    await $('button[aria-label="Import"]').click();
    await $('button[aria-label="Camera or device"]').waitForDisplayed();
    await $('button[aria-label="Server or NAS"]').waitForDisplayed();
    await browser.saveScreenshot('.context/import-sources.png');
    await $('button[aria-label="Web URL"]').click();
    await $('button=Choose downloaded folder').waitForDisplayed();
    await browser.saveScreenshot('.context/import-link.png');
    await $('[role="dialog"]').$('button=Cancel').click();
    await $('[role="dialog"]').waitForDisplayed({ reverse: true });

    for (const [section, kind, start] of [
      ['Duplicates', 'duplicates', 'Find duplicates'],
      ['Integrity', 'health', 'Check headers'],
      ['Storage', 'storage', 'Measure storage'],
    ]) {
      await $(`button[aria-label="${section}"]`).click();
      if (section === 'Duplicates') {
        await $(`button=${start}`).waitForEnabled();
        await $('.duplicate-match-options').waitForDisplayed();
        assert.equal(await $('section[aria-label="Scan introduction"]').isExisting(), false);
        assert.equal(await $('.inspection-setup > summary').isExisting(), false);
      } else {
        await $('.inspection-roots').waitForDisplayed();
        assert.equal(await $('section[aria-label="Scan introduction"]').isExisting(), false);
      }
      assert.equal(await $('section[aria-label="Duplicate groups"]').isExisting(), false);
      assert.equal(
        (await native({ kind: 'inspection_jobs' })).filter((job) => job.input.task.kind === kind)
          .length,
        0,
      );
      if (section === 'Integrity') {
        await $('label:has(input[name="integrity-mode"][value="quick"])').click();
      }
      for (const [width, height] of [
        [1180, 780],
        [660, 560],
      ]) {
        await browser.setWindowSize(width, height);
        assert.equal(
          await browser.execute(() => document.documentElement.scrollWidth > innerWidth),
          false,
        );
        assert.equal(
          await browser.execute(() => {
            const library = document.querySelector('.inspection-roots label');
            const action = document.querySelector('.inspection-controls button.primary');
            return [library, action].every((element) => {
              const style = getComputedStyle(element);
              return style.boxShadow === 'none' && style.filter === 'none';
            });
          }),
          true,
        );
        await browser.saveScreenshot(`.context/utility-${kind}-welcome-${width}.png`);
      }
      await $(`button=${start}`).scrollIntoView({ block: 'center' });
      await $(`button=${start}`).waitForEnabled();
      await $(`button=${start}`).click();
      let first;
      await browser.waitUntil(
        async () => {
          first = (await native({ kind: 'inspection_jobs' })).find(
            (job) => job.input.task.kind === kind,
          );
          return first && !['queued', 'running', 'cancel_requested'].includes(first.state);
        },
        { timeout: 45000, interval: 150 },
      );
      assert(['completed', 'partial'].includes(first.state), first.message);
      assert(await native({ kind: 'inspection_report', job_id: first.id }));
      if (section !== 'Storage') {
        // Native completion can precede the utility's next poll. Wait for the
        // report to replace progress before measuring focus and scroll offsets.
        await $('section[aria-label="Scan results"]').$('summary=Scan details').waitForDisplayed();
        await checkReportNavigation('Scan settings', 'Scan results');
      }
      await $('button[aria-label="Photos"]').click();
      await $(`button[aria-label="${section}"]`).click();
      await browser.waitUntil(
        async () =>
          (await native({ kind: 'inspection_jobs' })).filter((job) => job.input.task.kind === kind)
            .length === 2,
      );
      await $('button[aria-label="Scan history"]').click();
      await $('[aria-label="Saved scan versions"]').waitForDisplayed();
      await browser.waitUntil(
        async () =>
          (await browser.execute(
            () => document.querySelectorAll('[aria-label="Saved scan versions"] button').length,
          )) === 2,
      );
      await browser.saveScreenshot(`.context/utility-${kind}-history.png`);
      await browser.keys('Escape');
      await $('[aria-label="Saved scan versions"]').waitForExist({ reverse: true });
      await browser.waitUntil(
        async () =>
          (await browser.execute(() => document.activeElement?.getAttribute('aria-label'))) ===
          'Scan history',
      );
      await browser.waitUntil(
        async () =>
          !(await native({ kind: 'inspection_jobs' })).some((job) =>
            ['queued', 'running', 'cancel_requested'].includes(job.state),
          ),
        { timeout: 45000 },
      );
    }

    await $('button[aria-label="Backup"]').click();
    await $('button=Backups').click();
    await $('button=New snapshot profile').waitForEnabled();
    await $('button=New snapshot profile').click();
    await browser.waitUntil(() =>
      browser.execute(() =>
        document.activeElement?.matches('section[aria-label="New snapshot profile"] input'),
      ),
    );
    await $('button=Close new profile').click();
    await browser.waitUntil(() => $('button=New snapshot profile').isFocused());

    await $('button[aria-label="Folder Sync"]').click();
    await $('section[aria-label="Comparison settings"]').waitForDisplayed();
    const destination = await invoke('test_performance', {
      action: 'backup_destination_fixture',
      rows: null,
    });
    await browser.execute((selection) => {
      window.__wdio_mocks__.foundation_request = () => ({ kind: 'directory', data: selection });
    }, destination);
    await $('button=Choose destination').click();
    await $('input[maxlength="80"]').setValue('Generated utility comparison');
    await $('button=Save comparison profile').waitForEnabled();
    await $('button=Save comparison profile').click();
    // Saving remounts the workspace. Wait for its selected native profile
    // before acquiring Compare, rather than retaining the disabled old button.
    let profile;
    await browser.waitUntil(async () => {
      profile = (await native({ kind: 'backup_profiles' })).find(
        (item) => item.label === 'Generated utility comparison',
      );
      return (
        profile &&
        (await $('section[aria-label="Saved comparisons"] select').getValue()) === profile.id
      );
    });
    await $('button=Compare').waitForEnabled();
    await $('button=Compare').click();
    await browser.waitUntil(
      async () => (await native({ kind: 'backup_comparison_history' })).length === 1,
      { timeout: 45000 },
    );
    await $('.backup-table').waitForDisplayed();
    await checkReportNavigation('Comparison settings', 'Comparison review');
    const saved = (await native({ kind: 'backup_comparison_history' }))[0];
    assert.equal(saved.profileId, profile.id);
    assert.equal(saved.planDigest, null);
    assert.equal(saved.reviewPlan, null);
    assert.equal(saved.capabilities.executionAvailable, false);
    await $('button[aria-label="Photos"]').click();
    await $('button[aria-label="Backup"]').click();
    await $('h2=Library locations').waitForDisplayed();
    assert.equal(await $('.backup-workspace').isExisting(), false);
    await $('button[aria-label="Devices"]').click();
    await $('h2=Add a hostname for mobile backup').waitForDisplayed();
    assert.equal(await $('button=Shared links').isExisting(), false);
    await $('button=Add hostname').click();
    await $('h2=Hostname').waitForDisplayed();
    assert.equal(await $('button=Shared links').isExisting(), true);
    await $('button[aria-label="Backup"]').click();
    await $('button=Restore').click();
    await $('[aria-label="Latest retained catalog"]').waitForDisplayed();
    assert.equal(await $('button=New snapshot profile').isExisting(), false);
    assert.deepEqual(
      (await native({ kind: 'backup_comparison_history' })).map((run) => run.id),
      [saved.id],
    );
    await $('button[aria-label="Folder Sync"]').click();
    await browser.waitUntil(
      async () => (await native({ kind: 'backup_comparison_history' })).length === 2,
      { timeout: 45000 },
    );
    await $('button[aria-label="Scan history"]').click();
    await $('[aria-label="Saved scan versions"]').waitForDisplayed();
    await browser.waitUntil(
      async () =>
        (await browser.execute(
          () => document.querySelectorAll('[aria-label="Saved scan versions"] button').length,
        )) === 2,
    );
    await browser.saveScreenshot('.context/utility-backup-history.png');
    assert((await invoke('test_library_fixture', { verify: true })).verifiedFiles > 20);
    await invoke('test_performance', { action: 'backup_destination_verify', rows: null });
  });
});
