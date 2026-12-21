# VLC Fallback Player Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add `rn-vlc-plyr` as a second native playback engine, selectable in Settings and used as automatic fallback from ExoPlayer for live, catch-up, VOD and addon playback.

**Architecture:** A server-persisted `playerEngine` setting (`auto | native | vlc`) drives native dispatcher components. `LivePlayer.tsx` and `PlayerVod.tsx` keep the existing Expo/ExoPlayer implementation in `ExpoLivePlayer.tsx` / `ExpoVodPlayer.tsx`, add VLC implementations with custom accessible controls, and switch engines internally according to the setting and error/watchdog events. Web continues using `LivePlayer.web.tsx` and `PlayerVod.web.tsx` unchanged.

**Tech Stack:** Expo SDK 58 / React Native 0.88 (`react-native-tvos`), `rn-vlc-plyr@1.5.0`, `react-native-nitro-modules@^0.37.2`, libvlc-all 3.7.7, NestJS + Mongoose + OpenAPI contracts, Node test runner (`tsx`) + Vitest.

**Spec:** `docs/superpowers/specs/2026-12-21-vlc-player-fallback-design.md`

## Global Constraints

- The repository has pre-existing uncommitted user changes; stage and commit **only** files touched by the current task.
- Do not run destructive `expo prebuild --clean`; `apps/mobile/android` is already generated.
- Web (`Platform.OS === 'web'`) never uses VLC and must keep compiling via `LivePlayer.web.tsx` / `PlayerVod.web.tsx`.
- `PlayerEngine = 'auto' | 'native' | 'vlc'`, default `'auto'`.
- Watchdog threshold: **10 s without real playback progress**, never while explicitly user-paused or after end.
- D-pad seek step: **±10 s**, or **±5 s** when duration `< 120 s`; clamp to `[0, duration]`.
- VLC has no PiP/casting/background support in this scope; omit these controls when VLC is active.
- If Nitro fails to build with RN 0.88 / `react-native-tvos`, stop and report; do not switch library without approval.

## Review Focus

- Changing `playerEngine` in Settings must persist on the server across reload/login and must not overwrite `liveBufferSeconds` (or vice versa).
- Mid-playback VOD failure in `auto`: HLS/file resumes VLC at the last reported position; `transcode` does not attempt mid-playback fallback.
- Watchdog must not fire while user-paused, and must fire after 10 s of no progress in `native`, `auto`, and `vlc` modes.
- Android TV D-pad: focusable VLC controls, seek via left/right, fullscreen enter/exit with Back. Validate on `Television_720p` if it boots.
- Web must not expose the VLC settings section or import native VLC modules.

---

### Task 1: Persisted `playerEngine` setting and API contract

**Files:**
- Modify: `apps/api/src/auth/schemas/user.schema.ts`
- Modify: `apps/api/src/auth/dto/auth.dto.ts`
- Modify: `apps/api/src/auth/auth.mapper.ts`
- Modify: `apps/api/src/auth/auth.service.ts`
- Modify: `apps/api/test/auth.e2e-spec.ts`
- Regenerate: `docs/openapi.json`, `packages/contracts/src/generated.ts`

**Interfaces:**
- Produces:
  - `type PlayerEngine = 'auto' | 'native' | 'vlc'`
  - `const PLAYER_ENGINE_VALUES = ['auto', 'native', 'vlc'] as const`
  - `const DEFAULT_PLAYER_ENGINE: PlayerEngine = 'auto'`
  - `PlayerSettings { liveBufferSeconds: number; playerEngine: PlayerEngine }`
  - `PlayerSettingsDto` (response, required fields) and `UpdatePlayerSettingsDto` (request, optional `liveBufferSeconds` 5..120 and optional `playerEngine` enum).
  - `normalizePlayerEngine(value: unknown): PlayerEngine`

- [ ] **Step 1: Write failing API tests** in `apps/api/test/auth.e2e-spec.ts`:
  - `GET /auth/me` returns `playerSettings.playerEngine === 'auto'` by default.
  - `PATCH /auth/me` with `{ playerSettings: { playerEngine: 'vlc' } }` updates only `playerEngine` and preserves `liveBufferSeconds`.
  - `PATCH /auth/me` with `{ playerSettings: { liveBufferSeconds: 45 } }` preserves `playerEngine`.
  - `PATCH /auth/me` with `{ playerSettings: { playerEngine: 'invalid' } }` returns 400.
