# ADR 0110 — Desktop-hosted photo galleries

2026-12-28. Stillharbour hosts galleries on the owner’s computer.
[ADR 0111](ADR-0111-guest-permissions.md) extends the initial read-only
protocol below with guest permissions, an optional password, custom expiry,
a browser fallback and a private upload inbox.
[ADR 0116](ADR-0116-private-browser-login.md) adds independent browser login.
When enabled, a separate adapter can read bounded pages of cached previews.
Guest requests cannot use this adapter.
Sharing is independent of the test-only mobile receiver. No phone account,
backup credential, provider account or remote catalog access is involved.

## Decision

Use the address saved in Settings → Hostname as the sole source of the
public origin. The native adapter validates the HTTPS origin from the main
window, binds it to the reviewed draft and rejects a change on publication.
This removes a second process-level setting. It does not verify DNS or TLS.
The desktop adapter normalizes an explicit HTTPS port 443 to the same origin as an omitted port.
For that origin the proxy may preserve a Host header with or without `:443`.
Custom HTTPS ports 1024–65535 must match exactly. The hostname form also
accepts HTTP on port 80 as a saved preference. Gallery passwords, bearer
tokens and private images still require HTTPS.

The [desktop adapter](../../src-tauri/src/sharing.rs)
creates a bounded, in-memory snapshot of re-encoded JPEGs. Preparing a review
does not start the server. One draft is valid for ten minutes. Publishing
consumes that exact draft. Changing album membership, tags or rotation cannot
add or change photos in it. A single gallery may use 48 MiB, all active
galleries together 144 MiB and eight links. These limits count JPEG bytes,
excluding decoding, IPC, thumbnails and outstanding responses.

The [HTTP service](../../src-tauri/src/sharing/server.rs) owns no library,
database or filesystem handle. As of 2026-12-29, its only listener binds
IPv4 loopback on a catalog-scoped local proxy port. The optional `local_port`
on `share_publish` accepts 1024–65535 and defaults to 47831 for older clients.
The external HTTPS origin stays independently validated. A busy port fails
without consuming the draft. Only one endpoint may be active. Reject
conflicting publications and fence older connections from a subsequent
listener on another port. The trusted local proxy provides HTTPS on a
dedicated origin. There
is no app TLS key, direct LAN bind, automatic firewall change or port forwarding.
Allow eight concurrent connections, one GET per connection, bounded request
buffers and a 15-second connection lifetime. Stop after the last link ends and browser login is off.
A fatal accept error drops all grants. Other local processes and the proxy
are inside the trust boundary. Keep the proxy disabled when the endpoint
cannot be trusted, including on shared computers where another process could
bind the same port. See [setup](../DEVELOPMENT.md#desktop-sharing).

The link carries a random UUIDv4 secret in the URL fragment. The gallery
sends it as a bearer header and, optionally, a separate generated 12-digit
hex passcode. Authorize both manifest and numbered image requests. Require
the configured Host and reject foreign Origin, query strings and other
methods. Do not log headers. No third-party gallery assets or cookies.
Titles are text. Do not return native IDs, album names, original files,
metadata, file paths or source URLs. A user may put identifying information
in a gallery title or image. Recipients and their browsers can retain copies.

## Alternatives and limits

Cloud publishing would transfer copies elsewhere. Direct HTTPS would require
certificate and key lifecycle management in the desktop app. A persistent
SQLite grant store would require secret custody, restart and restore decisions.
Use process memory so quitting or preparing catalog activation clears access.
The nonsecret address and warning preference persist per catalog on this machine.
Revoke blocks future requests. Bytes already authorized may finish transferring.

This is a private-network development feature. Verify the TLS proxy, origin
isolation, certificate renewal, resource limits, client behaviour and both
desktop platforms before considering wider exposure. No public hosting or
packaged release qualification follows. For actual results see the
[implementation log](../IMPLEMENTATION_LOG.md).
