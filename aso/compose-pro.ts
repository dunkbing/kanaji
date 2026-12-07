// App Store iPhone 6.9" screenshots: a tilted iPhone plus UI cards lifted out of the
// capture and enlarged around it. Headlines and fonts come from compose.ts.
//
//   cd aso && bun compose-pro.ts
//
// Reads  screenshots/raw/ios-iphone/<lang>/<shot>.png
// Writes screenshots/final/ios-iphone/<lang>/NN-<shot>.png
// Card boxes are in capture pixels (1320x2868); the layout is the same in every language.

import { chromium } from "playwright";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { COPY, FONTS, family } from "./compose";

const ROOT = import.meta.dir;
const W = 1320;
const H = 2868;

type Box = [x: number, y: number, w: number, h: number];

/** A piece of the capture as a floating card, `scale`x its size in the capture. */
const card = (img: string, [x, y, w, h]: Box, scale: number, style: string) =>
  `<div class="card" style="width:${w * scale}px;height:${h * scale}px;
    background-image:url(${img});background-size:${W * scale}px auto;
    background-position:${-x * scale}px ${-y * scale}px;${style}"></div>`;

/** iPhone with the full capture as its screen; `width` is the outer frame width. */
const phone = (img: string, width: number, style: string) => {
  const bezel = width * 0.035;
  const screenW = width - bezel * 2;
  return `<div class="phone" style="width:${width}px;padding:${bezel}px;border-radius:${width * 0.16}px;${style}">
    <div class="screen" style="border-radius:${width * 0.13}px;height:${(screenW * H) / W}px;background-image:url(${img})">
      <div class="island" style="width:${screenW * 0.3}px;height:${screenW * 0.085}px;top:${screenW * 0.03}px"></div>
    </div></div>`;
};
const RIGHT = "left:420px;top:900px;transform:rotate(6deg)"; // phone leaning right, cards on the left
const LEFT = "left:-330px;top:1000px;transform:rotate(-5deg)"; // phone leaning left, cards on the right

// Vietnamese adds a Hán Việt line: the writing canvas sits 80px lower, the readings card has a third row
const LAYOUTS: Record<string, (img: string, vi: boolean) => string> = {
  writing: (img, vi) =>
    phone(img, 1000, RIGHT) +
    card(img, [211, vi ? 761 : 681, 899, 897], 0.92, "left:60px;top:1150px;transform:rotate(-4deg)") + // canvas
    card(img, [190, vi ? 1705 : 1625, 940, 135], 0.95, "left:120px;top:2140px;border-radius:36px;transform:rotate(-2deg)"), // stroke order
  home: (img) =>
    phone(img, 1000, LEFT) +
    card(img, [49, 234, 1222, 746], 0.8, "left:300px;top:900px;transform:rotate(4deg)") + // hero
    card(img, [73, 985, 1173, 529], 0.8, "left:330px;top:1560px;transform:rotate(-2deg)") + // this week
    card(img, [49, 1700, 1222, 262], 0.8, "left:300px;top:2110px;border-radius:36px;transform:rotate(2deg)"), // kanji of the day
  listening: (img) =>
    phone(img, 1000, RIGHT) +
    card(img, [445, 501, 430, 534], 1.15, "left:90px;top:950px;transform:rotate(-5deg)") + // speaker
    card(img, [60, 1304, 1200, 546], 0.85, "left:50px;top:1700px;transform:rotate(-2deg)") + // answers
    card(img, [60, 1892, 1200, 176], 0.85, "left:90px;top:2250px;border-radius:36px;transform:rotate(1deg)"), // ratings
  deck: (img) =>
    phone(img, 1000, RIGHT) +
    card(img, [49, 579, 1222, 323], 0.9, "left:50px;top:1020px;transform:rotate(-3deg)") + // progress
    card(img, [49, 1071, 594, 543], 1.15, "left:70px;top:1450px;transform:rotate(-4deg)") + // group
    card(img, [49, 2627, 1222, 167], 0.85, "left:90px;top:2250px;border-radius:36px;transform:rotate(-1deg)"), // practice all
  kanji: (img, vi) =>
    phone(img, 1000, LEFT) +
    card(img, [50, 395, 501, 512], 1.1, "left:640px;top:860px;transform:rotate(5deg)") + // animated character
    card(img, [50, 948, 1221, vi ? 600 : 412], 0.8, `left:250px;top:${vi ? 1480 : 1540}px;transform:rotate(-2deg)`) + // readings
    card(img, [50, vi ? 1592 : 1405, 1221, 700], 0.76, `left:290px;top:${vi ? 2040 : 1980}px;transform:rotate(2deg)`), // words
  kana: (img) =>
    phone(img, 1000, LEFT) +
    card(img, [211, 561, 897, 897], 0.92, "left:430px;top:1100px;transform:rotate(4deg)") + // canvas
    card(img, [49, 1877, 1222, 176], 0.85, "left:250px;top:2150px;border-radius:36px;transform:rotate(2deg)"), // ratings
};

