import assert from 'node:assert/strict';
import * as fs from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import { spawnSync } from 'node:child_process';
import { test } from 'node:test';
import { resolve } from 'import-meta-resolve';
import { glob } from 'glob';
import JSZip from 'jszip';

// Resolve through the actual pinned Tauri service's utility dependency. A
// patched top-level browser helper must not hide an older nested helper.
const service = import.meta.resolve('@wdio/tauri-service');
const utilities = resolve('@wdio/utils/node', service);
const browserModule = resolve('@puppeteer/browsers', utilities);
const browser = await import(browserModule);
const { unpackArchive, extractZipWithYauzl } = await import(
  new URL('./fileUtil.js', browserModule)
);

test('tooling semver consumers reject hostile ranges without blocking and retain range semantics', () => {
  const babel = import.meta.resolve('@babel/core');
  const consumers = [
    babel,
    resolve('@babel/helper-compilation-targets', babel),
    resolve('@wdio/session', import.meta.resolve('@wdio/cli')),
    resolve('@typescript-eslint/typescript-estree', import.meta.resolve('typescript-eslint')),
  ];
  // Run the synchronous parser in a disposable child: a vulnerable dependency
  // must fail within a bounded interval instead of hanging the CI test process.
  for (const consumer of consumers) {
    const semverPath = createRequire(consumer).resolve('semver');
    const result = spawnSync(
      process.execPath,
      [
        '-e',
        `const assert = require('node:assert/strict');
        const semver = require(process.argv[1]);
        for (const prefix of ['v', '='])
          assert.equal(semver.validRange(prefix.repeat(250_000)), null);
        assert.equal(semver.satisfies('24.23.0', '^22.22.2 || ^24.15.0 || >=26.0.0'), true);
        assert.equal(semver.satisfies('6.0.3', '>=4.8.4 <6.1.0'), true);
        assert.equal(semver.satisfies('7.0.0', '>=4.8.4 <6.1.0'), false);
        assert.equal(semver.satisfies('2.0.0-beta.1', '>=1.0.0'), false);
        assert.equal(semver.satisfies('2.0.0-beta.1', '>=1.0.0', { includePrerelease: true }), true);`,
        semverPath,
      ],
      { timeout: 10_000, encoding: 'utf8' },
    );
    assert.ifError(result.error);
    assert.equal(result.status, 0, `${consumer}: ${result.stderr}`);
  }
});

function fixture(t) {
  const directory = fs.mkdtempSync(join(tmpdir(), 'stillharbour-dependency-policy-'));
  t.after(() => fs.rmSync(directory, { recursive: true }));
  return directory;
}

test('the browser extractor resolves its pinned ZIP peer inside this checkout', () => {
  const peer = resolve('yauzl', browserModule);
  assert.ok(
    peer.startsWith(new URL('../../node_modules/', import.meta.url).href),
    'An optional peer from an ancestor checkout must not satisfy clean-install validation',
  );
  const metadata = JSON.parse(fs.readFileSync(new URL('./package.json', peer), 'utf8'));
  assert.equal(metadata.version, '3.4.0');
});

test('the browser helper JavaScript extractor rejects escaping ZIP symlinks and retains neighbors', async (t) => {
  const directory = fixture(t);
  const output = join(directory, 'output');
  const outside = join(directory, 'outside');
  fs.mkdirSync(output);
  fs.mkdirSync(outside);
  fs.writeFileSync(join(outside, 'neighbor.txt'), 'retain this exact version');
  // unpackArchive tries native tar/PowerShell/unzip first. Their platform-specific
  // behavior is not the JavaScript fallback's containment guarantee.
  assert.equal(typeof extractZipWithYauzl, 'function');
  for (const target of ['../outside', 'nested/../../outside', outside]) {
    const zip = new JSZip();
    zip.file('escape', target, { unixPermissions: 0o120777 });
    const archive = join(directory, 'hostile.zip');
    fs.writeFileSync(archive, await zip.generateAsync({ type: 'nodebuffer', platform: 'UNIX' }));
    await assert.rejects(
      extractZipWithYauzl(archive, output),
      (error) =>
        error instanceof Error &&
        error.cause instanceof Error &&
        /Zip symlink .*outside of the target directory/.test(error.cause.message),
      'Require the containment rejection, not an unavailable extractor or filesystem error',
    );
    assert.equal(fs.existsSync(join(output, 'escape')), false);
  }
  assert.deepEqual(fs.readdirSync(outside), ['neighbor.txt']);
  assert.equal(fs.readFileSync(join(outside, 'neighbor.txt'), 'utf8'), 'retain this exact version');
  assert.equal(fs.existsSync(join(output, 'escape')), false);
});

