# ADR 0111 — Guest gallery access and private contributions

Accepted for development on 2026-12-28. This extends
[ADR 0110](ADR-0110-desktop-sharing.md). The desktop owns all grants.
The browser receives the reviewed copies and a limited permission set.

## Routing

The native HTTP handler serves each gallery at `/s/<gallery-id>#<secret>`.
The public UUID identifies the grant. Keep the bearer secret in the fragment.
The gallery sends both credentials and the gallery ID in headers, and the
server rejects a mismatch. Retain the former `/s/#<secret>` entry point. The production
[frontend entry](../../src/bootstrap.ts) also handles gallery routes before
loading the desktop. If a web host falls back to the desktop index, the
[guest entry](../../src/guest.ts) uses the same HTML, CSS and browser script.
It first checks the HTTPS gallery’s credential-free readiness endpoint.
An HTML response instead of a 204 indicates broken forwarding. Never start
desktop IPC for a gallery. A rewritten path with a gallery fragment still
uses that check. Ordinary browser visits to the desktop frontend receive
[routing help](../../src/browser.ts) without requesting credentials.
DNS, certificates, the private-network boundary
and proxy configuration remain with the owner.

## Access and lifetime

The capability stays in the fragment and is sent as a bearer header with
redirects and cookies disabled. Use an optional generated passcode or a
sender-chosen 8-character minimum password up to 128 UTF-8 bytes. The latter
uses an ephemeral random ring HMAC-SHA256 key and verification tag in memory.
No password database or reusable password is returned. The request’s Debug
implementation redacts access settings. The code header uses base64 for
UTF-8 transport. HTTPS protects it in transit. Limit failures per link to
eight in a 30 second window. The trusted proxy must also restrict traffic.

Use both wall-clock and monotonic deadlines, including custom end dates.
Share the expiry timestamp with authorized viewers. Grant viewing by default.
Only download-enabled grants can fetch attachment responses. Viewers can
still save visible pixels. Require the same authorization for every image,
download and upload. Closing the app or switching catalogs ends all links.

## Managing active links

Keep the album label, photo display names and small thumbnails in the
same in-memory snapshot as the approved images. Return this data only
through owner IPC. List one cover per grant and fetch the full set by
grant ID on demand. The public manifest has an explicit field list.

Change the expiry under the host lock after pruning ended grants. Require
the previously displayed expiry and a strictly later timestamp within the
publication limit. Cap the monotonic extension by both the approved increase
and the remaining wall-clock lifetime. Do not rotate credentials or rebuild
images. Guest pages recheck the authenticated manifest on return and at
one-minute intervals. Failures never authorize a longer lifetime.
Revocation removes only the chosen grant and its history record.

## Share history

Grants remain in memory, so closing the app still ends them. A separate record
per share, with its cover and review thumbnails, is written atomically to
`shared-history` in app data, outside the catalog and its backups. Records omit
the address, passcode and password and always load as ended. They are kept up to
50 entries without dropping active ones. Loading a different catalog ID, catalog
restore and app reset delete them. The files are unencrypted. A failed history
write during a guest visit does not block the gallery.

Each grant keeps an in-memory open count and last-open time for the owner. An
authorized manifest request counts unless the guest page marks it as an expiry
recheck with `X-Gallery-Recheck`. The header is client-controlled, so the count
is usage information, not an audit trail.

## Receiving guest photos

Permit one bounded same-origin POST at a time through the existing listener.
Require the configured Host, exact Origin and Content-Length. Accept only
JPEG and PNG up to 8 MiB and 20 million pixels with a maximum 8192-pixel
dimension. Decode on a blocking worker with allocation limits, apply
orientation, flatten transparency, limit the long edge to 4096 pixels and
re-encode as JPEG. The client sends no filename. A changed or expired grant
cannot publish a pending upload.

Incoming photos never enter the catalog or the public snapshot. The owner
inbox is limited to 24 JPEGs and 48 MiB across all grants, excluding previews
and in-flight work. Link revocation does not discard accepted contributions.
The owner can discard individual uploads or open a temporary JPEG through
the existing native photo adapter to save a copy with a system app. Temporary
handoffs are bounded separately. Closing the app or switching catalogs clears
the in-memory inbox. No automatic import, upload to a provider or original-file
write is authorized. Wider network and packaged release checks remain open.