const page = (lang: string, title: string, sub: string, body: string) => `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><style>
${FONTS}
* { margin: 0; box-sizing: border-box; }
body { width: ${W}px; height: ${H}px; overflow: hidden; position: relative; color: #23281F;
  font-family: ${family(lang)};
  background:
    radial-gradient(900px 700px at 85% 22%, rgba(198,230,168,.85), transparent 70%),
    radial-gradient(1000px 800px at 10% 78%, rgba(255,236,200,.8), transparent 70%),
    radial-gradient(900px 900px at 90% 95%, rgba(180,220,150,.7), transparent 70%),
    linear-gradient(180deg, #F8FAF2 0%, #EEF5E4 100%); }
.head { position: absolute; top: 230px; left: 0; right: 0; text-align: center; padding: 0 90px; }
h1 { font-weight: ${lang === "ja" ? 600 : 800}; font-size: 128px; line-height: 1.04; letter-spacing: -0.025em;
  text-wrap: balance; word-break: auto-phrase; }
p { margin-top: 34px; font-weight: 700; font-size: 54px; line-height: 1.25; color: #56604C;
  text-wrap: balance; word-break: auto-phrase; }
.phone { position: absolute; background: linear-gradient(145deg, #3A3F36, #121410 60%, #2B2F27);
  box-shadow: 0 0 0 4px #4B5045 inset, 0 60px 120px rgba(40,60,25,.35), 0 20px 40px rgba(40,60,25,.2); }
.screen { position: relative; overflow: hidden; background-size: 100% auto; background-color: #F7F8F1; }
.island { position: absolute; left: 50%; transform: translateX(-50%); background: #000; border-radius: 999px; }
.card { position: absolute; background-repeat: no-repeat; border-radius: 44px; background-color: #F7F8F1;
  box-shadow: 0 50px 100px rgba(40,60,25,.28), 0 12px 30px rgba(40,60,25,.16); }
</style></head><body><div class="head"><h1>${title}</h1><p>${sub}</p></div>${body}</body></html>`;

const browser = await chromium.launch();
const tab = await browser.newPage({ viewport: { width: W, height: H } });
for (const [lang, shots] of Object.entries(COPY)) {
  const out = join(ROOT, "screenshots/final/ios-iphone", lang);
  mkdirSync(out, { recursive: true });
  for (const [i, [shot, title, sub]] of shots.entries()) {
    const src = join(ROOT, "screenshots/raw/ios-iphone", lang, `${shot}.png`);
    if (!existsSync(src)) throw new Error(`missing ${relative(ROOT, src)}`);
    const img = `data:image/png;base64,${readFileSync(src).toString("base64")}`;
    await tab.setContent(page(lang, title, sub, LAYOUTS[shot](img, lang === "vi")), { waitUntil: "load" });
    const file = join(out, `${String(i + 1).padStart(2, "0")}-${shot}.png`);
    await tab.screenshot({ path: file });
    console.log(relative(ROOT, file));
  }
}
await browser.close();