test('default and JavaScript browser extractors preserve generated regular files and neighbors', async (t) => {
  const directory = fixture(t);
  const neighbor = join(directory, 'neighbor.txt');
  fs.writeFileSync(neighbor, 'retain this version');
  const zip = new JSZip();
  zip.file('nested/photo-α.txt', 'generated archive content', { unixPermissions: 0o100644 });
  const archive = join(directory, 'regular.zip');
  fs.writeFileSync(archive, await zip.generateAsync({ type: 'nodebuffer', platform: 'UNIX' }));
  for (const [name, extract] of [
    ['default', unpackArchive],
    ['javascript', extractZipWithYauzl],
  ]) {
    const output = join(directory, name);
    fs.mkdirSync(output);
    await extract(archive, output);
    assert.equal(fs.lstatSync(join(output, 'nested', 'photo-α.txt')).isFile(), true);
    assert.equal(
      fs.readFileSync(join(output, 'nested', 'photo-α.txt'), 'utf8'),
      'generated archive content',
    );
    assert.equal(fs.readFileSync(neighbor, 'utf8'), 'retain this version');
  }
});

test('the upgraded browser helper preserves every export used by the pinned WebdriverIO utility', async () => {
  for (const name of [
    'install',
    'canDownload',
    'resolveBuildId',
    'detectBrowserPlatform',
    'computeExecutablePath',
  ])
    assert.equal(typeof browser[name], 'function', name);
  assert.equal(browser.Browser.CHROMEDRIVER, 'chromedriver');
  assert.equal(browser.ChromeReleaseChannel.STABLE, 'stable');
  // Import the consumer as well: ESM/CJS or removed-export breakage must fail
  // without downloading a browser, starting a server or opening a library.
  await import(utilities);
});

test('aborting glob during the first directory read stops descendant traversal', async (t) => {
  const directory = fixture(t);
  for (let index = 0; index < 4; index += 1) {
    fs.mkdirSync(join(directory, `child-${index}`, 'nested'), { recursive: true });
    fs.writeFileSync(join(directory, `child-${index}`, 'nested', 'photo.txt'), 'generated');
  }
  const controller = new AbortController();
  let reads = 0;
  const watchedFs = {
    readdir(path, options, callback) {
      reads += 1;
      fs.readdir(path, options, (error, entries) => {
        if (reads === 1) controller.abort(new Error('generated cancellation'));
        callback(error, entries);
      });
    },
  };
  await assert.rejects(
    glob('**/*', { cwd: directory, fs: watchedFs, signal: controller.signal }),
    /generated cancellation/,
  );
  await new Promise((done) => setTimeout(done, 30));
  assert.equal(reads, 1, 'Cancellation must prevent subsequent directory reads');
});

test('patched glob/minimatch retain native-tooling pattern and CommonJS compatibility', async (t) => {
  const directory = fixture(t);
  fs.mkdirSync(join(directory, 'nested'));
  fs.writeFileSync(join(directory, 'nested', 'photo-α.txt'), 'generated');
  fs.writeFileSync(join(directory, 'nested', 'skip.txt'), 'generated');
  const require = createRequire(service);
  const archiveUtilities = require('archiver-utils');
  const matches = archiveUtilities.file.expand({ cwd: directory, nodir: true }, [
    '**/*.txt',
    '!**/skip.txt',
  ]);
  assert.deepEqual(matches, [join('nested', 'photo-α.txt')]);
  const { Minimatch } = require('minimatch');
  assert.equal(new Minimatch('**/photo-{α,β}.txt').match('nested/photo-α.txt'), true);
  assert.equal(new Minimatch('**/photo-{α,β}.txt').match('nested/skip.txt'), false);
  assert.deepEqual(
    await glob('**/*.txt', { cwd: directory, ignore: '**/skip.txt', nodir: true }),
    matches,
  );
});

