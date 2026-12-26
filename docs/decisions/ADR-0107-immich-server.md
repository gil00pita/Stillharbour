# ADR 0107 — Stillharbour as a destination for Immich clients

2026-12-24. The owner selected the published Immich apps and Pixels with
Stillharbour acting as the server. This supersedes the custom phone client
and QR proposal in [ADR 0105](ADR-0105-mobile-backup.md). The desktop
experiment is approved for generated fixtures on one selected private
interface with a trusted HTTPS name, OS credentials and a per-device grant.
The ordinary app cannot start this experiment.

## Compatibility boundary

[Immich publishes iOS and Android apps](https://immich.app/download).
[Pixels](https://apps.apple.com/uy/app/pixels-self-hosted-photos/id6759816094)
is an independent Apple client for an Immich server. Neither a separate
Immich installation nor a folder export meets the requested server role.
Using those clients avoids maintaining a separate mobile application but
leaves Stillharbour responsible for versioned server behaviour. A client
can offer to free phone storage after it believes a transfer succeeded.
A false duplicate or upload acknowledgement could cost the only copy.

The reference is the [v4.0.1 OpenAPI schema](https://github.com/immich-app/immich/blob/v4.0.1/open-api/immich-openapi-specs.json).
The [HTTP experiment](../../crates/core/src/backup/mobile_receipt/receiver/immich.rs)
uses a Rust Axum router in memory and Tower requests in development tests.
No socket, server process, TLS endpoint, production account or third-party
server code is bundled. The seven routes exercise only these cases.

| Request                            | Fixture behaviour                                                                                                                                                                                                                                                       |
| ---------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| GET /.well-known/immich            | Return a same-origin /api endpoint as read by the [pinned client](https://github.com/immich-app/immich/blob/v4.0.1/mobile/lib/services/api.service.dart).                                                                                                               |
| POST /api/auth/login               | Issue a new bearer for one generated non-admin account. Invalidate its previous session.                                                                                                                                                                                |
| POST /api/auth/validateToken       | Require the active bearer and an unrevoked journal entry.                                                                                                                                                                                                               |
| POST /api/auth/logout              | Invalidate only the presented current session.                                                                                                                                                                                                                          |
| GET /api/server/ping               | Return the documented pong. No server-version claim.                                                                                                                                                                                                                    |
| POST /api/assets/bulk-upload-check | Echo at most 64 bounded item IDs with accept to request bytes. Never confirm presence by SHA-1.                                                                                                                                                                         |
| POST /api/assets                   | Require the generated session, exact reviewed file, dates and bytes. Verify optional checksum hints. Reject extra parts including sidecars. Return 201 only after verified publication and journal commit. Revalidate on retry before returning 200 with the same UUID. |

The fixture has one known source and a separate private directory per
approval. It buffers up to 1 MiB plus 8 KiB of multipart overhead. Native
file reads and writes use PacedIo, with 64 KiB chunks. This limit does not
cover multipart parsing, SQLite, OS caches or other processes. The mock
bearer represents a grant. It cannot establish client identity. A journal
reopen exercises request boundaries, not process termination or power loss.
The Windows test reuses the owned-file publication primitive on generated
data only. macOS uses exclusive publication and directory flush. Neither
test authorizes adoption of these primitives for untrusted production paths.

The [session fixture](../../crates/core/src/backup/mobile_receipt/receiver/immich/auth.rs)
uses generated credentials in memory. Three failed attempts trigger a
30-second cooldown. A session expires after five minutes. Login accepts
at most 4 KiB, preflight at most 32 KiB. Each fixture allows one concurrent
upload and ten seconds to read its multipart body. The receiver rechecks
the grant after parsing, then holds the device lock through publication.
A competing session change can receive a busy response. This experiment
does not guarantee immediate cancellation of an active filesystem call.

The pinned schema also defines GET /api/users/me and POST /api/sync/stream
and /api/sync/ack. These remain unsupported. A stream needs ordered, scoped
catalog changes and a reset strategy. Acknowledging a client cursor requires
durable per-session state. An upload receipt cannot stand in for that state.

## Development listener and setup

The [test-only LAN probe](../../crates/core/src/backup/mobile_receipt/receiver/immich/lan.rs)
binds one explicit IPv4 address and admits one private peer. The name must
resolve exclusively to the selected interface. Verify the chain against
platform trust before binding and before serving a peer. Reject mismatched
SNI and Host values, browser origins and queries. Stop after five minutes,
128 accepted connections or interruption. Revoke the generated account
and clean up its run-owned credential references on normal shutdown.
A killed process can leave credentials behind. See [Development](../DEVELOPMENT.md#mobile-https-development-probe).

The desktop wizard stores the nonsecret proposed hostname, port, provider
and a preset pattern in catalog-scoped local preferences. The explicit
native DNS check is informational. [DuckDNS](https://www.duckdns.org/spec.jsp)
and [No-IP](https://www.noip.com/integrate/request) support update requests
that can infer an external IP. Use the provider's own browser setup and
local DNS instead of automatically publishing the desktop address or
handling an account update token. No firewall or router change is made.

## Before production clients can connect

1. Check [endpoint resolution and session lifecycle](https://github.com/immich-app/immich/blob/v4.0.1/mobile/lib/services/auth.service.dart)
   against pinned builds of each client. Record discovery, authentication,
   version negotiation, configuration, user scope, asset reads, pagination,
   thumbnails, sync stream, acknowledgements and background retry behaviour.
   Do not invent an Immich version, empty timeline or successful sync marker
   to bypass a client prerequisite. If an upload-only account cannot operate
   safely, leave that client unavailable. Refuse deletion and replacement.
2. The approved development exposure is
   explicit start on a selected private interface, a trusted certificate for
   its host, no automatic firewall changes, public forwarding or discovery.
   Keep keys in OS storage. On expiry, name change or failed renewal stop
   accepting work. Require fresh review for changed endpoint identity.
   Use a distinct scoped account per device, never a reused Immich password.
   Bind the authenticated session to the catalog, destination and approval
   generation. Ignore client device headers as authorization.
3. Provide desktop revocation for a lost phone. Persist revocation, invalidate
   sessions and queued requests, stop active streams and fence publication
   against revocation. Retain uncertain bytes for review. Require a new grant
   on re-enrolment. Enforce rate, concurrency, request, staging, account and
   disk-reserve limits before reading and during streams, including retries.
   An idempotent retry must prove the same resource and scope. A legacy
   checksum hint cannot authorize a skipped transfer or source removal.
4. Require deliberate desktop destination approval and explain local network
   and photo permissions in each client. Preserve partial access, unresolved
   companions and provenance. Bind each resource to an immutable revision.
   Separate file publication from catalog commit and reconcile both on reopen.
   Withhold success until all required state is safe. Test generated assets
   on actual devices before advertising support.
5. [Immich background uploads](https://docs.immich.app/features/mobile-backup/)
   depend on OS scheduling. A desktop cannot infer the set of unseen phone
   items. Display only observed scope and check times. Keep automatic grants
   separate from manual transfer. [Server backup guidance](https://docs.immich.app/administration/backup-and-restore/)
   distinguishes media and database recovery. Require independent Stillharbour
   catalog and exact-resource restore evidence under the preservation contract.

See the [plan](../MOBILE_BACKUP_PLAN.md) and [execution log](../IMPLEMENTATION_LOG.md).
