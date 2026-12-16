# Security Policy

WaveCloud is a free, unofficial SoundCloud client. It has no server of its own, no analytics, no telemetry. This policy describes how to report security problems and which versions receive fixes.

## Supported versions

| Version | Supported |
|---|---|
| Latest release | Yes |
| Older releases | No — update to the latest release |

## Reporting a vulnerability

**Do not open a public issue for security problems** (token leaks, unsigned-build tampering, RCE via IPC, secret handling).

Preferred: use GitHub's **private vulnerability reporting** (Security → Report a vulnerability) on this repository. If that is unavailable, open a minimal public issue asking for a private contact without details, and the maintainer will provide one.

Please include:
- affected version and platform (Windows / iOS);
- steps to reproduce and expected vs actual behavior;
- impact assessment (what an attacker can reach: your account, your machine, other users);
- logs with secrets removed (never include your `oauth_token`, cookies or wave memory exports).

## Response expectations

- Acknowledgement within a few days; this is a hobby project maintained by one person.
- Fix, release and credit in the release notes after a reasonable coordination period.

## Scope notes

- SoundCloud's internal API changes are not vulnerabilities (availability issues go in regular issues).
- The embedded sing-box proxy is a generic network tool; misusing it is out of scope, but bypassing its traffic/routing guarantees or leaking unselected traffic is in scope.
- The iOS build embeds Libbox (GPL-3.0). Public redistribution of unsigned `.ipa` files requires GPL-compatible terms; see `legal/THIRD_PARTY_NOTICES.md`.

## For users

Download only from this repository's Releases, verify `SHA256SUMS.txt`, and never send your `oauth_token` or cookies to anyone. Maintainers will never ask for them.