- [ ] **Step 2: Run failing tests**
  - Run: `npm run test:e2e -w @josetev/api -- test/auth.e2e-spec.ts`
  - Expected: FAIL because `playerEngine` is absent.
- [ ] **Step 3: Implement schema/DTO/mapper/service**
  - Schema default: `{ liveBufferSeconds: DEFAULT_LIVE_BUFFER_SECONDS, playerEngine: DEFAULT_PLAYER_ENGINE }`.
  - Mapper normalizes missing/invalid to `'auto'`.
  - `updateMe` merges request fields with normalized current `playerSettings` so partial patches work.
- [ ] **Step 4: Run API tests + regenerate contracts**
  - Run: `npm run test:e2e -w @josetev/api -- test/auth.e2e-spec.ts && npm run openapi`
  - Expected: PASS; generated contracts include `playerEngine`, and `UpdateMeDto.playerSettings` accepts partial fields.
- [ ] **Step 5: Commit only task files**

### Task 2: Mobile engine helpers and Settings UI

**Files:**
- Create: `apps/mobile/src/features/player/playerEngine.ts`
- Create: `apps/mobile/src/features/player/playerEngine.test.ts`
- Create: `apps/mobile/src/features/player/usePlayerEngine.ts`
- Create: `apps/mobile/src/features/settings/PlayerSection.tsx`
- Modify: `apps/mobile/src/features/settings/SettingsScreen.tsx`
- Modify: `apps/mobile/src/i18n/es.ts`, `apps/mobile/src/i18n/en.ts`
- Modify: `apps/mobile/package.json` (add test file to mobile test script)

**Interfaces:**
- Produces:
  - `type PlayerEngineMode = 'auto' | 'native' | 'vlc'`
  - `type ActiveEngine = 'native' | 'vlc'`
  - `normalizePlayerEngine(value: unknown): PlayerEngineMode`
  - `isVlcAvailable(platform?: string): boolean` (true for `android`/`ios`)
  - `initialPlayerEngine(mode: PlayerEngineMode, vlcAvailable: boolean): ActiveEngine`
  - `shouldFallbackToVlc(mode: PlayerEngineMode, current: ActiveEngine, vlcAvailable: boolean): boolean`
  - `usePlayerEngineMode(): PlayerEngineMode`

- [ ] **Step 1: Write failing unit tests** in `playerEngine.test.ts` covering invalid→`auto`, initial engine for all modes, unavailable VLC→`native`, and `auto` fallback only from `native` to `vlc`.
- [ ] **Step 2: Run failing test**
  - Run: `node --import tsx --test apps/mobile/src/features/player/playerEngine.test.ts`
  - Expected: FAIL module/functions missing.
- [ ] **Step 3: Implement `playerEngine.ts` and `usePlayerEngine.ts`**, add test file to `npm run test -w @josetev/mobile`.
- [ ] **Step 4: Run tests**
  - Run: `npm run test -w @josetev/mobile`
  - Expected: PASS.
- [ ] **Step 5: Build `PlayerSection`**
  - Hidden when `Platform.OS === 'web'`.
  - Radio-style options with `testID`s `settings-player-engine-auto/native/vlc`, saving via `updateProfile({ playerSettings: { playerEngine } })`, busy/error/saved states, LGPL/libVLC attribution line, i18n keys in both languages.
  - Insert after `<AppearanceSection />` in `SettingsScreen.tsx`.
- [ ] **Step 6: Typecheck and commit**
  - Run: `npm run typecheck -w @josetev/mobile && npm run test -w @josetev/mobile`
  - Expected: PASS.

### Task 3: Add VLC native dependencies and verify Android build

**Files:**
- Modify: `apps/mobile/package.json`, `package-lock.json`

**Interfaces:**
- Produces installed `rn-vlc-plyr@1.5.0` and `react-native-nitro-modules@^0.37.2` available to native/JS code.

- [ ] **Step 1: Install dependencies in mobile workspace**
  - Run: `npm install rn-vlc-plyr@1.5.0 react-native-nitro-modules@^0.37.2 -w @josetev/mobile`
- [ ] **Step 2: Build Android debug APK** from `apps/mobile/android` (e.g. `./gradlew :app:assembleDebug -PreactNativeArchitectures=x86_64`).
  - If Nitro/RN 0.88/tvos compilation fails, STOP and report exact error.
- [ ] **Step 3: Install and smoke-launch**
  - Run: `adb install -r apps/mobile/android/app/build/outputs/apk/debug/app-debug.apk`
  - Verify app launches on `emulator-5554` and APK contains `libvlc.so` / `libvlcjni.so`.
