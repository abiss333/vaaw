# Release process

> **A merge is not the end of a task.** Every merged pull request that changes the app ships a release in the same session: version bump, in-app changelog article, release notes, tag, CI build, asset verification. Stopping after the merge is a process error (it happened at 0.28.12 and must not repeat). Skip the release only when the user explicitly says not to release.

Releases are produced by CI; manual steps are only packaging and publishing.

Release notes (`.github/release-notes/vX.Y.Z.md`, used by the release workflow as the GitHub Release body), the in-app «Что нового» article (`src/renderer/services/changelog.ts` + `locales/{ru,en}/common.json` under `changelog.*`) and `.github/RELEASE_TEMPLATE.md` are user-facing public text. They are written for users, not for developers:

- No verification checklists (typecheck, test counts, builds, CI, Playwright, axe, manual smoke, checkboxes). The technical verification goes into the pull request description (what passed, what did not), never into the release notes.
- No internal names: files, modules, functions, configuration keys, internal channels (IPC, preload, safeStorage, DPAPI, CSP).
- Security fixes get one neutral line, e.g. «Усилена защита данных входа». No mechanics, no «before it was like this, now like this», nothing about what is protected against.
- Known limitations are written for the user (what to do), without internal terms. Keep the sections «Что скачать», «Проверьте загрузку» (SHA-256), «Windows SmartScreen», «Известные ограничения», «Юридическая информация».

Before every release, read the new notes and the in-app «Что нового» text against this list. Old notes had the same problems. They were fixed the same way; keep them that way.

1. Bump `version` in `package.json` and `package-lock.json` (`npm version X.Y.Z --no-git-tag-version`). Minor versions for features, patch for fixes.
   Also add the in-app «Что нового» article for this version: `src/renderer/services/changelog.ts` (`CHANGELOG_ENTRIES`, top of the list). Without it the update window shows a generic fallback instead of the patch article.
2. Push to the release branch. CI runs typecheck+tests and the Windows build (NSIS installer + `latest.yml`/`.blockmap` + `SHA256SUMS.txt`).
3. Download the `Driftune-Setup-<ver>-x64` artifact from the workflow run, verify every hash against the attached `SHA256SUMS.txt` **before** publishing.
4. Create the GitHub Release from `.github/RELEASE_TEMPLATE.md`, attach **all** of:
   - `Driftune-Setup-<ver>-x64.exe` (the only Windows build; required by electron-updater)
   - `Driftune-Setup-<ver>-x64.exe.blockmap` (delta updates)
   - `latest.yml` (update feed metadata; **required** for auto-update)
   - `SHA256SUMS.txt`
   Drafts are invisible to electron-updater and to `/releases/latest`; publish them.
5. Windows smoke test (clean machine/VM): run the NSIS installer as a limited user → sign in → wave → toggle theme → **check for updates from vN → test the update prompt flow with the next release**.
6. Update the winget manifest in `winget-pkgs` (`installerType: nsis`, silent `/S`) pointing at the new Release asset URL with new SHA-256.
7. Announce (DonationAlerts/Boosty, community channels) with the download link and the SmartScreen FAQ.
8. SignPath Foundation: once approved, submit the Windows build for Authenticode signing; then the installer stops triggering unsigned warnings.

Notes:
- The sing-box proxy binary is downloaded pinned (`scripts/download-sing-box.ps1`) and verified against its SHA-256; bump it deliberately.
- `%APPDATA%/Driftune` holds all user state; first launch after the rename migrates `%APPDATA%/WaveCloud` automatically. Uninstalling the NSIS package keeps this folder (`deleteAppDataOnUninstall: false`).
- The Chrome companion extension was removed from the app. Upgraders who installed it earlier must uninstall it manually in `chrome://extensions`; the app itself deletes the Native Messaging registry key and its `ChromeBridge` data folder on first launch of the new version.
- Portable builds were dropped in 0.12.0; a single NSIS installer is the distribution.
- Do not commit `design/` or `screenshots/` unless reviewed for secrets.
