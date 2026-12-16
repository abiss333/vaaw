# <App name> vX.Y.Z

> WaveCloud is an unofficial client for SoundCloud. Not affiliated with or endorsed by SoundCloud Ltd.

## What's new
- 

## Install / Update
- Windows portable: download the `.exe` below, no installation required.
- For Russian/Belarusian networks where soundcloud.com is blocked: open the app, click «У меня есть токен» on the sign-in screen and paste your `oauth_token` (see README).
- Reinstalling over an existing copy keeps your settings and wave memory.

## Verify your download
Every release ships `SHA256SUMS.txt`. Verify before running (Windows PowerShell):

```powershell
Get-FileHash .\<file>.exe -Algorithm SHA256
# compare with SHA256SUMS.txt
```

## Windows SmartScreen
This build is not Authenticode-signed yet (an application to SignPath Foundation is pending). Windows may show «Windows protected your PC». Click «More info» → «Run anyway». Only download from this page and verify the SHA-256 above.

## Checks performed
- [ ] `npm run typecheck` and `npm test` (N tests, M files)
- [ ] Windows portable build in CI: https://github.com/abiss333/vaaw/actions/runs/<run-id>
- [ ] iOS unsigned build in CI: https://github.com/abiss333/vaaw/actions/runs/<run-id>
- [ ] Manual smoke on a real account: sign in → wave → queue/shuffle → like → EQ → lyrics → sign out

## Known limitations
- Unofficial SoundCloud internal API may change at any time.
- No public iOS distribution (free 7-day signing; the .ipa in artifacts is for personal sideloading only).

## Legal
Usage at your own risk. See `legal/TERMS.md`, `legal/PRIVACY.md`, `legal/THIRD_PARTY_NOTICES.md`. Do not share builds containing a SoundCloud session.
