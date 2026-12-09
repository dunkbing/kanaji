# Kanaji store assets (ASO)

Everything for the App Store and Google Play listings: research, copy,
screenshots, feature graphic and preview videos. The plan is `../ASO_PLAN.md`.

> This folder is `aso/`, not `store/`: `store/` is the app's Zustand state.

| File                                                                                         | What                                                                                                                                                    |
| -------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `audit.md`                                                                                   | Phase 0: current listings, media, reviews, gaps (read-only audit)                                                                                       |
| `keywords.md`                                                                                | Phase 1: keyword research, competitor patterns, locale choice                                                                                           |
| `app-facts.md`                                                                               | The only facts/numbers copy may claim (verified from the DB)                                                                                            |
| `metadata.json`                                                                              | Source of truth for store text (iOS + Play, per locale)                                                                                                 |
| `validate-metadata.ts`                                                                       | Limits, keyword-field rules, banned competitor names                                                                                                    |
| `capture-ios.sh`, `capture-android.sh`                                                       | Raw screenshots from the app's demo mode                                                                                                                |
| `compose-pro.ts`                                                                             | iPhone + Google Play phone screenshots as one connected strip: phones cross shots, enlarged UI cards (headlines from `compose.ts`)                      |
| `compose-tablet.ts`                                                                          | iPad + Google Play tablet: brand shot, keyword pills, frameless screens with pop-out cards                                                              |
| `compose.ts`                                                                                 | Headlines (COPY), fonts + Play feature graphic (Playwright)                                                                                             |
| `creative-assets.ts`                                                                         | App Store product page header (3840x1646) + search results image (3840x2560) per language, key art inside Apple's centre safe area → `creative-assets/` |
| `video/export-strokes.ts`, `video/record-ios.sh` → `video/prep-clips.sh` → `video/render.sh` | Preview videos (fframes)                                                                                                                                |

Generated, gitignored: `screenshots/raw/`, `video/rec*/`, `video/out/`,
`video/app-preview/target/`. Committed finals: `screenshots/final/`,
`feature-graphic/`.

## Demo mode (dev builds only)

`EXPO_PUBLIC_DEMO=1` + `__DEV__` (see `lib/demo.ts`). The app then uses a
separate `kanaji_demo.db` seeded with a 3-week learner (`lib/demo-seed.ts`),
is premium (no ads or paywall), skips RevenueCat/iCloud/ads, and silences LogBox.
Screens open from a link: `kanaji://demo?shot=<shot>&lang=<en|vi|ja>&theme=light`

| shot                                                     | screen                                                                         |
| -------------------------------------------------------- | ------------------------------------------------------------------------------ |
| `home`, `practice`, `deck`, `search`, `radical`, `vocab` | as named                                                                       |
| `writing` (`&char=書`)                                   | writing practice; the canvas auto-draws every stroke with real evaluation      |
| `writing-hint` (`&strokes=7`)                            | auto-draw stops after N strokes, next-stroke guide visible                     |
| `kanji`, `kanji-anim`                                    | kanji detail; `-anim` opens the stroke-order animation                         |
| `search-draw` (`&char=学`)                               | search draw pad: draws the character, taps it, its page plays the stroke order |
| `jlpt`                                                   | JLPT drill, one N5 漢字読み question (勉強), answered after ~1.5 s             |

- iOS: pass it as a launch argument, `simctl launch <udid> <bundle> -demoURL "kanaji://demo?…"`
  (`simctl openurl` shows an "Open in Kanaji?" prompt).
- Android: `adb shell am start -a android.intent.action.VIEW -d "kanaji:///demo?…"`
  (note the empty host; `kanaji://demo` is an Unmatched Route).
- The param is `shot`, not `screen` (React Navigation reserves `screen`).

## Regenerate everything