test('WebdriverIO can parse and serialize HTML with the patched DOM adapter', async () => {
  const webdriver = resolve('webdriverio', service);
  const esm = await import(resolve('cheerio', webdriver));
  const cjs = createRequire(webdriver)('cheerio');
  for (const { load } of [esm, cjs]) {
    const $ = load('<ul><li>One<li>Two &amp; three</ul>');
    assert.equal($('li:eq(1)').text(), 'Two & three');
    assert.equal($('ul').html(), '<li>One</li><li>Two &amp; three</li>');
  }
});

test('the WebdriverIO selector consumer preserves scoped, escaped and positional queries', async () => {
  const webdriver = resolve('webdriverio', service);
  const cheerioModule = resolve('cheerio', webdriver);
  const { load } = await import(cheerioModule);
  const $ = load(`
    <section id="scope"><ul>
      <li class="photo" data-name="photo-α.jpg">First</li>
      <li class="photo" data-name="photo-β.jpg">Second</li>
      <li class="scope{}">Escaped</li>
    </ul></section>
    <ul><li class="photo">Outside</li></ul>
  `);
  assert.equal($('#scope').find('li.photo[data-name$=".jpg"]:not(:first-child)').text(), 'Second');
  assert.equal($('#scope').find('li.photo:eq(0)').text(), 'First');
  assert.equal(
    $('#scope')
      .find(String.raw`li.scope\{\}`)
      .text(),
    'Escaped',
  );
  assert.equal($('#scope').find('li.photo').length, 2);
});

test('WebdriverIO parses streamed Unicode HTML and selects nested text in document order', async () => {
  const webdriver = resolve('webdriverio', service);
  const { stringStream } = await import(resolve('cheerio', webdriver));
  const $ = await new Promise((accept, reject) => {
    const stream = stringStream({}, (error, document) => {
      if (error) reject(error);
      else accept(document);
    });
    stream.write('<ul><li>Coast <b>🌊</b></li>');
    stream.end('<li>Woods &amp; hills</li></ul>');
  });
  assert.equal($('ul').find('li:contains(Coast)').text(), 'Coast 🌊');
  assert.equal($('li:last-child, li:first-child').text(), 'Coast 🌊Woods & hills');
  assert.equal($('li').last().html(), 'Woods &amp; hills');
});

test('WebdriverIO can traverse and serialize Cheerio trees with the patched parser dependencies', async () => {
  const webdriver = resolve('webdriverio', service);
  const cheerio = resolve('cheerio', webdriver);
  const selectors = resolve('cheerio-select', cheerio);
  const adapter = await import(resolve('domutils', selectors));
  const model = await import(resolve('domhandler', cheerio));
  assert.equal(adapter.isTag, model.isTag);
  const parser = resolve('parse5', cheerio);
  for (const name of ['parse5-htmlparser2-tree-adapter', 'parse5-parser-stream']) {
    assert.equal(resolve('parse5', resolve(name, cheerio)), parser);
  }
  const { load } = createRequire(webdriver)('cheerio');
  const $ = load('<article>Intro <span>港 &amp; sea</span></article>', {}, false);
  assert.deepEqual($('article').contents().toArray().map(adapter.isTag), [false, true]);
  assert.equal($('article > span').text(), '港 & sea');
  assert.equal($.html(), '<article>Intro <span>港 &amp; sea</span></article>');
});

test('the WebdriverIO selector parser escapes rule delimiters and bounds deep parsing', async () => {
  const webdriver = resolve('webdriverio', service);
  const cheerioModule = resolve('cheerio', webdriver);
  const selectors = resolve('cheerio-select', cheerioModule);
  const { parse, stringify } = await import(resolve('css-what', selectors));
  assert.throws(() => parse('.scope }body{color:red}x'));
  const escaped = String.raw`.scope\{\} body`;
  assert.equal(stringify(parse(escaped)), escaped);
  const deep = ':not('.repeat(3000) + '.photo' + ')'.repeat(3000);
  assert.equal(stringify(parse(deep)), deep);
});
