# Driftune: instructions for coding agents

## Baseline

Windows x64 SoundCloud client (NSIS installer), currently 0.29.0. Electron 45 + React 18 + TypeScript + Vite 6. The repository and GitHub Releases are public. There is no iOS app (removed in 0.17.0) and no portable build. Communicate with the owner in Russian. Make focused changes, inspect existing code before editing, and do not claim real Windows/SoundCloud testing when only mocks or browser fixtures were used.

## Writing style

User-facing copy (UI strings, release notes, docs) follows `.claude/skills/unslop/SKILL.md`: short, concrete, active voice, no filler, no assistant-meta references. Russian copy keeps normal Russian punctuation.

## Layout

- `src/main/index.ts`: lifecycle, network initialization, IPC.
- `src/main/soundcloud/`: API, auth, login windows, session maintenance.
- `src/main/network/`: selected proxy, local relay, sing-box integration.
- `src/main/store.ts`: persisted settings and encrypted credentials.
- `src/main/chromeCleanup.ts`: one-time removal of leftovers from the deleted Chrome companion (registry key + `ChromeBridge` folder in user data). The Chrome extension and bridge were removed entirely; do not reintroduce them.
- `src/main/preload.ts`, `src/shared/types.ts`: renderer bridge contract.
- `src/renderer/App.tsx`: navigation, queues, playback, wave orchestration.
- `src/renderer/services/audioEngine.ts`: HTML audio, HLS and demo synthesis.
- `src/renderer/components/`: UI. There is one design (the former "immersive" one); the old minimal/studio/classic designs are gone. `UiGallery.tsx` renders the `/#/ui-gallery` demo screens that the visual tests compare.
- `src/renderer/services/changelog.ts`: in-app «Что нового» articles, one per version.
- `src/shared/customization.ts`, `AppearanceSection.tsx` (settings → appearance): appearance settings (accent, surface theme, font scale, density, waveform style, glass blur, row borders).
- `src/i18n/`: 7 locales: `ru` (source), `en` (fallback), `de`, `uk`, `pl`, `fr`, `es`, plus the dev-only pseudo-locale `xx` for layout tests. `node scripts/check-i18n.mjs` checks key and plural parity, `node scripts/scan-cyrillic.mjs` catches hardcoded Cyrillic in `src/`.
- `scripts/generate-lastfm-config.mjs`: generates the Last.fm config during `build:main`. Credentials are not committed.
- `tests/*.test.ts`: Vitest regressions. `tests/ui/`: Playwright visual and interaction specs, baselines in `tests/ui/__snapshots__/<project>/`, runner `scripts/ui-shots.mjs`.
- `legal/`, `LICENSE`, `SECURITY.md`: privacy policy, terms, third-party notices (sing-box is GPL-3.0, shipped as a separate process).
- `docs/RELEASE.md`: release process. `.github/workflows/`: `checks.yml` (typecheck, tests, visual), `windows-build.yml` (NSIS build, GitHub Release on `v*` tags).

## Validation

```sh
npm ci
npm run typecheck
npm test
npm run ui:shots
```

Use `npm run dev` for the browser preview; `npm run dev:electron` for Electron development. Production builds need the downloaded Windows proxy binary (`scripts/download-sing-box.ps1`); `npm run build` deliberately refuses an incomplete release. CI (`checks.yml`) runs typecheck, tests and the blocking `visual` job on every push. The Windows installer is built by `windows-build.yml` on `v*` tags and on the working branch. `npm run ui:shots` rebuilds the renderer with `VITE_UI_GALLERY=1` and compares Playwright snapshots; failures publish the `ui-visual-diffs` artifact. Baselines live in `tests/ui/__snapshots__/<project>/` and are generated only by the `visual-update` job on the ubuntu-latest runner (`gh workflow run checks.yml --ref <branch>`, the job commits them itself); do not regenerate them locally, local Chromium raster differs. That dispatch also runs the blocking `visual` job, so it is a deliberate, separate action.

After any visual change, run a visual check before reporting done: `npm run ui:shots` where a browser is available, otherwise screenshots of the affected screens and gallery sections from any working Chromium (in sandboxes without browser-CDN access, a locally downloaded Chromium plus `LD_LIBRARY_PATH` pointing at its bundled libraries works), and attach the screenshots for the user. Local screenshots never replace the CI baselines.

Baseline: 1188 tests in 120 files, `npm run typecheck` and `npm test` green on 0.28.19 (Linux, mocked fixtures; the run prints React `act` warnings from `UiGallery.test.tsx`, they are not failures). Mocked auth tests do not prove live session rotation or login. Dependency audit findings existed at handoff; do not run a broad `npm audit fix --force` as part of unrelated work.

