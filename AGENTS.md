# Driftune: instructions for coding agents

## Baseline

Windows x64 SoundCloud client (NSIS installer), currently 0.15.0. Electron + React + TypeScript + Vite. Communicate with the owner in Russian. Make focused changes, inspect existing code before editing, and do not claim real Windows/SoundCloud testing when only mocks or browser fixtures were used.

## Writing style

User-facing copy (UI strings, release notes, docs) follows `.claude/skills/unslop/SKILL.md`: short, concrete, active voice, no filler, no assistant-meta references. Russian copy keeps normal Russian punctuation.

## Layout

- `src/main/index.ts`: lifecycle, network initialization, IPC.
- `src/main/soundcloud/`: API, auth, login windows, session maintenance.
- `src/main/network/`: selected proxy, local relay, sing-box integration.
- `src/main/store.ts`: persisted settings and encrypted credentials.
- `src/main/chrome/`, `resources/chrome-*`: Chrome companion and Native Messaging helper.
- `src/main/preload.ts`, `src/shared/types.ts`: renderer bridge contract.
- `src/renderer/App.tsx`: navigation, queues, playback, wave orchestration.
- `src/renderer/services/audioEngine.ts`: HTML audio, HLS and demo synthesis.
- `src/renderer/components/`: UI.
- `tests/`: Vitest regressions.

## Validation

```sh
npm ci
npm run typecheck
npm test
```

Use `npm run dev` for the browser preview; `npm run dev:electron` for Electron development. Production builds need the downloaded Windows proxy binary (`scripts/download-sing-box.ps1`); `npm run build` deliberately refuses an incomplete release. CI runs typecheck and tests, not a Windows release.

Baseline: 371 tests in 43 files passed (unreleased main, after PR #26). Mocked auth tests do not prove live session rotation or login. Dependency audit findings existed at handoff; do not run a broad `npm audit fix --force` as part of unrelated work.

## Non-negotiable boundaries

- No real tokens, cookies, Authorization headers, passwords, proxy subscription URLs or startup logs in commits, issues or CI artifacts. Never log token values. Auth diagnostics allow only metadata, token length and a four-character hash suffix.
- No official SoundCloud app credentials or server have been supplied. Do not invent credentials or promise perpetual authorization.
- `keepSessionAlive` defaults to false. The separate Chrome renewal experiment also remains disabled. Never silently enable either, open renewal tabs or schedule new recovery traffic without the owner's approval.
- Explicit logout clears cookies and localStorage only in Electron's `persist:soundcloud` partition. Background maintenance must never clear SSO/refresh cookies or call site logout. Ordinary Chrome is separate.
- Preserve generation/account checks: late recovery must not undo logout or switch account. Chrome account changes require explicit confirmation.
- Preserve selected network routing and `startupNetworkReady` barriers for network IPC. Do not silently bypass the selected proxy or weaken TLS.
- Preserve `playRequestRef` guards, the separation of manual Next from repeat-one onEnded, fallback-track checks and normal AbortError handling.
- Do not change the Chrome integration as part of unrelated fixes. Do not decrypt Chrome's cookie database.
- Profile avatar/banner edits must synchronize to SoundCloud, not remain local or use an external/embedded browser editor.

## UI constraints / recent regressions

- Exactly one collapse button in the large player header. No top mini-player button; keep the bottom one.
- No artwork box-shadow inside the large player's scroll container: it produced a clipped rectangular glow. Use the full-surface background instead.
- Palette values can be `rgb(...)`; do not append HEX alpha suffixes to them.
- Current layer order: large player 70, app header/search 100, dialogs 200+, context menus 300, toast 350. A child's z-index cannot escape its ancestor stacking context. Check real hit targets as well as screenshots.
- Use container queries where requested, not window-width breakpoints that ignore the queue/sidebar.
- Removed controls: global corner rounding and glow intensity. Do not reintroduce nonfunctional controls.
- Keep hover-only cover action icons, no pulsing covers, no track numbering or queue/wave counts. Credits must remain exactly `Leather Robot` and nonclickable.
- Discord application ID is fixed: 1578140399854297218. Activity itself may be toggled.
- Wave dislikes are local exclusions (ID and recording fingerprint), not a claim of an official SoundCloud dislike API.

## Release discipline

Bump version for every new EXE compilation, including filename and Windows file properties. Patch versions for fixes, minor versions for features. Preserve proxy and companion resources and verify the packaged version. Keep only the latest delivered release in the shared workspace. Never commit generated EXEs, downloaded proxy binaries or dependency/build folders; releases should be separate artifacts.

## Collaboration

Work on a branch and submit a focused pull request with rationale, test results and honest testing limitations. Keep auth/network/UI refactors out of small bug fixes. Do not remove tests just to make a change pass. Ask before introducing services, purchases, telemetry or broader permissions.
