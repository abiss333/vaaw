# <App name> vX.Y.Z

> Driftune is an unofficial client for SoundCloud. Not affiliated with or endorsed by SoundCloud Ltd.

<!--
Release notes are user-facing public text. Do NOT include:
- verification checklists (typecheck, tests, builds, CI, manual smoke). Those belong in the pull request description;
- file, module or function names, configuration keys, internal channels (IPC, preload, safeStorage, DPAPI, CSP);
- how security fixes work, what is being protected against, what used to be unprotected;
- build and test plumbing (visual regression, axe, snapshot bases, workflows).

For any security fix, one neutral line is enough, e.g. «Усилена защита данных входа».
Keep the sections below. Known limitations are written for the user (what to do), without internal terms.
-->

## What's new
-

## Что скачать
Единственная сборка: **`Driftune-Setup-X.Y.Z-x64.exe`** (обычный установщик для текущего пользователя, без админа). Обновления придут сами: при запуске приложение найдёт новую версию, предложит «Скачать», установит при перезапуске. Настройки и сессия SoundCloud сохраняются. `.blockmap` и `latest.yml` прикреплены к этому релизу. Это метаданные автообновления (дельта-загрузка), а не альтернативные сборки.

For Russian/Belarusian networks where soundcloud.com is blocked: open the app, click «У меня есть токен» on the sign-in screen and paste your `oauth_token` (see README).

Updating from the WaveCloud builds: run `Driftune-Setup` once. Your settings, «Моя волна» memory and active session are migrated automatically on first launch.

## Verify your download
Every release ships `SHA256SUMS.txt`. Verify before running (Windows PowerShell):

```powershell
Get-FileHash .\Driftune-Setup-X.Y.Z-x64.exe -Algorithm SHA256
# compare with SHA256SUMS.txt
```

## Windows SmartScreen
This build is not yet Authenticode-signed (an application to SignPath Foundation is pending). Windows may show «Windows protected your PC». Click «More info» → «Run anyway». Only download from this page and verify the SHA-256 above.

## Known limitations
- The unofficial SoundCloud internal API may change at any time. If something breaks after an update, open «Настройки → О приложении → Проверить сейчас».
- iOS builds are not available; Windows x64 only.
- Auto-update is offered only for versions older than the latest. If the update fails to download, open «Настройки → О приложении → Проверить сейчас».

## Legal
Usage at your own risk. See `legal/TERMS.md`, `legal/PRIVACY.md`, `legal/THIRD_PARTY_NOTICES.md`. Do not share builds containing a SoundCloud session.
