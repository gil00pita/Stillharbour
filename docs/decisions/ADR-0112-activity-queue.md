# ADR 0112 — One activity at a time per open catalog

Accepted for development on 2026-12-28.

## Context

File discovery, previews and inspections have different workers. Face
matching uses a WebView worker. The file scanner previously excluded People
but allowed other combinations to run concurrently. Sorting the drawer alone
cannot coordinate those workers.

## Decision

The [native queue](../../crates/core/src/library/activity.rs) grants one
execution slot to the first ready, unpaused request. Producers keep bounded
admission. File discovery and People share eight admissions, preview workers
have eight, and inspections have eight. People accepts one request per
catalog. Repeated requests for the same active scan or preview reuse its job.
The startup change comparison takes an idle turn without adding an Activity
history record for a clean library.

A job retains its position through a pause. Only the worker can acknowledge
a pause, at a safe boundary. The next eligible task can then start. Resuming
or changing priority never preempts the current owner. Dropping the ticket
wakes waiters. Canceling a waiter also releases its place. First previews
reserve a place during discovery and become eligible only after inventory
publication. The face matcher polls a single native ticket and yields after
checkpointing a photo. Replacing the WebView releases its ticket.

The catalog still permits only one unfinished inspection record. Keep new
inspection requests in the bounded session queue until their first turn.
A paused inspection retains that record. Other inspection requests wait for
it to finish, while unrelated jobs can proceed. Cancellation before admission
records a canceled outcome without opening a source. No catalog migration
or new on-disk command format is required.

## Boundaries and verification

Queue order and pause requests apply to the open session. On restart, use
existing recovery and explicit resume rules. Never replay an approval or
reconstruct a queued inspection from untrusted catalog data. Root leases,
maintenance exclusion, retained history and original-file protections still
apply. On-demand display, playback, sharing, and gated execution workflows
keep their own controls.

Check queue ownership, cancellation and priorities in the core tests.
Exercise People polling and Activity controls in Vitest and the generated
[desktop fixture](../../tests/desktop/library-maintenance.e2e.mjs). Record
actual results in the [implementation log](../IMPLEMENTATION_LOG.md).
Both platform workflows remain required before merge.
