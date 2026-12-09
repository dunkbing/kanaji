// Google Ads image creatives (matcha look) from real app screens: demo-mode iPhone
// captures in aso/screenshots/raw/ios-iphone/<lang> (1320x2868, from capture-ios.sh).
// Crops leave out the status bar, close bars, bottom nav and the SRS interval row
// (flagged as misleading button-like UI before), so nothing reads as fake controls.
//
//   cd aso && bun ads/make-images.ts [lang...]   -> ads/<theme>-<lang>-<w>x<h>.jpg
import { chromium } from "playwright";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");

type Crop = { y: number; h: number };
const THEMES: {
  name: string;
  shot: string;
  crop: Crop;
  title: Record<string, string>;
}[] = [
  {
    name: "stroke-feedback",
    shot: "writing",
    crop: { y: 330, h: 1450 },
    title: {
      en: "Every stroke checked as you write",
      es: "Cada trazo corregido mientras escribes",
      pt: "Cada traço corrigido enquanto você escreve",
    },
  },
  {
    name: "srs-review",
    shot: "home",
    crop: { y: 220, h: 1040 }, // stops above the Start button
    title: {
      en: "Review right before you forget",
      es: "Repasa justo antes de olvidar",
      pt: "Revise logo antes de esquecer",
    },
  },
  {
    name: "listening",
    shot: "listening",
    crop: { y: 360, h: 1500 }, // stops above the interval row
    title: {
      en: "Train your ear with real words",
      es: "Entrena el oído con palabras reales",
      pt: "Treine o ouvido com palavras reais",
    },
  },
  {
    name: "jlpt-deck",
    shot: "deck",
    crop: { y: 390, h: 1700 },
    title: {
      en: "JLPT N5 to N1 kanji decks",
      es: "Kanji del JLPT, de N5 a N1",
      pt: "Kanji do JLPT, do N5 ao N1",
    },
  },
  {
    name: "kanji-details",
    shot: "kanji",
    crop: { y: 390, h: 1700 },
    title: {
      en: "Everything about every kanji",
      es: "Todo sobre cada kanji",
      pt: "Tudo sobre cada kanji",
    },
  },
];
const SIZES = [
  [1200, 628],
  [1200, 1200],
  [960, 1200],
] as const; // no 628x1200: Google Ads rejects it

const crop = (lang: string, shot: string, c: Crop): string => {
  const p = Bun.spawnSync(
    [
      "ffmpeg",
      "-loglevel",
      "error",
      "-i",
      join(ROOT, "screenshots/raw/ios-iphone", lang, `${shot}.png`),
      "-vf",
      `crop=1320:${c.h}:0:${c.y}`,
      "-f",
      "image2pipe",
      "-vcodec",
      "png",
      "-",
    ],
    { stderr: "pipe" },
  );
  if (p.exitCode !== 0) throw new Error(p.stderr.toString());
  return p.stdout.toString("base64");
};

const font = (weight: number, file: string) =>
  `@font-face { font-family: "Nunito"; font-weight: ${weight}; src: url(data:font/ttf;base64,${readFileSync(
    join(ROOT, "../node_modules/@expo-google-fonts/nunito", file),
  ).toString("base64")}) format("truetype"); }`;
const FONTS = [
  font(700, "700Bold/Nunito_700Bold.ttf"),
  font(800, "800ExtraBold/Nunito_800ExtraBold.ttf"),
].join("\n");
const ICON = readFileSync(join(ROOT, "../assets/images/icon.png")).toString(
  "base64",
);

const html = (w: number, h: number, title: string, img: string) => {
  const landscape = w > h;
  const s = Math.min(w, h) / 628; // scale fonts and spacing from the short side
  return `<!doctype html><html><head><meta charset="utf-8"><style>
${FONTS}
* { margin: 0; box-sizing: border-box; }
body { width: ${w}px; height: ${h}px; overflow: hidden; position: relative; color: #2E3328;
  font-family: "Nunito", "Hiragino Sans", sans-serif;
  background: linear-gradient(170deg, #F3F9EC 0%, #E6F4DA 40%, #CBE7B3 100%); }
.hills { position: absolute; left: 0; bottom: 0; width: 100%; height: ${landscape ? 46 : 40}%; }
.wrap { position: absolute; inset: 0; display: flex; flex-direction: ${landscape ? "row" : "column"};
  align-items: center; justify-content: center; gap: ${(landscape ? 44 : 26) * s}px; padding: ${32 * s}px; }
.text { ${landscape ? `flex: 0 0 ${w * 0.4}px;` : "text-align: center;"} }
h1 { font-weight: 800; letter-spacing: -0.01em; line-height: 1.1; text-wrap: balance;
  font-size: ${(landscape ? 52 : 42) * s}px; }
.brand { display: flex; align-items: center; gap: ${10 * s}px; margin-top: ${(landscape ? 22 : 12) * s}px;
  ${landscape ? "" : "justify-content: center;"} font-weight: 800; font-size: ${(landscape ? 26 : 22) * s}px; color: #47812E; }
.brand img { width: ${(landscape ? 44 : 36) * s}px; height: ${(landscape ? 44 : 36) * s}px; border-radius: 24%; }
/* The screen keeps its aspect ratio and fits the space left by the text */
.slot { flex: 1 1 0; min-width: 0; min-height: 0; align-self: stretch; display: flex; align-items: center; justify-content: center; }
.slot img { display: block; max-width: 100%; max-height: 100%; background: #F7F8F1;
  border: ${2 * s}px solid #2E3328; border-radius: ${20 * s}px;
  box-shadow: 0 ${5 * s}px 0 rgba(46,51,40,.2), 0 ${16 * s}px ${36 * s}px rgba(40,70,25,.25); }
</style></head><body>
<svg class="hills" viewBox="0 0 350 300" preserveAspectRatio="none">
  <path d="M0 120 Q90 60 180 100 T350 80 V300 H0z" fill="#A9D58A"/>
  <path d="M0 175 Q110 125 210 165 T350 150 V300 H0z" fill="#6FAE4C" opacity=".75"/></svg>
<div class="wrap">
  <div class="text"><h1>${title}</h1><div class="brand"><img src="data:image/png;base64,${ICON}">Kanaji</div></div>
  <div class="slot"><img src="data:image/png;base64,${img}"></div>
</div></body></html>`;
};

const langs = process.argv.slice(2).length
  ? process.argv.slice(2)
  : ["en", "es", "pt"];
const browser = await chromium.launch();
const page = await browser.newPage();
for (const lang of langs) {
  for (const t of THEMES) {
    const img = crop(lang, t.shot, t.crop);
    for (const [w, h] of SIZES) {
      await page.setViewportSize({ width: w, height: h });
      await page.setContent(html(w, h, t.title[lang], img), {
        waitUntil: "load",
      });
      const file = join(import.meta.dir, `${t.name}-${lang}-${w}x${h}.jpg`);
      await page.screenshot({ path: file, type: "jpeg", quality: 88 });
      console.log(file.slice(ROOT.length + 1));
    }
  }
}
await browser.close();
