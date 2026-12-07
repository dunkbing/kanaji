// App Store iPhone 6.9" screenshots as one connected strip: the six shots are drawn side by
// side on a single canvas and sliced, so phones and cards can cross from one shot into the
// next. Odd shots have a tilted iPhone that runs into the following shot; even shots are UI
// cards lifted out of the capture and enlarged over it. Headlines and fonts come from compose.ts.
//
//   cd aso && bun compose-pro.ts
//
// Reads  screenshots/raw/ios-iphone/<lang>/<shot>.png
// Writes screenshots/final/ios-iphone/<lang>/NN-<shot>.png
// Card boxes are in capture pixels (1320x2868).

import { chromium } from "playwright";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { COPY, FONTS, family } from "./compose";

const ROOT = import.meta.dir;
const W = 1320; // one shot
const H = 2868;

type Box = [x: number, y: number, w: number, h: number];
type Img = Record<string, string>; // shot -> data URL

/** A piece of a capture as a floating card at strip position (x, y), `scale`x its capture size. */
const card = (img: string, [bx, by, w, h]: Box, scale: number, x: number, y: number, deg: number, radius = 44) =>
  `<div class="card" style="left:${x}px;top:${y}px;width:${w * scale}px;height:${h * scale}px;
    border-radius:${radius}px;transform:rotate(${deg}deg);background-image:url(${img});
    background-size:${W * scale}px auto;background-position:${-bx * scale}px ${-by * scale}px"></div>`;

/** iPhone (1000px wide frame) showing the whole capture. */
const phone = (img: string, x: number, y: number, deg: number) => {
  const width = 1000;
  const bezel = width * 0.035;
  const screenW = width - bezel * 2;
  return `<div class="phone" style="left:${x}px;top:${y}px;width:${width}px;padding:${bezel}px;
    border-radius:${width * 0.16}px;transform:rotate(${deg}deg)">
    <div class="screen" style="border-radius:${width * 0.13}px;height:${(screenW * H) / W}px;background-image:url(${img})">
      <div class="island" style="width:${screenW * 0.3}px;height:${screenW * 0.085}px;top:${screenW * 0.03}px"></div>
    </div></div>`;
};

// x positions are relative to each shot's left edge (shot i starts at i * W).
// Vietnamese adds a Hán Việt line: the writing canvas sits 80px lower, the readings card has a third row.
// Spanish/Portuguese Home: the Start button wraps to two lines, so everything below it is 74px lower.
const SHOTS: Record<string, (img: Img, vi: boolean, o: number, lang: string) => string> = {
  writing: ({ writing: im }, vi, o) =>
    phone(im, o + 720, 900, 8) + // runs into "home"
    card(im, [211, vi ? 761 : 681, 899, 897], 0.95, o + 60, 1100, -4) +
    card(im, [190, vi ? 1705 : 1625, 940, 135], 0.95, o + 90, 2050, -2, 36),
  home: ({ home: im }, _vi, o, lang) => {
    const d = lang === "es" || lang === "pt" ? 74 : 0;
    return (
      card(im, [49, 234, 1222, 746], 0.88, o + 170, 880, 3) +
      card(im, [73, 985, 1173, 529 + d], 0.88, o + 200, 1580, -2) +
      card(im, [49, 1700 + d, 1222, 262], 0.88, o + 150, 2140 + d * 0.88, 2, 36) +
      card(im, [49, 2150 + d, 1222, 245], 0.88, o + 190, 2470 + d * 0.88, -1, 36) // first deck row
    );
  },
  listening: ({ listening: im }, _vi, o) =>
    phone(im, o + 560, 960, 7) + // runs into "deck"
    card(im, [445, 501, 430, 534], 1.2, o + 70, 900, -5) +
    card(im, [60, 1304, 1200, 546], 0.88, o + 40, 1650, -2) +
    card(im, [60, 1892, 1200, 176], 0.88, o + 80, 2200, 1, 36),
  deck: ({ deck: im }, _vi, o) =>
    card(im, [49, 579, 1222, 323], 0.9, o + 160, 880, -2) +
    card(im, [49, 1071, 594, 543], 0.9, o + 180, 1260, -4) +
    card(im, [677, 1071, 594, 543], 0.9, o + 720, 1300, 3) +
    card(im, [49, 1645, 594, 543], 0.9, o + 200, 1820, 2) +
    card(im, [677, 1645, 594, 543], 0.9, o + 740, 1870, -3) +
    card(im, [49, 2627, 1222, 167], 0.85, o + 170, 2420, -1, 36),
  kanji: ({ kanji: im }, vi, o) =>
    phone(im, o + 600, 940, 6) + // runs into "kana"
    card(im, [50, 395, 501, 512], 1.15, o + 70, 860, -5) +
    card(im, [50, 948, 1221, vi ? 600 : 412], 0.82, o + 50, vi ? 1470 : 1530, 2) +
    card(im, [50, vi ? 1592 : 1405, 1221, 700], 0.78, o + 80, vi ? 2010 : 1960, -2),
  kana: ({ kana: im }, _vi, o) =>
    card(im, [211, 561, 897, 897], 1.08, o + 250, 880, 4) +
    card(im, [190, 1490, 940, 146], 0.95, o + 230, 1990, -2, 36) +
    card(im, [49, 1877, 1222, 176], 0.85, o + 200, 2280, 2, 36),
};

