# ADR 0116 — Private browser login

2026-12-29. A library owner can sign in from a browser on their private
network. A [guest link](ADR-0110-desktop-sharing.md) authorizes only its
published snapshot. Using that grant for a live catalog would expose photos
the owner never included in the link.

## Decision

Use an independent, off-by-default owner service. Only the main desktop
window can set the password and enable access. Bind only the selected IPv4
loopback port. Use the saved HTTPS hostname as the optional external
origin, validated in the same adapter as guest links. An existing guest
listener can be shared at the same endpoint. Either service can stop
independently. With neither active, the listener closes.

Require the exact Host and same-origin POSTs. Allow direct HTTP login on
`127.0.0.1` or `localhost` at the bound port only, rejecting proxy headers.
This works without external configuration. For network login require a
saved HTTPS origin and a single HTTPS forwarded protocol from the trusted
proxy. Guest sharing still requires HTTPS. Reject query strings. Serve local HTML, CSS, JavaScript and the owner logo.
Use a restrictive content security policy and no-store responses. The proxy
terminates TLS and must be trusted, as must local processes. Direct public
hosting and desktop certificate management remain outside this decision.

Use the existing process-only keyed verifier pattern from
[guest access](ADR-0111-guest-permissions.md). Accept 12 or more characters
and up to 128 UTF-8 bytes without control characters or blank passwords.
Use a separate random HMAC key, verify through ring and exclude credential
requests from diagnostics and test events. A persistent login would require
OS credential lifecycle, reset and recovery decisions. Do not put a password
or reusable verifier into application preferences, catalog backups or logs.

Limit failed logins to five per minute across clients. A successful login
resets the failure count and issues a random bearer token distinct from
guest tokens. Keep at most four sessions, each valid for 30 minutes.
The browser holds its token in page memory and clears displayed pixels on
sign-out, failed session checks or page exit. Password replacement and
disabling revoke every session. Disabling retains the password verifier.
Closing the application, reset or catalog replacement clears access.

## Data boundary

The HTTP handler can request one fixed read-only view through a scoped
reader. Acquire catalog admission and use a weak library reference. Serve
12 entries at a time with at most 128 continuation cursors per browser.
Keep cursors native. Only the page number, navigation flags and re-encoded
previews cross the boundary. Missing cached previews are unavailable.
No native commands, metadata, original-file reads, upload or editing routes
are exposed to a signed-in browser.

Serialize preview work on a blocking worker. Recheck the session before
releasing a result. JPEGs contain visible pixels at up to 512 pixels on
the long edge with catalog rotation applied. Browsers can retain pixels
already delivered. Stopping access cannot erase saved copies.

## Evidence and limits

See the [implementation log](../IMPLEMENTATION_LOG.md) and
[proxy setup](../DEVELOPMENT.md#desktop-sharing). Local Windows validation
uses generated sources and a disposable loopback proxy. Packaged builds,
macOS and deployment-specific TLS, DNS and network isolation require
independent verification.
