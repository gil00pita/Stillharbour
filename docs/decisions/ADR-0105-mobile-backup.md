# ADR 0105 — Mobile backup boundaries

Updated 2026-12-24 by [ADR 0107](ADR-0107-immich-server.md) for published clients.

2026-12-23. Desktop navigation and an isolated restart experiment are in scope.
The network design and mobile runtime remain proposed pending security review
and owner approval. See the [checkpoints](../MOBILE_BACKUP_PLAN.md).

## Context

Folder comparison observes two locations. Snapshot recovery needs separate
repository authorization. A phone can supply only the resources its OS exposes.
Combining navigation must preserve those distinctions.

## Decision

Share the desktop workspace, leaving each existing engine and its capability
checks intact. Explore one-way, device-scoped receive into an approved location.
Keep the restart prototype out of production builds and the live catalog.
The desktop alone owns paths, publication, journaling and catalog access.

For a future opt-in LAN receiver, evaluate an authenticated encrypted transport
with a short-lived single-use pairing challenge, desktop confirmation, OS-held
revocable device credentials and bounded requests. A discovered address is
never proof of identity. A paired device cannot read other libraries, choose a
native path, replace content, delete files or access repository credentials.
Stop on changed trust, catalog or destination. No network entitlement, open
port, bundled service or background startup is approved by this record.

## Alternatives and consequences

Shared writable SQLite would bypass catalog ownership. Two-way mirroring
would propagate deletions. Hosted relay would introduce accounts and a new
trust boundary. Keeping the first transfer local requires both endpoints to
be available. Native permission, resource fidelity, suspension, authentication
and recovery tests remain prerequisites. See the [log](../IMPLEMENTATION_LOG.md)
for actual checks. This decision grants no production mutation authority.
