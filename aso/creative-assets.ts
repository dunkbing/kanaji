// App Store "creative assets" (iOS 27 product page): the product page header
// (3840x1646, 21:9) and the search results image (3840x2560, 3:2), per language.
//
//   cd aso && bun creative-assets.ts            -> creative-assets/<placement>-<lang>.jpg
//
// Apple crops both to fit each device, so everything that matters stays in the
// centre "art-safe" area from Apple's templates (header 1646x661, search
// 2168x1030, as read by third-party guides; check with Preview in App Store
// Connect). Edges only carry decoration. JPEG because assets can't have alpha.

import { Database } from "bun:sqlite";
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = import.meta.dir;
const OUT = join(ROOT, "creative-assets");

const COPY: Record<string, { header: string; title: string; sub: string; badges: string[] }> = {
  en: {
    header: "Write it.<br>Get it checked.",
    title: "Write kanji the right way",
    sub: "Every stroke checked for order, direction and shape",
    badges: ["Hiragana & katakana", "JLPT N5–N1", "FSRS reviews"],
  },
  vi: {
    header: "Viết và<br>được chấm ngay",
    title: "Luyện viết kanji đúng cách",
    sub: "Chấm thứ tự nét, hướng viết và hình dạng",
    badges: ["Hiragana & katakana", "JLPT N5–N1", "Âm Hán Việt"],
  },
  ja: {
    header: "書いたら、<br>すぐ判定",
    title: "漢字を正しく書いて覚える",
    sub: "向き・位置・形を画ごとにチェック",
    badges: ["ひらがな・カタカナ", "JLPT N5〜N1", "間隔反復FSRS"],
  },
};

const db = new Database(join(ROOT, "../assets/kanaji_data.db"), { readonly: true });
const strokesOf = (ch: string) =>
  db
    .query<{ p: string }, [string]>(
      "SELECT stroke_path p FROM character_stroke WHERE character = ? ORDER BY stroke_number",
    )
    .all(ch)
    .map((r) => r.p);

const GREEN_OK = "#4CAF50"; // the app's correct-stroke green
const INK = "#3D3D3D";

/** A practice-canvas tile: dashed grid, faint guide, `done` strokes in green,
 * the next one half-drawn in ink with the pen tip (omitted when done = all). */
function tile(ch: string, size: number, done: number, opacity = 1): string {
  const paths = strokesOf(ch);
  const sw = 3.4;
  const guide = paths.map((d) => `<path d="${d}" stroke="#E6E0D5" />`).join("");
  const drawn = paths
    .slice(0, done)
    .map((d) => `<path d="${d}" stroke="${GREEN_OK}" />`)
    .join("");
  // Half of the next stroke, via dash offset on a normalized path length.
  const next =
    done < paths.length
      ? `<path d="${paths[done]}" stroke="${INK}" pathLength="100" stroke-dasharray="55 100" />`
      : "";
  return `<svg viewBox="0 0 109 109" width="${size}" height="${size}" style="opacity:${opacity}" class="tile">
    <rect x="0.5" y="0.5" width="108" height="108" rx="4.5" fill="#FBF9F4" stroke="#E8E4DB" stroke-width="0.6"/>
    <g stroke="#E3DDD2" stroke-width="0.5" stroke-dasharray="2.4 2.4">
      <line x1="54.5" y1="0" x2="54.5" y2="109"/><line x1="0" y1="54.5" x2="109" y2="54.5"/>
      <line x1="0" y1="0" x2="109" y2="109"/><line x1="109" y1="0" x2="0" y2="109"/>
    </g>
    <g fill="none" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round">${guide}${drawn}${next}</g>
  </svg>`;
}

const base = (w: number, h: number, lang: string, body: string, extraCss = "") => `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><style>
* { margin: 0; box-sizing: border-box; }
body { width: ${w}px; height: ${h}px; overflow: hidden; position: relative; color: #fff;
  font-family: -apple-system, "SF Pro Display", "Hiragino Sans", system-ui, sans-serif;
  background: linear-gradient(135deg, #5A8F68 0%, #4A7C59 50%, #2E5A3A 100%); }
.wm { position: absolute; color: rgba(255,255,255,.07); font-family: "Hiragino Mincho ProN", serif;
  font-weight: 600; line-height: 1; }
.tile { display: block; border-radius: 4%; box-shadow: 0 40px 90px rgba(10,30,18,.35); }
.safe { position: absolute; display: flex; align-items: center; }
h1 { font-weight: 800; letter-spacing: -0.02em; line-height: 1.05; word-break: auto-phrase; text-wrap: balance; }
p { font-weight: 500; color: #F3EFE7; line-height: 1.3; word-break: auto-phrase; text-wrap: balance; }
${extraCss}
</style></head><body>${body}</body></html>`;

