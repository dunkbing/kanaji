// App Store "creative assets" (iOS 27 product page): the product page header
// (3840x1646, 21:9) and the search results image (3840x2560, 3:2), per language.
//
//   cd aso && bun creative-assets.ts            -> creative-assets/header-<lang>.png, search-<lang>.jpg
//
// Apple crops both to fit each device, so everything that matters stays in the
// centre "art-safe" area from Apple's templates (header 1646x661, search
// 2168x1030, as read by third-party guides; check with Preview in App Store
// Connect). Edges only carry decoration. Apple takes headers only as PNG (JPEG fails with
// IMAGE_INCORRECT_DIMENSIONS); search results accept JPEG. Neither may have alpha.

import { Database } from "bun:sqlite";
import { chromium } from "playwright";
import { mkdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

import { FONTS, INK, SKY, family, hills } from "./compose";

const ROOT = import.meta.dir;
const OUT = join(ROOT, "creative-assets");

type Badge = [text: string, kind: keyof typeof BADGE];
const COPY: Record<
  string,
  { header: string; title: string; sub: string; badges: Badge[] }
> = {
  en: {
    header: "Write it.<br><em>Get it checked.</em>",
    title: "Write kanji the right way",
    sub: "Every stroke checked for order, direction and shape",
    badges: [
      ["Hiragana & katakana", "kana"],
      ["JLPT N5–N1", "deck"],
      ["FSRS reviews", "home"],
    ],
  },
  vi: {
    header: "Viết là<br><em>được chấm ngay</em>",
    title: "Luyện viết kanji đúng cách",
    sub: "Chấm thứ tự nét, hướng viết và hình dạng",
    badges: [
      ["Hiragana & katakana", "kana"],
      ["JLPT N5–N1", "deck"],
      ["Âm Hán Việt", "kanji"],
    ],
  },
  ja: {
    header: "書いたら、<br><em>すぐ判定</em>",
    title: "漢字を正しく<br>書いて覚える",
    sub: "向き・位置・形を画ごとにチェック",
    badges: [
      ["ひらがな・カタカナ", "kana"],
      ["JLPT N5〜N1", "deck"],
      ["間隔反復FSRS", "home"],
    ],
  },
  es: {
    header: "Escríbelo.<br><em>Corrección al instante.</em>",
    title: "Escribe kanji como se debe",
    sub: "Cada trazo se revisa: orden, dirección y forma",
    badges: [
      ["Hiragana y katakana", "kana"],
      ["JLPT N5–N1", "deck"],
      ["Repaso FSRS", "home"],
    ],
  },
  pt: {
    header: "Escreva.<br><em>Correção na hora.</em>",
    title: "Escreva kanji do jeito certo",
    sub: "Cada traço é corrigido: ordem, direção e forma",
    badges: [
      ["Hiragana e katakana", "kana"],
      ["JLPT N5–N1", "deck"],
      ["Revisão FSRS", "home"],
    ],
  },
  "zh-Hans": {
    header: "写完一笔，<br><em>立即判定</em>",
    title: "一笔一画，<br>正确书写汉字",
    sub: "逐笔检查笔顺、方向和字形",
    badges: [
      ["平假名和片假名", "kana"],
      ["JLPT N5–N1", "deck"],
      ["FSRS 复习", "home"],
    ],
  },
  "zh-Hant": {
    header: "寫完一筆，<br><em>立即判定</em>",
    title: "一筆一畫，<br>正確書寫漢字",
    sub: "逐筆檢查筆順、方向和字形",
    badges: [
      ["平假名和片假名", "kana"],
      ["JLPT N5–N1", "deck"],
      ["FSRS 複習", "home"],
    ],
  },
};

const db = new Database(join(ROOT, "../assets/kanaji_data.db"), {
  readonly: true,
});
const strokesOf = (ch: string) =>
  db
    .query<{ p: string }, [string]>(
      "SELECT stroke_path p FROM character_stroke WHERE character = ? ORDER BY stroke_number",
    )
    .all(ch)
    .map((r) => r.p);

const GREEN_OK = "#4CAF50"; // the app's correct-stroke green
const STROKE_INK = "#3D3D3D";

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
      ? `<path d="${paths[done]}" stroke="${STROKE_INK}" pathLength="100" stroke-dasharray="55 100" />`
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

// Pill colours and kanji badges, as in the tablet screenshots
const BADGE = {
  writing: ["書", "#DDEFCF", "#3F7A22"],
  home: ["復", "#FCE6C6", "#A3590E"],
  deck: ["級", "#F9DFE8", "#A8325E"],
  kanji: ["字", "#E7E0F8", "#5B3FA6"],
  kana: ["あ", "#D7F0EA", "#1F7A66"],
} as const;
const pill = ([text, kind]: Badge, size: number) => {
  const [glyph, bg, fg] = BADGE[kind];
  return `<span class="pill" style="background:${bg};color:${fg};font-size:${size}px">
    <span class="badge" style="background:${fg}">${glyph}</span>${text}</span>`;
};

const base = (
  w: number,
  h: number,
  lang: string,
  body: string,
  extraCss = "",
) => `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><style>
${FONTS}
* { margin: 0; box-sizing: border-box; }
body { width: ${w}px; height: ${h}px; overflow: hidden; position: relative; color: ${INK};
  font-family: ${family(lang)}; background: ${SKY}; }
.hills { z-index: 0; }
.tile { display: block; border-radius: 5%; box-shadow: 0 ${w * 0.006}px 0 rgba(46,51,40,.12), 0 ${w * 0.012}px ${w * 0.025}px rgba(40,70,25,.22); }
.float { position: absolute; z-index: 1; }
.safe { position: absolute; z-index: 2; display: flex; align-items: center; }
h1 { font-weight: ${lang === "ja" ? 600 : 800}; letter-spacing: -0.02em; line-height: 1.1; word-break: auto-phrase; text-wrap: balance; }
h1 em { font-style: normal; color: #3F7A22; }
p { font-weight: 700; color: #4F6A3E; line-height: 1.3; word-break: auto-phrase; text-wrap: balance; }
.pill { display: inline-flex; align-items: center; gap: .4em; padding: .32em .7em .32em .38em; border-radius: 999px;
  font-weight: ${lang === "ja" ? 600 : 800}; white-space: nowrap; box-shadow: 0 6px 18px rgba(40,60,25,.12); }
.badge { display: inline-flex; align-items: center; justify-content: center; width: 1.25em; height: 1.25em;
  border-radius: 30%; color: #fff; font-family: "Klee One", serif; font-weight: 600; font-size: .85em; }
${extraCss}
</style></head><body>${hills(w, h)}${body}
<script>for (const el of document.querySelectorAll("[data-fit]")) {
  let size = parseFloat(getComputedStyle(el).fontSize);
  while (el.scrollWidth > Number(el.dataset.fit) && size > 40) el.style.fontSize = (size -= 2) + "px";
}</script></body></html>`;

// Header: in the safe area, the hero tile (書 mid-way) and the phrase; outside it,
// finished practice tiles drift off both edges (decoration, cropped per device).
function headerHtml(lang: string): string {
  const W = 3840;
  const H = 1646;
  const safe = { w: 1646, h: 661 };
  const sx = (W - safe.w) / 2;
  // [char, size, x centre (fraction of W), y centre (fraction of H), tilt, opacity]
  const floats: [string, number, number, number, number, number][] = [
    ["あ", 420, 0.235, 0.36, -7, 1],
    ["字", 340, 0.12, 0.68, 5, 0.9],
    ["漢", 300, 0.03, 0.3, -4, 0.75],
    ["学", 420, 0.765, 0.64, 6, 1],
    ["ア", 340, 0.88, 0.32, -5, 0.9],
    ["語", 300, 0.975, 0.7, 4, 0.75],
  ];
  const tiles = floats
    .map(
      ([ch, size, x, y, deg, o]) =>
        `<div class="float" style="left:${x * W - size / 2}px; top:${y * H - size / 2}px; transform:rotate(${deg}deg); opacity:${o}">${tile(ch, size, strokesOf(ch).length)}</div>`,
    )
    .join("");
  return base(
    W,
    H,
    lang,
    `${tiles}
     <div class="safe" style="left:${sx}px; top:${(H - safe.h) / 2}px; width:${safe.w}px; height:${safe.h}px; gap:60px; justify-content:center">
       ${tile("書", 470, 7)}
       <h1 data-fit="${safe.w - 470 - 60 - 20}" style="font-size:${lang.startsWith("zh") || lang === "ja" ? 170 : 150}px; white-space:nowrap">${COPY[lang].header}</h1>
     </div>`,
  );
}

// Search results: headline, line and pills on the left; on the right the real
// writing screen in a phone with its canvas popped out as a card, all inside
// the safe band (the phone's top and bottom may be cropped, the canvas never is).
function searchHtml(lang: string): string {
  const W = 3840;
  const H = 2560;
  const safe = { w: 2168, h: 1030 };
  const sx = (W - safe.w) / 2;
  const sy = (H - safe.h) / 2;
  const img = `data:image/png;base64,${readFileSync(join(ROOT, "screenshots/raw/ios-iphone", lang, "writing.png")).toString("base64")}`;
  const [cw, ch] = [1320, 2868];
  const phoneW = 820;
  const bezel = phoneW * 0.035;
  const screenW = phoneW - bezel * 2;
  const k = screenW / cw;
  // Writing canvas in the capture (Vietnamese adds a Hán Việt line above it)
  const canvasY = lang === "vi" ? 761 : 681;
  const phoneX = sx + safe.w - phoneW - 10;
  const phoneY = sy + safe.h / 2 - bezel - (canvasY + 450) * k; // canvas centre on the band's centre
  const cardScale = 0.78;
  const card = (
    bx: number,
    by: number,
    bw: number,
    bh: number,
    x: number,
    y: number,
    deg: number,
  ) =>
    `<div class="card" style="left:${x}px; top:${y}px; width:${bw * cardScale}px; height:${bh * cardScale}px; transform:rotate(${deg}deg);
      background-image:url(${img}); background-size:${cw * cardScale}px auto; background-position:${-bx * cardScale}px ${-by * cardScale}px"></div>`;
  const c = COPY[lang];
  const big = lang.startsWith("zh") || lang === "ja";
  return base(
    W,
    H,
    lang,
    `<div class="phone" style="left:${phoneX}px; top:${phoneY}px; width:${phoneW}px; padding:${bezel}px; border-radius:${phoneW * 0.16}px">
       <div class="screen" style="border-radius:${phoneW * 0.13}px; height:${screenW * (ch / cw)}px; background-image:url(${img})"></div></div>
     ${card(211, canvasY, 899, 897, phoneX - 80, sy + safe.h / 2 - (897 * cardScale) / 2, -4)}
     <div class="safe" style="left:${sx}px; top:${sy}px; width:${safe.w - phoneW - 300}px; height:${safe.h}px; flex-direction:column; align-items:flex-start; justify-content:center; gap:40px; padding-left:40px">
       <h1 style="font-size:${big ? 150 : 136}px">${c.title}</h1>
       <p style="font-size:${big ? 64 : 60}px">${c.sub}</p>
       <div class="pills">${c.badges.map((b) => pill(b, 50)).join("")}</div>
     </div>`,
    `.phone { position: absolute; z-index: 1; background: ${INK}; transform: rotate(5deg);
       box-shadow: 0 30px 0 rgba(46,51,40,.2), 0 90px 160px rgba(40,70,25,.3); }
     .screen { background-size: 100% auto; background-repeat: no-repeat; }
     .card { position: absolute; z-index: 2; border-radius: 40px; background-repeat: no-repeat; background-color: #FBF9F4;
       box-shadow: 0 20px 0 rgba(46,51,40,.12), 0 60px 120px rgba(40,70,25,.3); }
     .pills { display: flex; flex-wrap: wrap; gap: 22px; margin-top: 16px; }`,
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
    const png = placement === "header";
    const file = join(OUT, `${placement}-${lang}.${png ? "png" : "jpg"}`);
    await page.screenshot(
      png
        ? { path: file, type: "png", omitBackground: false }
        : { path: file, type: "jpeg", quality: 92 },
    );
    console.log(relative(ROOT, file));
  }
  await page.close();
}
await browser.close();
