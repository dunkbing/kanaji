// Tablet store screenshots (App Store iPad 13", Google Play tablet): an opening brand shot
// (icon, tagline, scattered feature pills), then one shot per feature with the headline's
// keyword in a coloured pill and the frameless screen bleeding off the bottom, plus an
// enlarged card popping out on some shots. Headlines and fonts come from compose.ts.
//
//   cd aso && bun compose-tablet.ts [ios-ipad|android-tablet ...]   (default: both)
//
// Reads  screenshots/raw/<target>/<lang>/<shot>.png
// Writes screenshots/final/<target>/<lang>/01-kanaji.png, 02-<shot>.png ...

import { chromium } from "playwright";
import {
  existsSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  rmSync,
} from "node:fs";
import { join, relative } from "node:path";
import { COPY, FEATURE, FONTS, family } from "./compose";

const ROOT = import.meta.dir;

type Box = [x: number, y: number, w: number, h: number]; // capture pixels
/** An enlarged piece of the capture: box, size as a fraction of the canvas width, position (fractions), tilt. */
type Pop = { box: Box; width: number; x: number; y: number; deg: number };

interface Target {
  w: number; // canvas
  h: number;
  rawW: number; // capture
  rawH: number;
  pops: (lang: string) => Record<string, Pop>;
  /** Zoomed screens: [x, y, width] of the capture shown across the screen (default: the whole capture) */
  views: Record<string, [x: number, y: number, w: number]>;
}

const TARGETS: Record<string, Target> = {
  "ios-ipad": {
    w: 2064,
    h: 2752,
    rawW: 2064,
    rawH: 2752,
    pops: () => ({
      home: {
        box: [606, 96, 1410, 849],
        width: 0.74,
        x: 0.18,
        y: 0.56,
        deg: -3,
      },
      kanji: { box: [36, 204, 330, 336], width: 0.3, x: 0.62, y: 0.3, deg: 4 },
    }),
    views: { writing: [372, 110, 1320], kana: [372, 110, 1320] },
  },
  "android-tablet": {
    w: 1440,
    h: 2560,
    rawW: 1600,
    rawH: 2560,
    pops: () => ({
      home: { box: [608, 96, 944, 520], width: 0.72, x: 0.2, y: 0.6, deg: -3 },
      kanji: { box: [34, 210, 332, 330], width: 0.3, x: 0.62, y: 0.32, deg: 4 },
    }),
    views: { writing: [300, 110, 1000], kana: [300, 110, 1000] },
  },
};

// Keyword of each headline that goes in the pill (must appear in compose.ts COPY), and the pill's kanji badge
const PILL: Record<string, Record<string, string>> = {
  en: {
    writing: "stroke by stroke",
    home: "right moment",
    listening: "ear",
    deck: "JLPT",
    kanji: "every kanji",
    kana: "kana",
  },
  vi: {
    writing: "từng nét",
    home: "sắp quên",
    listening: "Luyện nghe",
    deck: "JLPT",
    kanji: "hán tự",
    kana: "Kana",
  },
  ja: {
    writing: "書き順",
    home: "復習",
    listening: "耳",
    deck: "JLPT",
    kanji: "漢字",
    kana: "ひらがな",
  },
  es: {
    writing: "trazo a trazo",
    home: "momento justo",
    listening: "oído",
    deck: "JLPT",
    kanji: "cada kanji",
    kana: "kana",
  },
  pt: {
    writing: "traço a traço",
    home: "hora certa",
    listening: "ouvido",
    deck: "JLPT",
    kanji: "cada kanji",
    kana: "kana",
  },
  "zh-Hans": {
    writing: "一笔一画",
    home: "复习",
    listening: "听力",
    deck: "JLPT",
    kanji: "汉字",
    kana: "五十音",
  },
  "zh-Hant": {
    writing: "一筆一畫",
    home: "複習",
    listening: "聽力",
    deck: "JLPT",
    kanji: "漢字",
    kana: "五十音",
  },
};
const BADGE: Record<string, [glyph: string, bg: string, fg: string]> = {
  writing: ["書", "#DDEFCF", "#3F7A22"],
  home: ["復", "#FCE6C6", "#A3590E"],
  listening: ["聴", "#DCEAF9", "#2B64A8"],
  deck: ["級", "#F9DFE8", "#A8325E"],
  kanji: ["字", "#E7E0F8", "#5B3FA6"],
  kana: ["あ", "#D7F0EA", "#1F7A66"],
};

