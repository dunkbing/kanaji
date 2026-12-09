# Preview video 1.3.x: script

Replaces the Sept 2026 cut (intro → 書 → あ → 学 animation → home → outro), which
only showed writing and review. This cut keeps writing as the hook and adds the
1.3.x features. Built in `app-preview/src/lib.rs`, timeline in MARKETING.md §7.

- **Format:** 886x1920 App Store preview and 1920x1080 Play promo, 29.6 s, en/vi/ja.
- **Captions:** on, since most viewers watch muted.
- **Footage:** real app footage from demo mode (`search-draw`, `jlpt`, `home`).
  The 書 scene is drawn by the editor from stroke data, like before.
- **Claims:** only what `aso/app-facts.md` and MARKETING.md "Don't claim" allow.
  Never say "offline", "AI" or "no subscription".

## Scenes

| #   | Shot                                                                                                                                                   | Caption (en)                                                                         |
| --- | ------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------ |
| 1   | 書: first stroke drawn backwards, rejected as in the app (canvas dims, "Wrong direction!", orange guide), then 書 written in full, green, "✓ Perfect!" | **Wrong stroke? You'll know.** / Every stroke checked for order, direction and shape |
| 2   | Search: 学 handwritten on the draw pad, candidates appear, 学 tapped                                                                                   | **Don't know a kanji? Draw it.** / Handwriting search, recognized on your phone      |
| 3   | The 学 page plays its stroke order (same recording as 2)                                                                                               | **See how it's written** / Stroke-order animation for 6,000+ characters              |
| 4   | JLPT drill, N5 漢字読み: 勉強 in a sentence, right reading picked                                                                                      | **JLPT drills, N5 to N1** / Kanji reading and spelling in example sentences          |
| 5   | Home: today's progress, streak, plan                                                                                                                   | **Review right before you forget** / FSRS spaced repetition and daily streaks        |
| 6   | Logo                                                                                                                                                   | **Kanaji** / Kanji & Kana Writing · JLPT N5–N1 · FSRS                                |

## Choices

- **Opening:** the rejected wrong stroke. It's the app's core idea and reads with no sound.
- **The app doesn't turn wrong strokes red.** It clears them and dims the canvas
  with a message, so the video shows exactly that. "↻" is left out of the message
  because the video fonts lack the glyph.
- **JLPT drill over trace → recall:** JLPT candidates are the main audience, and
  trace looks too much like scene 1.
- **The あ kana scene is gone.** Kana are still named in the description.
- **Look-alikes are skipped.** Draw-to-search lands on 学, so the stroke-order
  scene continues the same recording.

## Left out, and why

- **Memory story and "Why?":** Apple Intelligence doesn't run on the simulator.
- **Widget:** not in-app footage.
- **Audio:** most viewers watch muted.
- **Landscape:** doesn't fit a portrait video.
- **WaniKani import:** store text can't name competitors.

## Not built yet

- 15 s cut
- 6 s bumper
