# Security Policy

Driftune is a free, unofficial SoundCloud client. It has no server of its own, no analytics, no telemetry. This policy describes how to report security problems and which versions receive fixes.

## Supported versions

| Version | Supported |
|---|---|
| Latest release | Yes |
| Older releases | No — update to the latest release |

## Reporting a vulnerability

**Do not open a public issue for security problems** (token leaks, unsigned-build tampering, RCE via IPC, secret handling).

Preferred: use GitHub's **private vulnerability reporting** (Security → Report a vulnerability) on this repository. If that is unavailable, open a minimal public issue asking for a private contact without details, and the maintainer will provide one.

Please include:
- affected version and platform (Windows);
- steps to reproduce and expected vs actual behavior;
- impact assessment (what an attacker can reach: your account, your machine, other users);
- logs with secrets removed (never include your `oauth_token`, cookies or wave memory exports).

## Response expectations

- Acknowledgement within a few days; this is a hobby project maintained by one person.
- Fix, release and credit in the release notes after a reasonable coordination period.

## Scope notes

- SoundCloud's internal API changes are not vulnerabilities (availability issues go in regular issues).
- The embedded sing-box proxy is a generic network tool; misusing it is out of scope, but bypassing its traffic/routing guarantees or leaking unselected traffic is in scope.

## For users

Download only from this repository's Releases, verify `SHA256SUMS.txt`, and never send your `oauth_token` or cookies to anyone. Maintainers will never ask for them.

## Security model (since v0.24.1)

This section summarizes how the app tries to protect you. It is a summary for users, not a substitute for reading the code.

- Your SoundCloud `oauth_token` is attached only to HTTPS requests whose host is `soundcloud.com` or a subdomain of it. Requests to any other host are refused before they are sent (only unauthenticated, token-less public requests go through unchanged). Redirects that change the origin drop `Authorization` and `Cookie`.
- The main window cannot navigate away from the app (packaged `file://` build / the dev server in development): navigation and redirects to other addresses are blocked, and the window works under a Content Security Policy without `unsafe-eval` and without remote scripts.
- External links open only over HTTPS, without credentials in the URL; the release page opens only `github.com/abiss333/vaaw`.
- At rest, the OAuth token is stored encrypted with the OS facility (DPAPI on Windows), never as plain text — and the same holds for the backup copy (`driftune-config.json.bak`). If the protected store is unavailable, the token is not written to disk at all; it stays in the session cookies of the app, and you may need to sign in again after a restart.
- IPC handlers answer only to the main window loaded from the app's own address.

No third party receives your token: the app has no telemetry. Proxy providers see the relayed traffic only; SoundCloud sees what the SoundCloud web client would see.
