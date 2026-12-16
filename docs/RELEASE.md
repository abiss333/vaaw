# Release process

Releases are produced by CI; manual steps are only packaging and publishing.

1. Bump `version` in `package.json` and `package-lock.json` (`npm version X.Y.Z --no-git-tag-version`). Minor versions for features, patch for fixes.
2. Push to the release branch. CI runs typecheck+tests, the Windows build (portable **and** NSIS installer + `latest.yml`/`.blockmap`) and, for iOS, the unsigned `.ipa`; both attach `SHA256SUMS.txt`.
3. Download artifacts from the workflow run (`Driftune-Portable-<ver>-x64`, `Driftune-Setup-<ver>-x64`, `Driftune-iOS-unsigned`), verify every hash against the attached `SHA256SUMS.txt` **before** publishing.
4. Create the GitHub Release from `.github/RELEASE_TEMPLATE.md`, attach **all** of:
   - `Driftune-Portable-<ver>-x64.exe` (no-install users; no self-update)
   - `Driftune-Setup-<ver>-x64.exe` (NSIS, recommended; required by electron-updater)
   - `Driftune-Setup-<ver>-x64.exe.blockmap` (delta updates)
   - `latest.yml` (update feed metadata; **required** for auto-update)
   - `SHA256SUMS.txt`
   Drafts are invisible to electron-updater and to `/releases/latest`; publish them.
5. Windows smoke test (clean machine/VM): run the NSIS installer as a limited user → sign in → wave → toggle theme → **check for updates from vN → test the update prompt flow with the next release**. Also verify the portable exe starts and the SmartScreen text matches the notes.
6. Update the winget manifest in `winget-pkgs` (two packages or two installers): portable (`installerType: portable`) for no-install users, NSIS (`installerType: nsis`, silent `/S`) for managed installs; point both at the new Release asset URLs with new SHA-256.
7. Announce (DonationAlerts/Boosty, community channels) with the download link and the SmartScreen FAQ.
8. SignPath Foundation: once approved, submit the Windows build for Authenticode signing; then portable and installer can drop the unsigned warnings.

Notes:
- The sing-box proxy binary is downloaded pinned (`scripts/download-sing-box.ps1`) and verified against its SHA-256; bump it deliberately.
- `%APPDATA%/Driftune` holds all user state; first launch after the rename migrates `%APPDATA%/WaveCloud` automatically. Uninstalling the NSIS package keeps this folder (`deleteAppDataOnUninstall: false`).
- Chrome companion (unpacked extension) is not auto-updated: after an app update that renames the host, users must re-load the extension folder and re-run `resources/chrome-bridge/Install.ps1`.
- The iOS `.ipa` is unsigned and for personal sideloading only; do not publish it without satisfying GPL-3.0 for Libbox.
- Do not commit `design/` or `screenshots/` unless reviewed for secrets.
