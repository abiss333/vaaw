# <App name> vX.Y.Z

> Driftune is an unofficial client for SoundCloud. Not affiliated with or endorsed by SoundCloud Ltd.

## What's new
- 

## Which build should I download?
- **`Driftune-Setup-X.Y.Z-x64.exe` (recommended)** — NSIS installer for the current user, no admin rights. Auto-checks for updates on launch; when a new version appears you get «Скачать» → background download → installs on restart. Settings and your SoundCloud session are kept.
- **`Driftune-Portable-X.Y.Z-x64.exe`** — single-file portable, nothing to install. It does **not** self-update; the app will tell you when a new release is out (Settings → «Обновление Driftune») and you replace the file manually.
- For Russian/Belarusian networks where soundcloud.com is blocked: open the app, click «У меня есть токен» on the sign-in screen and paste your `oauth_token` (see README).

Updating from the WaveCloud builds: run `Driftune-Setup` once (or overwrite the portable exe) — your settings, «Моя волна» memory and active session are migrated automatically on first launch.

## Verify your download
Every release ships `SHA256SUMS.txt`. Verify before running (Windows PowerShell):

```powershell
Get-FileHash .\Driftune-Setup-X.Y.Z-x64.exe -Algorithm SHA256
# compare with SHA256SUMS.txt
Get-FileHash .\Driftune-Portable-X.Y.Z-x64.exe -Algorithm SHA256
```

## Windows SmartScreen
This build is not yet Authenticode-signed (an application to SignPath Foundation is pending). Windows may show «Windows protected your PC». Click «More info» → «Run anyway». Only download from this page and verify the SHA-256 above.

## Checks performed
- [ ] `npm run typecheck` and `npm test` (N tests, M files)
- [ ] Windows build in CI: https://github.com/abiss333/vaaw/actions/runs/<run-id> (portable + NSIS + `latest.yml` + `.blockmap`)
- [ ] iOS unsigned build in CI (only when `ios/**` changed): https://github.com/abiss333/vaaw/actions/runs/<run-id>
- [ ] Manual smoke on a real account: sign in → wave → queue/shuffle → like → EQ → lyrics → sign out
- [ ] NSIS upgrade path smoke: v(N-1) → vN update offer → quitAndInstall → settings/session intact

## Known limitations
- Unofficial SoundCloud internal API may change at any time.
- No public iOS distribution (free 7-day signing; the `.ipa` is for personal sideloading only).
- Portable build does not self-update; use the Setup build for one-click updates.

## Legal
Usage at your own risk. See `legal/TERMS.md`, `legal/PRIVACY.md`, `legal/THIRD_PARTY_NOTICES.md`. Do not share builds containing a SoundCloud session.
