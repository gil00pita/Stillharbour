import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { browser, $ } from '@wdio/globals';
import { changeThemeFromAnotherWindow } from './appearance-helpers.mjs';

describe('Screenshot feedback control consistency — generated native fixture', () => {
  it('keeps form controls, icons, headers and the narrow timeline consistent', async function () {
    this.timeout(120000);
    const output = '.context/control-polish';
    await mkdir(output, { recursive: true });
    await browser.setWindowSize(1180, 780);
    await $('.welcome button.primary').waitForEnabled({ timeout: 30000 });
    const selection = await browser.tauri.execute(({ core }) =>
      core.invoke('test_library_fixture', { verify: false }),
    );
    await browser.execute((selection) => {
      window.__wdio_mocks__ ??= {};
      window.__wdio_mocks__.foundation_request = () => ({ kind: 'directory', data: selection });
    }, selection);
    const icon = await browser.execute(() => {
      const svg = document.querySelector('.sidebar [aria-current="page"] svg');
      return { stroke: getComputedStyle(svg).stroke, width: svg.getBoundingClientRect().width };
    });
    assert.equal(icon.stroke === 'none', false);
    assert.equal(icon.width, 18);
    await $('.welcome button.primary').click();
    await $('.root-setup input[required]').setValue('Generated control consistency');
    await $('.root-setup .scan-options summary').click();
    const measurements = [];
    for (const mode of ['light', 'dark']) {
      await changeThemeFromAnotherWindow(mode);
      await browser.execute(() =>
        document.querySelector('.file-size-controls').scrollIntoView({ block: 'center' }),
      );
      const form = await browser.execute(() => ({
        fields: [...document.querySelectorAll('.file-size-controls')].map((field) => {
          const input = field.querySelector('input');
          const select = field.querySelector('select');
          const i = input.getBoundingClientRect();
          const s = select.getBoundingClientRect();
          return {
            height: i.height,
            selectHeight: s.height,
            offset: i.top - s.top,
            embedded:
              s.left >= i.left &&
              s.right <= i.right &&
              i.right - parseFloat(getComputedStyle(input).paddingRight) <= s.left,
            border: getComputedStyle(input).borderColor,
          };
        }),
        switches: [...document.querySelectorAll('.root-setup .switch-control')].map((e) => ({
          label: e.labels[0].textContent.trim(),
          checked: e.checked,
          disabled: e.disabled,
          width: e.getBoundingClientRect().width,
          height: e.getBoundingClientRect().height,
          thumb: getComputedStyle(e, '::before').backgroundColor,
        })),
        buttons: [...document.querySelectorAll('.root-setup .folder-actions button')].map((e) => ({
          label: e.textContent,
          top: e.getBoundingClientRect().top,
          height: e.getBoundingClientRect().height,
        })),
      }));
      measurements.push({ mode, form });
      assert.equal(form.fields.length, 2);
      for (const f of form.fields) {
        assert.equal(f.embedded, true, JSON.stringify(f));
        assert.equal(f.height, 36);
        assert.equal(f.selectHeight, 36);
        assert(Math.abs(f.offset) <= 1);
      }
      assert.deepEqual(
        form.buttons.map((button) => button.label),
        ['Cancel', 'Save & Start scanning'],
      );
      for (const button of form.buttons) {
        assert.equal(button.height, 36);
        assert.equal(button.top, form.buttons[0].top);
      }
      const readOnly = form.switches.find((s) => s.label === 'Read only');
      assert.ok(readOnly?.checked && readOnly.disabled, JSON.stringify(form.switches));
      assert.ok(
        form.switches.some((s) => !s.checked),
        JSON.stringify(form.switches),
      );
      for (const s of form.switches) {
        assert.equal(s.width, 36);
        assert.equal(s.height, 22);
        const expectedThumb =
          mode === 'dark' && s.checked ? 'rgb(16, 29, 55)' : 'rgb(248, 248, 250)';
        assert.equal(s.thumb, expectedThumb, `${mode} theme, ${s.label} switch`);
      }
      await browser.saveScreenshot(`${output}/setup-${mode}.png`);
    }
    await browser.tauri.execute(({ core }) =>
      core.invoke('test_performance', { action: 'initial_previews_hold', rows: null }),
    );
    await $('button=Save & Start scanning').click();
    try {
      await $('.photo-scanning-art').waitForDisplayed();
      const art = await browser.execute(() => {
        const svg = document.querySelector('.photo-scanning-art');
        const b = svg.getBoundingClientRect();
        return {
          width: b.width,
          height: b.height,
          animation: getComputedStyle(svg.querySelector('.photo-scanning-lens')).animationName,
        };
      });
      assert.equal(art.width, 160);
      assert(art.height > 0 && art.height <= 120);
      measurements.push({ art });
      await browser.saveScreenshot(`${output}/scanning.png`);
    } finally {
      await browser.tauri.execute(({ core }) =>
        core.invoke('test_performance', { action: 'initial_previews_release', rows: null }),
      );
    }
    await $('.asset-open', { strict: false }).waitForDisplayed({ timeout: 45000 });
    for (const [width, height] of [
      [1180, 780],
      [660, 560],
    ]) {
      await browser.setWindowSize(width, height);
      await $('.sidebar button[aria-label="Photos"]').click();
      await $('.date-rail').waitForDisplayed();
      const rail = await browser.execute(
        () => document.querySelector('.date-rail').getBoundingClientRect().width,
      );
      assert.equal(rail, 32);
      for (const action of ['Collapse navigation', 'Expand navigation']) {
        const dots = await browser.execute(() =>
          [...document.querySelectorAll('.sidebar [data-activity]')].map((dot) => {
            const rect = dot.getBoundingClientRect();
            const icon = dot.closest('button').querySelector('svg').getBoundingClientRect();
            return { width: rect.width, height: rect.height, clear: rect.left >= icon.right };
          }),
        );
        assert.equal(dots.length, 3);
        for (const dot of dots) {
          assert.ok(dot.width >= 8 && dot.width === dot.height && dot.clear, JSON.stringify(dot));
        }
        await $(`.sidebar button[aria-label="${action}"]`).click();
      }
      for (const section of [
        'Photos',
        'Folders',
        'Albums / Tags',
        'Structure Formatter',
        'Integrity',
        'Storage',
        'Settings',
      ]) {
        if (section === 'Structure Formatter') {
          await $('.sidebar button[aria-label="Settings"]').click();
          await $('button=Structure Formatter').click();
        } else await $(`.sidebar button[aria-label="${section}"]`).click();
        await browser.waitUntil(() =>
          browser.execute((section) => {
            const title = document.querySelector('.app-page-header h1')?.textContent;
            return section === 'Photos' ? /^Photos \(.+\)$/.test(title) : title === section;
          }, section),
        );
        const header = await browser.execute(() => {
          const h = document.querySelector('.app-page-header');
          const controls = [...h.querySelectorAll('button')].filter(
            (e) => e.getBoundingClientRect().width > 0,
          );
          return {
            controls: controls.map((e) => ({
              label: e.getAttribute('aria-label') || e.textContent,
              x: e.getBoundingClientRect().left,
              right: e.getBoundingClientRect().right,
              width: e.getBoundingClientRect().width,
              height: e.getBoundingClientRect().height,
            })),
            grouped:
              controls.length < 2 ||
              (() => {
                const last = controls.at(-1).getBoundingClientRect();
                const previous = controls.at(-2).getBoundingClientRect();
                return last.left - previous.right <= 12;
              })(),
            height: h.getBoundingClientRect().height,
          };
        });
        measurements.push({ width, section, header });
        assert.equal(header.height, 64);
        for (const c of header.controls) {
          assert.equal(c.height, 36, JSON.stringify(c));
          assert(c.width >= 36, JSON.stringify(c));
          assert(c.right <= width, JSON.stringify(c));
        }
        assert.equal(header.grouped, true, JSON.stringify({ section, header }));
        if (width === 1180 && ['Structure Formatter', 'Storage'].includes(section))
          await browser.saveScreenshot(
            `${output}/${section.replaceAll(' ', '-').toLowerCase()}.png`,
          );
      }
    }
    await writeFile(`${output}/geometry.json`, JSON.stringify(measurements, null, 2));
    const audit = await browser.tauri.execute(({ core }) =>
      core.invoke('test_library_fixture', { verify: true }),
    );
    assert.ok(audit.verifiedFiles > 20);
    await writeFile(`${output}/audit.json`, JSON.stringify(audit, null, 2));
  });
});