```bash
# 0. Demo Metro on its own port (your normal Metro can keep running on 8081)
EXPO_PUBLIC_DEMO=1 bunx expo start --port 8082

# 1. Screenshots (6 shots x en/vi/ja per device)
aso/capture-ios.sh all                     # "Kanaji Capture iPhone" (17 Pro Max) + "Kanaji Capture iPad" (13")
aso/capture-android.sh phone emulator-5558
aso/capture-android.sh tablet emulator-5556
cd aso && bun install && bun compose.ts && bun compose-pro.ts && bun compose-tablet.ts   # -> screenshots/final/*, feature-graphic/*

# 2. Videos
bun aso/video/export-strokes.ts            # stroke data -> app-preview/src/strokes.rs
aso/video/record-ios.sh                    # simctl recordings (stroke-order + home clips)
aso/video/prep-clips.sh                    # trim splash/loading, 30 fps, speed-ups
aso/video/render.sh                        # -> video/out/app-preview-<lang>.mp4, play-<lang>.mp4

# 3. Copy
bun aso/validate-metadata.ts
```

Review loop for the video: `cd aso/video/app-preview && ./target/release/app-preview --lang en strip all -n 16`
(random-access frames in `strip` can show a blank phone screen; the sequential
`render` is correct), `… inspect`, `… preview` (real-time window).

## Gotchas found the hard way

- **Metro must not watch `aso/`** (`metro.config.js` blockList). Rust builds and
  recordings written there make Metro reload the app mid-capture, and the RN
  "Refreshing…" banner lands in the shot. Both capture scripts detect that banner
  and retake the shot. Don't edit app files while a capture runs.
- **Don't edit a capture script while it runs**: bash reads the file as it goes.
- **Simulators**: dedicated capture sims keep your own sims and data untouched.
  The debug build finds the demo Metro via `defaults write <bundle> RCT_jsLocation localhost:8082`.
- **`simctl recordVideo` writes frames only when the screen changes**, so clips
  end at the last change; `prep-clips.sh` holds the last frame. A killed recorder
  can leave "Host recording is already in progress": reboot that simulator.
- **Android emulators reach Metro at 10.0.2.2:8081** (your normal Metro).
  `capture-android.sh` sets RN's `debug_http_host` to `localhost:8082` via `run-as`
  plus `adb reverse`. An emulator with the Play Store build installed can't take
  the debug APK (different signature), so the capture AVDs are separate
  (`Kanaji_Phone`, `Kanaji_Tablet`). `hide_error_dialogs` keeps "System UI isn't
  responding" out of shots on slow emulators.
- **Android debug build**: play-services-ads 25.4 ships Kotlin 2.3 metadata but
  RN 0.86 builds with Kotlin 2.1, so `:react-native-google-mobile-ads` fails to
  compile. Local workaround (not a fix for release builds):
  `./gradlew assembleDebug --init-script skip-kotlin-meta.gradle` with
  `tasks.matching { it.name.startsWith("compile") && it.name.endsWith("Kotlin") }.configureEach { t -> t.compilerOptions.freeCompilerArgs.add("-Xskip-metadata-version-check") }`.
- **fframes on Xcode 27**: Skia's bindgen fails on the new libc++ headers
  (`_Traits`). Build with the Command Line Tools' 26.5 SDK:
  `SDKROOT=/Library/Developer/CommandLineTools/SDKs/MacOSX26.5.sdk BINDGEN_EXTRA_CLANG_ARGS="-isysroot $SDKROOT" cargo build --release`
  (`render.sh` does this).
- Video fonts are Noto Sans / Noto Sans JP (OFL) in `video/app-preview/media/`.
- **Writing scenes are drawn from stroke data, not recorded**: screen
  recordings of the live canvas flickered (animation frames vs 30 fps capture).
  `export-strokes.ts` samples the DB's SVG paths with `lib/svgPath.ts` and the
  video draws them in the app's style (ink, then green; progress dots; badge).
  The stroke-order and home scenes are still real app recordings.
