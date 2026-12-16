# Release process

Releases are produced by CI; manual steps are only packaging and publishing notes.

1. Bump `version` in `package.json`, `package-lock.json` (npm version X.Y.Z --no-git-tag-version) and update release notes from `.github/RELEASE_TEMPLATE.md`.
2. Push to the release branch. CI runs the Windows portable build and, for iOS, the unsigned `.ipa` build; both now attach `SHA256SUMS.txt` to their artifacts.
3. Download artifacts, verify the hashes against `SHA256SUMS.txt`.
4. Create a GitHub Release from the template, attach the portable `.exe` (+ `SHA256SUMS.txt`) and paste checks/links.
5. Update the winget manifest (`winget-pkgs`) pointing at the new Release URL and new SHA-256; see winget docs for the portable/installer schema.
6. Announce (Boosty, community channels) with the download link and SmartScreen FAQ.
7. SignPath Foundation: once approved, switch the Windows job to submit the build to SignPath for Authenticode signing instead of shipping unsigned artifacts.

Notes:
- The sing-box proxy binary is downloaded pinned (`scripts/download-sing-box.ps1`) and verified against its SHA-256; bump it deliberately.
- The iOS `.ipa` is unsigned and for personal sideloading only; do not publish it without satisfying GPL-3.0 for Libbox.
- Do not commit `design/` or `screenshots/` unless reviewed for secrets.