- [ ] **Step 4: Commit package files**

### Task 4: Shared VLC controls, seek bar, and playback watchdog helper

**Files:**
- Create: `apps/mobile/src/features/player/playbackWatchdog.ts` (+ `playbackWatchdog.test.ts`)
- Create: `apps/mobile/src/features/player/vlcSeek.ts` (+ `vlcSeek.test.ts`)
- Create: `apps/mobile/src/features/player/VlcSeekBar.tsx`
- Create: `apps/mobile/src/features/player/VlcPlayerControls.tsx`
- Modify: `apps/mobile/package.json` test script

**Interfaces:**
- Produces:
  - `PLAYBACK_STALL_TIMEOUT_MS = 10_000`
  - `hasPlaybackProgress(previousSeconds: number, currentSeconds: number, threshold?: number): boolean`
  - `isPlaybackTimedOut(lastProgressAt: number, now: number, paused: boolean, ended: boolean, timeoutMs?: number): boolean`
  - `seekStepSeconds(durationSeconds: number): number` (±10 or ±5 if duration < 120)
  - `clampSeekSeconds(positionSeconds: number, durationSeconds: number): number`
  - `<VlcSeekBar positionSeconds durationSeconds onSeek testID />` (touch + focusable D-pad ±step + accessibility adjustable actions)
  - `<VlcPlayerControls ... />` overlay with title, VLC badge, loading/buffering spinner, play/pause, mute, optional seek bar/time, audio/subtitle pickers via `TrackPickerModal`, fullscreen button; focus-visible; auto-hide after 3 s while playing.

- [ ] **Step 1: Write failing tests** for watchdog progress/timeout/paused/ended and seek step/clamp.
- [ ] **Step 2: Run failing tests**
  - Run: `node --import tsx --test apps/mobile/src/features/player/playbackWatchdog.test.ts apps/mobile/src/features/player/vlcSeek.test.ts`
  - Expected: FAIL modules missing.
- [ ] **Step 3: Implement helpers and run tests passing.**
- [ ] **Step 4: Implement `VlcSeekBar` and `VlcPlayerControls`**, typecheck.
- [ ] **Step 5: Commit**

### Task 5: Adaptive `LivePlayer` and screen integration

**Files:**
- Create: `apps/mobile/src/features/player/ExpoLivePlayer.tsx` (move current `expo-video` implementation)
- Create: `apps/mobile/src/features/player/VlcLivePlayer.tsx`
- Modify: `apps/mobile/src/features/player/LivePlayer.tsx` (adaptive dispatcher)
- Modify: `apps/mobile/src/features/player/player.types.ts` (`directSrc?: string`)
- Modify: `apps/mobile/src/features/player/nativePlayback.ts` (+ tests)
- Modify: `apps/mobile/src/features/live/LiveScreen.tsx`
- Modify: `apps/mobile/src/features/home/MiniLivePlayer.tsx`

**Interfaces:**
- Consumes Tasks 2, 4, 5 helpers/controls.
- Produces:
  - `LivePlayerProps.directSrc?: string`.
  - `nextVlcLiveSource(current: 'direct' | 'hls', hasHls: boolean): 'hls' | null`.
  - Native `LivePlayer` handles engine selection and fallback internally; parent `onError` fires only after all internal attempts fail.
  - `LiveScreen` and `MiniLivePlayer` pass `src=proxyUrl`, `directSrc=directProxyUrl`, `fallbackSrc=transcodeProxyUrl` and no longer own native/VLC stage state.

- [ ] **Step 1: Write failing tests in `nativePlayback.test.ts`** for VLC source chain (direct→hls, hls→null) and existing native chain unchanged.
- [ ] **Step 2: Implement helpers/tests pass.**
- [ ] **Step 3: Move Expo implementation to `ExpoLivePlayer.tsx`** and make `LivePlayer.tsx` dispatcher:
  - `native` mode: legacy native source chain.
  - `vlc` mode: VLC sources `directSrc` then `src`.
  - `auto`: first native error/timeout → VLC immediately; VLC source chain failure → `onError`.
  - Retry/remount resets to initial engine.
  - Shared 10 s no-progress watchdog applies.