// Header: a row of practice tiles across the full width (decoration, may be
// cropped) and, in the safe area, the hero tile (書 mid-way) with the phrase.
function headerHtml(lang: string): string {
  const W = 3840;
  const H = 1646;
  const safe = { w: 1646, h: 661 };
  const side = ["字", "あ", "漢", "ア", "学", "語", "日", "本"];
  const small = 460;
  const row = (chars: string[], x0: number, dir: 1 | -1) =>
    chars
      .map((ch, i) => {
        const x = x0 + dir * i * (small + 70);
        const o = Math.max(0.12, 0.5 - i * 0.12);
        return `<div style="position:absolute; left:${x}px; top:${(H - small) / 2}px">${tile(ch, small, strokesOf(ch).length, o)}</div>`;
      })
      .join("");
  const heroSize = 600;
  return base(
    W,
    H,
    lang,
    `<div class="wm" style="font-size:1500px; left:-260px; top:-160px">書</div>
     <div class="wm" style="font-size:1300px; right:-200px; top:60px">字</div>
     ${row(side.slice(0, 4), (W - safe.w) / 2 - small - 90, -1)}
     ${row(side.slice(4), (W + safe.w) / 2 + 90, 1)}
     <div class="safe" style="left:${(W - safe.w) / 2}px; top:${(H - safe.h) / 2}px; width:${safe.w}px; height:${safe.h}px; gap:80px; justify-content:center">
       ${tile("書", heroSize, 7)}
       <h1 style="font-size:${lang === "ja" ? 112 : 100}px; white-space:nowrap">${COPY[lang].header}</h1>
     </div>`,
  );
}

// Search results: headline + badges on the left, the real writing screen in a
// phone on the right, all inside the safe band; the phone runs past the band
// (its top and bottom may be cropped, the canvas never is).
function searchHtml(lang: string): string {
  const W = 3840;
  const H = 2560;
  const safe = { w: 2168, h: 1030 };
  const sx = (W - safe.w) / 2;
  const sy = (H - safe.h) / 2;
  const shot = (name: string) =>
    readFileSync(join(ROOT, "screenshots/raw/ios-iphone", lang, `${name}.png`)).toString("base64");
  const phoneW = 900;
  const phone = (name: string, left: number, top: number, extra = "") => `
    <div class="device" style="left:${left}px; top:${top}px; width:${phoneW}px; ${extra}">
      <img src="data:image/png;base64,${shot(name)}"></div>`;
  // The writing screenshot's canvas sits at ~22-55% of the screen height;
  // place the phone so that region lands in the middle of the safe band.
  const phoneH = phoneW * (2868 / 1320);
  const top = sy + safe.h / 2 - phoneH * 0.4;
  const c = COPY[lang];
  return base(
    W,
    H,
    lang,
    `<div class="wm" style="font-size:1700px; left:-300px; top:-200px">書</div>
     <div class="wm" style="font-size:1200px; right:-150px; bottom:-250px">学</div>
     ${phone("kanji", sx + safe.w - phoneW + 640, top + 120, "opacity:.55; transform:rotate(6deg)")}
     ${phone("writing", sx + safe.w - phoneW - 20, top)}
     <div class="safe" style="left:${sx}px; top:${sy}px; width:${safe.w - phoneW - 120}px; height:${safe.h}px; flex-direction:column; align-items:flex-start; justify-content:center; gap:44px; padding-left:60px">
       <h1 style="font-size:${lang === "en" ? 136 : 118}px">${c.title}</h1>
       <p style="font-size:60px">${c.sub}</p>
       <div class="badges">${c.badges.map((b) => `<span>${b}</span>`).join("")}</div>
     </div>`,
    `.device { position: absolute; padding: 26px; border-radius: 140px; background: #141a16;
       box-shadow: 0 80px 160px rgba(10,30,18,.45), inset 0 0 0 4px #2d3a31; }
     .device img { display: block; width: 100%; border-radius: 114px; }
     .badges { display: flex; flex-wrap: wrap; gap: 22px; margin-top: 10px; }
     .badges span { font-size: 46px; font-weight: 600; padding: 18px 34px; border-radius: 999px;
       background: rgba(255,255,255,.14); border: 2px solid rgba(255,255,255,.25); }`,
  );
}

mkdirSync(OUT, { recursive: true });
// Installed Google Chrome: no Playwright browser download needed.
const browser = await chromium.launch({ channel: "chrome" });
for (const [placement, w, h, make] of [
  ["header", 3840, 1646, headerHtml],
  ["search", 3840, 2560, searchHtml],
] as const) {
  const page = await browser.newPage({ viewport: { width: w, height: h } });
  for (const lang of Object.keys(COPY)) {
    await page.setContent(make(lang), { waitUntil: "load" });
    const file = join(OUT, `${placement}-${lang}.jpg`);
    await page.screenshot({ path: file, type: "jpeg", quality: 92 });
    console.log(relative(ROOT, file));
  }
  await page.close();
}
await browser.close();