// Opening shot: feature pills scattered under the tagline
const CHIPS: Record<string, string[]> = {
  en: [
    "Stroke order",
    "JLPT N5–N1",
    "Hiragana",
    "Katakana",
    "FSRS reviews",
    "Listening",
    "Radicals",
    "Kanji dictionary",
    "iCloud sync",
  ],
  vi: [
    "Thứ tự nét",
    "JLPT N5–N1",
    "Hiragana",
    "Katakana",
    "Ôn tập FSRS",
    "Luyện nghe",
    "Bộ thủ",
    "Âm Hán Việt",
    "Từ điển kanji",
  ],
  ja: [
    "書き順",
    "JLPT N5〜N1",
    "ひらがな",
    "カタカナ",
    "FSRS復習",
    "リスニング",
    "部首",
    "漢字辞典",
    "iCloud同期",
  ],
  es: [
    "Orden de trazos",
    "JLPT N5–N1",
    "Hiragana",
    "Katakana",
    "Repaso FSRS",
    "Escucha",
    "Radicales",
    "Diccionario",
    "iCloud",
  ],
  pt: [
    "Ordem dos traços",
    "JLPT N5–N1",
    "Hiragana",
    "Katakana",
    "Revisão FSRS",
    "Audição",
    "Radicais",
    "Dicionário",
    "iCloud",
  ],
  "zh-Hans": [
    "笔顺",
    "JLPT N5–N1",
    "平假名",
    "片假名",
    "FSRS 复习",
    "听力",
    "部首",
    "汉字词典",
    "iCloud 同步",
  ],
  "zh-Hant": [
    "筆順",
    "JLPT N5–N1",
    "平假名",
    "片假名",
    "FSRS 複習",
    "聽力",
    "部首",
    "漢字辭典",
    "iCloud 同步",
  ],
};
const CHIP_SPOTS: [x: number, y: number, deg: number, badge: string][] = [
  [0.08, 0.47, -8, "writing"],
  [0.55, 0.46, 6, "deck"],
  [0.2, 0.555, 5, "kana"],
  [0.6, 0.56, -5, "kana"],
  [0.05, 0.65, -4, "home"],
  [0.48, 0.66, 7, "listening"],
  [0.16, 0.75, 6, "kanji"],
  [0.56, 0.77, -6, "kanji"],
  [0.26, 0.87, -3, "home"],
];

const pill = (text: string, shot: string, size: number) => {
  const [glyph, bg, fg] = BADGE[shot];
  return `<span class="pill" style="background:${bg};color:${fg};font-size:${size}px">
    <span class="badge" style="background:${fg}">${glyph}</span>${text}</span>`;
};

const css = (t: Target, lang: string) => `
${FONTS}
* { margin: 0; box-sizing: border-box; }
body { width: ${t.w}px; height: ${t.h}px; overflow: hidden; position: relative; color: #23281F;
  font-family: ${family(lang)};
  background: radial-gradient(${t.w * 0.7}px ${t.w * 0.5}px at 85% 10%, rgba(205,232,180,.55), transparent 70%),
    radial-gradient(${t.w * 0.7}px ${t.w * 0.5}px at 10% 95%, rgba(255,238,206,.6), transparent 70%), #F6F7F2; }
.head { position: absolute; top: ${t.h * 0.06}px; left: 0; right: 0; text-align: center; padding: 0 ${t.w * 0.07}px; }
h1 { font-weight: ${lang === "ja" ? 600 : 800}; font-size: ${t.w * 0.06}px; line-height: 1.25; letter-spacing: -0.02em;
  text-wrap: balance; word-break: auto-phrase; }
p { margin-top: ${t.w * 0.015}px; font-weight: 700; font-size: ${t.w * 0.027}px; line-height: 1.3; color: #5C6652;
  text-wrap: balance; word-break: auto-phrase; }
.pill { display: inline-flex; align-items: center; gap: .3em; padding: .08em .4em .08em .14em; border-radius: .32em;
  line-height: 1.2; white-space: nowrap; vertical-align: .04em; }
h1 .pill { font-size: 1em; }
.badge { display: inline-flex; align-items: center; justify-content: center; width: 1.05em; height: 1.05em;
  border-radius: .26em; color: #fff; font-family: "Klee One", sans-serif; font-weight: 600; font-size: .78em; }
.screen { position: absolute; left: ${t.w * 0.08}px; top: ${t.h * 0.26}px; width: ${t.w * 0.84}px;
  height: ${t.h * 0.8}px; border-radius: ${t.w * 0.03}px; background-repeat: no-repeat; background-color: #F7F8F1;
  border: ${t.w * 0.0015}px solid rgba(40,60,25,.12);
  box-shadow: 0 ${t.w * 0.02}px ${t.w * 0.06}px rgba(40,60,25,.16); }
.pop { position: absolute; background-repeat: no-repeat; border-radius: ${t.w * 0.022}px; background-color: #F7F8F1;
  box-shadow: 0 ${t.w * 0.025}px ${t.w * 0.05}px rgba(40,60,25,.28), 0 ${t.w * 0.006}px ${t.w * 0.015}px rgba(40,60,25,.16); }
.brand { position: absolute; top: ${t.h * 0.1}px; left: 0; right: 0; text-align: center; }
.brand img { width: ${t.w * 0.16}px; border-radius: ${t.w * 0.036}px; box-shadow: 0 ${t.w * 0.012}px ${t.w * 0.03}px rgba(40,70,25,.25); }
.brand h2 { font-family: "Nunito", sans-serif; font-weight: 800; font-size: ${t.w * 0.075}px; margin-top: ${t.w * 0.02}px; }
.brand p { font-size: ${t.w * 0.042}px; color: #23281F; font-weight: ${lang === "ja" ? 600 : 800}; padding: 0 ${t.w * 0.1}px; }
.chip { position: absolute; font-weight: ${lang === "ja" ? 600 : 800}; box-shadow: 0 ${t.w * 0.006}px ${t.w * 0.02}px rgba(40,60,25,.12); }
`;