const strip = (lang: string, heads: [string, string][], body: string) => `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><style>
${FONTS}
* { margin: 0; box-sizing: border-box; }
body { width: ${W * 6}px; height: ${H}px; overflow: hidden; position: relative; color: #23281F;
  font-family: ${family(lang)};
  background:
    radial-gradient(1100px 800px at 12% 20%, rgba(198,230,168,.8), transparent 70%),
    radial-gradient(1200px 900px at 30% 85%, rgba(255,236,200,.75), transparent 70%),
    radial-gradient(1100px 800px at 50% 25%, rgba(190,225,160,.75), transparent 70%),
    radial-gradient(1200px 900px at 68% 80%, rgba(255,236,200,.7), transparent 70%),
    radial-gradient(1100px 800px at 88% 22%, rgba(198,230,168,.8), transparent 70%),
    radial-gradient(1000px 900px at 98% 90%, rgba(180,220,150,.7), transparent 70%),
    linear-gradient(180deg, #F8FAF2 0%, #EEF5E4 100%); }
.head { position: absolute; top: 230px; width: ${W}px; text-align: center; padding: 0 90px; z-index: 3; }
h1 { font-weight: ${lang === "ja" ? 600 : 800}; font-size: 128px; line-height: 1.04; letter-spacing: -0.025em;
  text-wrap: balance; word-break: auto-phrase; }
p { margin-top: 34px; font-weight: 700; font-size: 54px; line-height: 1.25; color: #56604C;
  text-wrap: balance; word-break: auto-phrase; }
.phone { position: absolute; z-index: 1; background: linear-gradient(145deg, #3A3F36, #121410 60%, #2B2F27);
  box-shadow: 0 0 0 4px #4B5045 inset, 0 60px 120px rgba(40,60,25,.35), 0 20px 40px rgba(40,60,25,.2); }
.screen { position: relative; overflow: hidden; background-size: 100% auto; background-color: #F7F8F1; }
.island { position: absolute; left: 50%; transform: translateX(-50%); background: #000; border-radius: 999px; }
.card { position: absolute; z-index: 2; background-repeat: no-repeat; background-color: #F7F8F1;
  box-shadow: 0 50px 100px rgba(40,60,25,.28), 0 12px 30px rgba(40,60,25,.16); }
</style></head><body>
${heads.map(([t, s], i) => `<div class="head" style="left:${i * W}px"><h1>${t}</h1><p>${s}</p></div>`).join("")}
${body}</body></html>`;

const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: W * 6, height: H } });
for (const [lang, shots] of Object.entries(COPY)) {
  const img: Img = {};
  for (const [shot] of shots) {
    const src = join(ROOT, "screenshots/raw/ios-iphone", lang, `${shot}.png`);
    if (!existsSync(src)) throw new Error(`missing ${relative(ROOT, src)}`);
    img[shot] = `data:image/png;base64,${readFileSync(src).toString("base64")}`;
  }
  const body = shots.map(([shot], i) => SHOTS[shot](img, lang === "vi", i * W, lang)).join("");
  await tab.setContent(strip(lang, shots.map(([, t, s]) => [t, s]), body), { waitUntil: "load" });
  const out = join(ROOT, "screenshots/final/ios-iphone", lang);
  mkdirSync(out, { recursive: true });
  for (const [i, [shot]] of shots.entries()) {
    const file = join(out, `${String(i + 1).padStart(2, "0")}-${shot}.png`);
    await tab.screenshot({ path: file, clip: { x: i * W, y: 0, width: W, height: H } });
    console.log(relative(ROOT, file));
  }
}
await browser.close();