- [ ] **Step 4: Implement `VlcLivePlayer.tsx`** using `useVlcPlayer`/`VlcPlayerView`/`VlcFullscreenModal`, `mediaOptions=[':network-caching=1000']`, tracks selection, controls overlay, muted support, error/timeout callbacks. When `live={false}` (catch-up) and VLC reports seekable, show `VlcSeekBar` and call `seek()` instead of live-only controls.
- [ ] **Step 5: Simplify `LiveScreen`/`MiniLivePlayer`** and verify catch-up `ProgramDetailModal` inherits fallback unchanged.
- [ ] **Step 6: Run mobile tests/typecheck and emulator smoke**
  - Native mode H.264 channel uses ExoPlayer; forced VLC plays 516 and MPEG-2 384/215; auto plays 384/215 after native failure.
- [ ] **Step 7: Commit**

### Task 6: Adaptive `PlayerVod` for VOD and addons

**Files:**
- Create: `apps/mobile/src/features/vod/ExpoVodPlayer.tsx` (move current `expo-video` implementation; update watchdog)
- Create: `apps/mobile/src/features/vod/VlcVodPlayer.tsx`
- Create: `apps/mobile/src/features/vod/vodFallback.ts` (+ `vodFallback.test.ts`)
- Modify: `apps/mobile/src/features/vod/PlayerVod.tsx` (adaptive dispatcher)
- Modify: `apps/mobile/package.json` test script

**Interfaces:**
- Consumes Tasks 2, 4.
- Produces:
  - `resolveVodFallbackStart(input: { format: 'hls'|'file'|'transcode'; hasStarted: boolean; startPosition: number; lastPosition: number }): { allowVlc: boolean; startPosition: number }`
  - Native `PlayerVod` dispatcher tracks `hasStartedRef` and `lastPositionRef`; `auto` fallback rules from spec; `VlcVodPlayer` parity controls/events.

- [ ] **Step 1: Write failing tests for `resolveVodFallbackStart`**:
  - before start → allow VLC at original startPosition for all formats;
  - after start hls/file → allow VLC at lastPosition;
  - after start transcode → disallow fallback.
- [ ] **Step 2: Implement `vodFallback.ts`; tests pass.**
- [ ] **Step 3: Extract `ExpoVodPlayer.tsx`** with 10 s no-progress watchdog (not while paused/ended); error/timeout calls `onError('playback-timeout'|'playback-error')`.
- [ ] **Step 4: Implement `VlcVodPlayer.tsx`**:
  - startPosition seek on `loaded` for seekable non-transcode; progress forwarded ~1s; ended; audio/subtitle pickers; play/pause, mute, seek bar, fullscreen modal; watchdog; no PiP.
- [ ] **Step 5: Implement `PlayerVod.tsx` dispatcher** with `auto/native/vlc` and mid-playback resume rules; VLC errors call `onError` once.
- [ ] **Step 6: Run tests/typecheck + emulator smoke** for forced VLC on VOD and addon playback (seek, progress, tracks, fullscreen) and auto fallback.
- [ ] **Step 7: Commit**

### Task 7: Final validation, TV check, web export and docs

**Files:**
- Modify as needed: `README.md` (VLC/libVLC LGPL attribution, setting docs)
- Modify: `docs/superpowers/specs/2026-12-21-vlc-player-fallback-design.md` only if implementation notes require final sync.

- [ ] **Step 1: Run full checks**
  - `npm run typecheck -w @josetev/api && npm run typecheck -w @josetev/mobile`
  - `npm run test -w @josetev/mobile`
  - `npm run test -w @josetev/api`
  - `npm run test:e2e -w @josetev/api -- test/auth.e2e-spec.ts test/proxy-playback.e2e-spec.ts test/xtream-sources.e2e-spec.ts`
  - `npm run export:web`
- [ ] **Step 2: Android manual smoke on Pixel emulator**
  - Settings: select each mode, verify persistence after reload/restart.
  - Native: H.264 plays; MPEG-2 does not fallback.
  - Auto: H.264 native; MPEG-2 auto-switches to VLC; controls work.
  - VLC forced: 516/517, MPEG-2 384/215, catch-up, VOD, addon; seek/track pickers/fullscreen/error handling.
  - Watchdog: pause does not trigger; stall if reproducible does trigger.
- [ ] **Step 3: TV validation**
  - Try booting `Television_720p`; verify VLC D-pad focus, seek ±10s (or ±5s <120s), track pickers, fullscreen enter/Back exit. If AVD cannot boot, validate via ADB key events on Pixel and report limitation explicitly.
- [ ] **Step 4: Final commit** of only touched files and report evidence vs limitations.
