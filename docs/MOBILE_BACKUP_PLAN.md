# Stillharbour Backup & Sync implementation plan

Started 2026-12-23 at `1f13127`. This is a development handoff. Use the
[build reference](CODEX_SPEC.md) for available features and the
[implementation log](IMPLEMENTATION_LOG.md) for evidence.

## Resume here

**Current checkpoint, 2026-12-23.** B1 and B2a are implemented locally.
For reruns use the checks below and read the dated log for platform coverage.
Next is **B2b**. Start with a protocol and security review of ADR 0105,
including how a user revokes a lost phone. Pairing and a LAN listener are
still proposals. Keep all existing execution gates closed.
[Photos import](IMPORT_SOURCES.md) can index a manually transferred folder.
It provides no pairing, upload receipt or evidence for B2b.

1. Read AGENTS.md and its current documents, [preservation](PRESERVATION_CONTRACT.md),
   [release gates](RELEASE_STATUS.md) and [ADR 0105](decisions/ADR-0105-mobile-backup.md).
2. Run `git status --short --branch`, `git log -1 --oneline` and `git diff`.
   Inspect untracked and staged work too. Preserve unrelated edits. Reconcile
   this checklist against the actual files before continuing.
3. Start at the first unfinished step whose prerequisites hold. Recheck its
   tests after interruptions or input changes. Record the work, checks, failures,
   pending gates and next action here and in the log before handing off.
   Never infer a pass from a checkbox or reuse a mutation approval after restart.
4. Use only generated, run-owned fixtures. No personal catalog, real phone
   library, listener, credentials, firewall change or production copy is
   needed for the first two steps.

## Checkpoints

- [x] **B1. Desktop workspace.** Provide separate Backup, Folder Sync and Devices entries.
      Start Backup on Overview with real catalog availability. Provide Devices, Folder Sync,
      Backups and Restore. Keep pairing unavailable with a reason. Load workflows
      only on deliberate navigation. Preserve saved comparisons, review, Jobs,
      catalog switch stops and recovery. Check keyboard use, narrow layouts,
      capability and error states, tests and native navigation selectors.
- [x] **B2a. Restart experiment.** Prove durable item checkpoints with generated
      bytes and a disposable database. Close and reopen at interruption boundaries,
      reject changed identities, reconcile lost replies, and distinguish receipt
      from verification. No network service or production migration.
- [ ] **B2b. Receiver review and local fixtures.** Review the trust model,
      runtime and protocol with the owner before implementing pairing. Specify
      device revocation, replay and quota limits, certificate lifecycle, LAN
      exposure, and permission prompts. Test an isolated receiver with a generated
      peer, including a hostile filename, wrong peer, interrupted stream, lost
      acknowledgement, disk full and stale authorization. Verify native staging,
      revalidation, throttling and no-replace publication on Windows and macOS.
- [ ] **B3. Manual mobile transfer.** Test native PhotoKit and Android media
      access on physical devices with generated assets. Compare runtime options
      before choosing a shell. Pair by expiring QR plus desktop confirmation,
      select scope, review destination and transfer manually. Test limited and
      revoked access, device lock, termination, cloud-only resources, denied
      network access and low storage. Record exact OS, build and resource coverage.
- [ ] **B4. Library integration.** Reuse Structure planning, Jobs and indexing.
      Preserve each device's separate destination and resource provenance, original
      names, capture metadata, motion clips, RAW pairs, edits and sidecars. Test
      collisions, repeated batches and changed revisions. Index only after verified
      publication. Keep incomplete bundles visible. No source or destination deletion.
- [ ] **B5. Optional automatic runs.** Review bounded authorization separately.
      Test OS scheduling, Wi-Fi and power constraints, desktop sleep, offline
      destinations and expired change tokens on actual devices. Resume only
      under valid authority. Always offer manual retry and show last checked scope.
- [ ] **B6. Recovery evidence.** Connect qualified snapshot and restore adapters.
      Report copied, verified, snapshotted and restore-tested coverage separately
      by version, time and failure domain. Test loss of a phone, a desktop and a
      repository independently. Require applicable M4, preservation, packaging,
      transport and native gates before any production claim.

## Restart contract for incoming media

The desktop journal binds a transfer to catalog, device, destination identity,
approved plan, asset, immutable revision and resource role. Record expected
length and content evidence. A name or timestamp alone cannot identify a retry.
Persist intent before writes. Acknowledge only durable progress. A repeated
request after a lost reply returns the reconciled state without making a new copy.

On reconnect, reauthorize and inspect the journal, actual staging object and
final target. Resume a range only if both sides prove the same revision,
offset and prefix. Otherwise retain uncertain bytes and review a fresh staging
attempt. Reopen and compare the whole resource before publication. Journal
publication intent separately from catalog commit. If a crash leaves either
uncertain, inspect identities and contents before continuing. Block conflicts,
pause offline devices and retain existing versions. Never infer full photo
coverage from a partial permission grant or a successful upload.

## Validation

From the repository root, run the focused checks below.

```sh
npm run typecheck
npm run lint
npm test -- src/components/BackupScreen src/components/SyncScreen src/components/SnapshotWorkflow src/components/CatalogSwitchStopped src/components/App/App.test.tsx src/components/StructureFormatter src/components/SyncWorkflow
cargo test --locked -p stillharbour-core --lib backup::mobile_receipt
cargo fmt --all -- --check
cargo clippy --locked -p stillharbour-core --lib --tests -- -D warnings
git diff --check
```

The [receipt fixture](../crates/core/src/backup/mobile_receipt.rs) reopens
SQLite for each request. Its 1 MiB item limit and 64 KiB chunk limit are
experiment bounds. It can compare against a complete generated source on
every request. Staged bytes and progress share one database transaction.
It cannot establish file publication safety, handle an actual phone stream
or prove survival of power loss. Do not adapt this storage layout to a live
catalog. B2b needs separate journal and native staging fault tests.

For native navigation, follow the [desktop isolation instructions](DEVELOPMENT.md#isolate-native-automation).
Run the generated cases serially, then rebuild the ordinary frontend.

```sh
npm run desktop:test:build
node node_modules/@wdio/cli/bin/wdio.js run wdio.conf.mjs --spec tests/desktop/page-chrome.e2e.mjs
node node_modules/@wdio/cli/bin/wdio.js run wdio.conf.mjs --spec tests/desktop/utilities-scans.e2e.mjs
node node_modules/@wdio/cli/bin/wdio.js run wdio.conf.mjs --spec tests/desktop/m4-application.e2e.mjs
npm run build
npm run release:check
```

Follow [Development](DEVELOPMENT.md#validation-and-ci). Run focused frontend
tests, typecheck and lint for B1. Run Rust tests, formatting and Clippy for B2a.
Check documentation links, formatting and `git diff --check` each time.
Keep native desktop, mobile, failure injection and both-platform CI evidence
separate. See the archived [preservation tests](changelog/2026-11-09/docs/PRESERVATION_TESTS.md)
and [library cases](changelog/2026-11-09/docs/LIBRARY_FEATURES_TESTS.md),
especially PS-013, PS-015, LF-015, LF-028 and LF-051.
