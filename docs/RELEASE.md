# Release process

Releases are produced by CI; manual steps are only packaging and publishing.

1. Bump `version` in `package.json` and `package-lock.json` (`npm version X.Y.Z --no-git-tag-version`). Minor versions for features, patch for fixes.
   Also add the in-app «Что нового» article for this version: `src/renderer/services/changelog.ts` (`CHANGELOG_ENTRIES`, top of the list) — without it the update window shows a generic fallback instead of the patch article.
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

Public release notes (`.github/release-notes/`, the GitHub Release body and the in-app «Что нового» article) are written for users, not for developers:
- Describe what the user sees or gets. Do not list file names, test files or counts, CI details, internal module names or checklists; keep those in the pull request.
- For security fixes use one neutral line (for example «Усилена защита данных входа»). Never describe the mechanism, the checks that were added, or what was previously exposed.
- No `## Проверки` / `Checks performed` section in public notes.

Notes:
- The sing-box proxy binary is downloaded pinned (`scripts/download-sing-box.ps1`) and verified against its SHA-256; bump it deliberately.
- `%APPDATA%/Driftune` holds all user state; first launch after the rename migrates `%APPDATA%/WaveCloud` automatically. Uninstalling the NSIS package keeps this folder (`deleteAppDataOnUninstall: false`).
- Chrome companion (unpacked extension) is not auto-updated: after an app update that renames the host, users must re-load the extension folder and re-run `resources/chrome-bridge/Install.ps1`.
- Portable builds were dropped in 0.12.0; a single NSIS installer is the distribution.
- Do not commit `design/` or `screenshots/` unless reviewed for secrets.