## Non-negotiable boundaries

- No real tokens, cookies, Authorization headers, passwords, proxy subscription URLs or startup logs in commits, issues or CI artifacts. Never log token values. Auth diagnostics allow only metadata, token length and a four-character hash suffix.
- No official SoundCloud app credentials or server have been supplied. Do not invent credentials or promise perpetual authorization.
- `keepSessionAlive` defaults to false. Never silently enable it, open renewal tabs or schedule new recovery traffic without the owner's approval.
- Explicit logout clears cookies and localStorage only in Electron's `persist:soundcloud` partition. Background maintenance must never clear SSO/refresh cookies or call site logout. Ordinary Chrome is separate.
- Preserve generation/account checks: late recovery must not undo logout or switch account.- Preserve selected network routing and `startupNetworkReady` barriers for network IPC. Do not silently bypass the selected proxy or weaken TLS.
- Preserve `playRequestRef` guards, the separation of manual Next from repeat-one onEnded, fallback-track checks and normal AbortError handling.
- Do not reintroduce the deleted Chrome integration. Do not decrypt Chrome's cookie database.
- The repository is public. Tests, fixtures and docs use only invented values (`example.com`, `11111111-2222-…`); never a real provider hostname, node, account name or proxy link. Screenshots and `design/` folders are not committed unless reviewed for secrets.
- `legal/PRIVACY.md` must list every outbound host and everything stored locally. Any new network call, stored field or telemetry changes that file in the same commit.
- Profile avatar/banner edits must synchronize to SoundCloud, not remain local or use an external/embedded browser editor.

## UI constraints / recent regressions

- Exactly one collapse button in the large player header. No top mini-player button; keep the bottom one.
- No artwork box-shadow inside the large player's scroll container: it produced a clipped rectangular glow. Use the full-surface background instead.
- Palette values can be `rgb(...)`; do not append HEX alpha suffixes to them.
- Current layer order: large player 70, app header/search 100, dialogs 200+, context menus 300, toast 350. A child's z-index cannot escape its ancestor stacking context. Check real hit targets as well as screenshots.
- Use container queries where requested, not window-width breakpoints that ignore the queue/sidebar.
- Removed controls: global corner rounding and glow intensity. The equalizer returned in 0.28.19 (10 bands, presets, settings → playback, off by default); keep it working and tested. Do not reintroduce nonfunctional controls. Every appearance setting must visibly change the real interface (player bar, large player, track rows, sidebar, settings), not only its preview; add a test when you add one.
- No stub elements in the interface: no settings or controls that are unavailable, permanently disabled, labelled «Скоро» or carry a static value without an action. If a feature is not ready or does not work, it is not shown in the interface. An element may only be added together with its real working function and a test that checks the effect. Informational "About" rows and the account status row are the only exceptions (explicit allowlist in `tests/ui/settings-stubs.spec.ts`).
- Prefer theme tokens and `rem` over hardcoded colors and `px` font sizes, otherwise surface theme and font scale stop applying to that component.
- Hover and focus glows and rings must not be clipped by `overflow` or covered by a neighbor. Check the ancestor chain (`overflow`, `z-index`, `transform`, `filter`, `backdrop-filter`) and the real hit target.
- Keep hover-only cover action icons, no pulsing covers, no track numbering or queue/wave counts. Credits must remain exactly `Leather Robot` and nonclickable.
- Discord application ID is fixed: 1578140399854297218. Activity itself may be toggled.
- Wave dislikes are local exclusions (ID and recording fingerprint), not a claim of an official SoundCloud dislike API.

## Release discipline

Follow `docs/RELEASE.md`. Public release texts (release notes, in-app «Что нового», release template) are user-facing: no verification checklists, no internal names or channels, security fixes as one neutral line; technical verification goes into the PR description. Bump version for every new EXE compilation (`package.json`, `package-lock.json`, README, filename and Windows file properties) and add the matching `changelog.ts` entry. Patch versions for fixes, minor versions for features. Preserve proxy resources and verify the packaged version. Releases must carry the installer, `.blockmap`, `latest.yml` and `SHA256SUMS.txt`. Never commit generated EXEs, downloaded proxy binaries or dependency/build folders; releases should be separate artifacts.

## Collaboration

Work on a branch and submit a focused pull request with rationale, test results and honest testing limitations. Keep auth/network/UI refactors out of small bug fixes. Do not remove tests just to make a change pass. Ask before introducing services, purchases, telemetry or broader permissions.