const brandShot = (
  t: Target,
  lang: string,
  icon: string,
  android: boolean,
) => `<!doctype html><html lang="${lang}"><head><meta charset="utf-8">
<style>${css(t, lang)}</style></head><body>
<div class="brand"><img src="${icon}"><h2>Kanaji</h2><p>${FEATURE[lang]}</p></div>
${CHIPS[lang]
  .filter((text) => !(android && text.includes("iCloud"))) // iCloud sync is iOS only
  .map((text, i) => {
    const [x, y, deg, badge] = CHIP_SPOTS[i];
    return `<div class="chip" style="left:${x * t.w}px;top:${y * t.h}px;transform:rotate(${deg}deg)">${pill(text, badge, t.w * 0.046)}</div>`;
  })
  .join("")}
</body></html>`;

const featureShot = (
  t: Target,
  lang: string,
  shot: string,
  title: string,
  sub: string,
  img: string,
) => {
  const key = PILL[lang][shot];
  if (!title.includes(key))
    throw new Error(`pill "${key}" not in ${lang} ${shot} title`);
  const pop = t.pops(lang)[shot];
  let popHtml = "";
  if (pop) {
    const [bx, by, bw, bh] = pop.box;
    const s = (pop.width * t.w) / bw; // capture px -> canvas px
    popHtml = `<div class="pop" style="left:${pop.x * t.w}px;top:${pop.y * t.h}px;width:${bw * s}px;height:${bh * s}px;
      transform:rotate(${pop.deg}deg);background-image:url(${img});background-size:${t.rawW * s}px auto;
      background-position:${-bx * s}px ${-by * s}px"></div>`;
  }
  return `<!doctype html><html lang="${lang}"><head><meta charset="utf-8"><style>${css(t, lang)}</style></head><body>
<div class="head"><h1>${title.replace(key, pill(key, shot, t.w * 0.06))}</h1><p>${sub}</p></div>
<div class="screen" style="background-image:url(${img});${screenView(t, shot)}"></div>${popHtml}
</body></html>`;
};

/** Background sizing that shows the shot's view (or the whole capture) across the screen width */
const screenView = (t: Target, shot: string) => {
  const [x, y, w] = t.views[shot] ?? [0, 0, t.rawW];
  const s = (t.w * 0.84) / w;
  return `background-size:${t.rawW * s}px auto;background-position:${-x * s}px ${-y * s}px`;
};

const dataUrl = (file: string) =>
  `data:image/png;base64,${readFileSync(file).toString("base64")}`;
const icon = dataUrl(join(ROOT, "../assets/images/icon.png"));
const requested = process.argv.slice(2);
const browser = await chromium.launch();
for (const name of requested.length ? requested : Object.keys(TARGETS)) {
  const t = TARGETS[name];
  if (!t) throw new Error(`Unknown target "${name}"`);
  const tab = await browser.newPage({ viewport: { width: t.w, height: t.h } });
  for (const [lang, shots] of Object.entries(COPY)) {
    const out = join(ROOT, "screenshots/final", name, lang);
    mkdirSync(out, { recursive: true });
    for (const f of readdirSync(out))
      if (f.endsWith(".png")) rmSync(join(out, f)); // numbering changed
    const pages: [string, string][] = [
      ["kanaji", brandShot(t, lang, icon, name.startsWith("android"))],
    ];
    for (const [shot, title, sub] of shots) {
      const src = join(ROOT, "screenshots/raw", name, lang, `${shot}.png`);
      if (!existsSync(src)) throw new Error(`missing ${relative(ROOT, src)}`);
      pages.push([shot, featureShot(t, lang, shot, title, sub, dataUrl(src))]);
    }
    for (const [i, [shot, html]] of pages.entries()) {
      await tab.setContent(html, { waitUntil: "load" });
      const file = join(out, `${String(i + 1).padStart(2, "0")}-${shot}.png`);
      await tab.screenshot({ path: file });
      console.log(relative(ROOT, file));
    }
  }
  await tab.close();
}
await browser.close();
