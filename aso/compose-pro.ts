// Phone store screenshots (App Store iPhone 6.9", Google Play phone) as one connected strip:
// the six shots are drawn side by side on a single canvas and sliced, so phones and cards can
// cross from one shot into the next. Odd shots have a tilted phone that runs into the following
// shot; even shots are UI cards lifted out of the capture and enlarged over it. Headlines and
// fonts come from compose.ts.
//
//   cd aso && bun compose-pro.ts [ios-iphone|android-phone ...]   (default: both)
//
// Reads  screenshots/raw/<target>/<lang>/<shot>.png
// Writes screenshots/final/<target>/<lang>/NN-<shot>.png
// Card boxes are in capture pixels; layout positions are in design pixels (each shot 1320 wide).

import { chromium } from "playwright";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { COPY, FONTS, family } from "./compose";

const ROOT = import.meta.dir;
const W = 1320; // one shot, design pixels

type Box = [x: number, y: number, w: number, h: number];
type Img = Record<string, string>; // shot -> data URL

/** Drawing helpers bound to a capture size and phone frame. */
const kit = (cw: number, ch: number, android: boolean) => ({
  /** A piece of a capture as a floating card at strip position (x, y), `scale`x its capture size. */
  card: (
    img: string,
    [bx, by, w, h]: Box,
    scale: number,
    x: number,
    y: number,
    deg: number,
    radius = 44,
  ) =>
    `<div class="card" style="left:${x}px;top:${y}px;width:${w * scale}px;height:${h * scale}px;
      border-radius:${radius}px;transform:rotate(${deg}deg);background-image:url(${img});
      background-size:${cw * scale}px auto;background-position:${-bx * scale}px ${-by * scale}px"></div>`,
  /** Phone showing the whole capture; `width` is the outer frame width. */
  phone: (img: string, x: number, y: number, deg: number, width = 1000) => {
    const bezel = width * (android ? 0.03 : 0.035);
    const screenW = width - bezel * 2;
    const camera = android
      ? `<div class="island" style="width:${screenW * 0.04}px;height:${screenW * 0.04}px;top:${screenW * 0.025}px"></div>`
      : `<div class="island" style="width:${screenW * 0.3}px;height:${screenW * 0.085}px;top:${screenW * 0.03}px"></div>`;
    return `<div class="phone" style="left:${x}px;top:${y}px;width:${width}px;padding:${bezel}px;
      border-radius:${width * (android ? 0.11 : 0.16)}px;transform:rotate(${deg}deg)">
      <div class="screen" style="border-radius:${width * (android ? 0.085 : 0.13)}px;height:${(screenW * ch) / cw}px;
        background-image:url(${img})">${camera}</div></div>`;
  },
});
type Kit = ReturnType<typeof kit>;
type Shot = (k: Kit, img: Img, o: number, lang: string) => string;

// x positions are relative to each shot's left edge (shot i starts at i * W).
// Vietnamese adds a Hán Việt line: the writing canvas sits lower, the readings card has a third row.
// Spanish/Portuguese Home on iPhone: the Start button wraps to two lines, so everything below it is lower.
const IPHONE: Record<string, Shot> = {
  writing: ({ card, phone }, { writing: im }, o, lang) => {
    const vi = lang === "vi";
    return (
      phone(im, o + 720, 900, 8) + // runs into "home"
      card(im, [211, vi ? 761 : 681, 899, 897], 0.95, o + 60, 1100, -4) +
      card(im, [190, vi ? 1705 : 1625, 940, 135], 0.95, o + 90, 2050, -2, 36)
    );
  },
  home: ({ card }, { home: im }, o, lang) => {
    const d = lang === "es" || lang === "pt" ? 74 : 0;
    return (
      card(im, [49, 234, 1222, 746], 0.88, o + 170, 880, 3) +
      card(im, [73, 985, 1173, 529 + d], 0.88, o + 200, 1580, -2) +
      card(
        im,
        [49, 1700 + d, 1222, 262],
        0.88,
        o + 150,
        2140 + d * 0.88,
        2,
        36,
      ) +
      card(
        im,
        [49, 2150 + d, 1222, 245],
        0.88,
        o + 190,
        2470 + d * 0.88,
        -1,
        36,
      ) // first deck row
    );
  },
  listening: ({ card, phone }, { listening: im }, o) =>
    phone(im, o + 560, 960, 7) + // runs into "deck"
    card(im, [445, 501, 430, 534], 1.2, o + 70, 900, -5) +
    card(im, [60, 1304, 1200, 546], 0.88, o + 40, 1650, -2) +
    card(im, [60, 1892, 1200, 176], 0.88, o + 80, 2200, 1, 36),
  deck: ({ card }, { deck: im }, o) =>
    card(im, [49, 579, 1222, 323], 0.9, o + 160, 880, -2) +
    card(im, [49, 1071, 594, 543], 0.9, o + 180, 1260, -4) +
    card(im, [677, 1071, 594, 543], 0.9, o + 720, 1300, 3) +
    card(im, [49, 1645, 594, 543], 0.9, o + 200, 1820, 2) +
    card(im, [677, 1645, 594, 543], 0.9, o + 740, 1870, -3) +
    card(im, [49, 2627, 1222, 167], 0.85, o + 170, 2420, -1, 36),
  kanji: ({ card, phone }, { kanji: im }, o, lang) => {
    const vi = lang === "vi";
    return (
      phone(im, o + 600, 940, 6) + // runs into "kana"
      card(im, [50, 395, 501, 512], 1.15, o + 70, 860, -5) +
      card(
        im,
        [50, 948, 1221, vi ? 600 : 412],
        0.82,
        o + 50,
        vi ? 1470 : 1530,
        2,
      ) +
      card(
        im,
        [50, vi ? 1592 : 1405, 1221, 700],
        0.78,
        o + 80,
        vi ? 2010 : 1960,
        -2,
      )
    );
  },
  kana: ({ card }, { kana: im }, o) =>
    card(im, [211, 561, 897, 897], 1.08, o + 250, 880, 4) +
    card(im, [190, 1490, 940, 146], 0.95, o + 230, 1990, -2, 36) +
    card(im, [49, 1877, 1222, 176], 0.85, o + 200, 2280, 2, 36),
};

// Google Play phone: 9:16, so the content area is shorter than on iPhone
const ANDROID: Record<string, Shot> = {
  writing: ({ card, phone }, { writing: im }, o, lang) => {
    const d = lang === "vi" ? VI_SHIFT : 0;
    return (
      phone(im, o + 700, 740, 8, 900) + // runs into "home"
      card(im, [148, 496 + d, 784, 784], 1.05, o + 60, 840, -4) +
      card(im, [140, 1325 + d, 800, 110], 1.1, o + 80, 1760, -2, 36)
    );
  },
  home: ({ card }, { home: im }, o, lang) => {
    const d = lang === "es" || lang === "pt" ? ES_SHIFT : 0;
    return (
      card(im, [44, 104, 992, 636], 1.0, o + 170, 700, 3) +
      card(im, [64, 760, 952, 464 + d], 1.0, o + 200, 1360, -2) +
      card(im, [44, 1396 + d, 992, 224], 1.0, o + 150, 1880 + d, 2, 36)
    );
  },
  listening: ({ card, phone }, { listening: im }, o) =>
    phone(im, o + 580, 780, 7, 900) + // runs into "deck"
    card(im, [360, 340, 360, 460], 1.3, o + 70, 700, -5) +
    card(im, [52, 1040, 976, 480], 1.0, o + 40, 1380, -2) +
    card(im, [52, 1552, 976, 164], 1.0, o + 80, 1920, 1, 36),
  deck: ({ card }, { deck: im }, o) =>
    card(im, [44, 410, 992, 284], 1.0, o + 160, 690, -2) +
    card(im, [44, 840, 480, 456], 1.05, o + 180, 1030, -4) +
    card(im, [554, 840, 482, 456], 1.05, o + 720, 1070, 3) +
    card(im, [44, 1320, 480, 456], 1.05, o + 200, 1560, 2) +
    card(im, [554, 1320, 482, 456], 1.05, o + 740, 1600, -3) +
    card(im, [44, 2186, 992, 150], 1.0, o + 170, 2130, -1, 36),
  kanji: ({ card, phone }, { kanji: im }, o, lang) => {
    const d = lang === "vi" ? VI_READING : 0;
    return (
      phone(im, o + 620, 760, 6, 900) + // runs into "kana"
      card(im, [44, 254, 438, 440], 1.25, o + 70, 690, -5) +
      card(im, [44, 736, 992, 354 + d], 0.95, o + 50, 1290, 2) +
      card(im, [44, 1132 + d, 992, 700], 0.9, o + 80, 1660 + d * 0.95, -2)
    );
  },
  kana: ({ card }, { kana: im }, o) =>
    card(im, [146, 380, 786, 786], 1.25, o + 230, 690, 4) +
    card(im, [146, 1210, 786, 100], 1.2, o + 230, 1740, -2, 36) +
    card(im, [42, 1530, 996, 166], 1.0, o + 200, 1960, 2, 36),
};
// Android language shifts in capture pixels (measured from the captures)
const VI_SHIFT = 58; // writing: Hán Việt line above the canvas
const VI_READING = 150; // kanji: Hán Việt row in the readings card
const ES_SHIFT = 62; // home: Start button wraps to two lines in es/pt

interface Target {
  cw: number; // capture size
  ch: number;
  h: number; // shot height in design pixels
  out: number; // output width (design is W wide)
  headTop: number;
  title: number;
  sub: number;
  android: boolean;
  shots: Record<string, Shot>;
}
const TARGETS: Record<string, Target> = {
  "ios-iphone": {
    cw: 1320,
    ch: 2868,
    h: 2868,
    out: 1320,
    headTop: 230,
    title: 128,
    sub: 54,
    android: false,
    shots: IPHONE,
  },
  "android-phone": {
    cw: 1080,
    ch: 2400,
    h: (W * 16) / 9,
    out: 1080,
    headTop: 150,
    title: 116,
    sub: 50,
    android: true,
    shots: ANDROID,
  },
};

const strip = (
  t: Target,
  lang: string,
  heads: [string, string][],
  body: string,
) => `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><style>
${FONTS}
* { margin: 0; box-sizing: border-box; }
body { width: ${W * 6}px; height: ${t.h}px; overflow: hidden; position: relative; color: #23281F;
  font-family: ${family(lang)};
  background:
    radial-gradient(1100px 800px at 12% 20%, rgba(198,230,168,.8), transparent 70%),
    radial-gradient(1200px 900px at 30% 85%, rgba(255,236,200,.75), transparent 70%),
    radial-gradient(1100px 800px at 50% 25%, rgba(190,225,160,.75), transparent 70%),
    radial-gradient(1200px 900px at 68% 80%, rgba(255,236,200,.7), transparent 70%),
    radial-gradient(1100px 800px at 88% 22%, rgba(198,230,168,.8), transparent 70%),
    radial-gradient(1000px 900px at 98% 90%, rgba(180,220,150,.7), transparent 70%),
    linear-gradient(180deg, #F8FAF2 0%, #EEF5E4 100%); }
.head { position: absolute; top: ${t.headTop}px; width: ${W}px; text-align: center; padding: 0 90px; z-index: 3; }
h1 { font-weight: ${lang === "ja" ? 600 : 800}; font-size: ${t.title}px; line-height: 1.04; letter-spacing: -0.025em;
  text-wrap: balance; word-break: auto-phrase; }
p { margin-top: ${t.sub * 0.63}px; font-weight: 700; font-size: ${t.sub}px; line-height: 1.25; color: #56604C;
  text-wrap: balance; word-break: auto-phrase; }
.phone { position: absolute; z-index: 1; background: linear-gradient(145deg, #3A3F36, #121410 60%, #2B2F27);
  box-shadow: 0 0 0 4px #4B5045 inset, 0 60px 120px rgba(40,60,25,.35), 0 20px 40px rgba(40,60,25,.2); }
.screen { position: relative; overflow: hidden; background-size: 100% auto; background-color: #F7F8F1; }
.island { position: absolute; left: 50%; transform: translateX(-50%); background: #000; border-radius: 999px; }
.card { position: absolute; z-index: 2; background-repeat: no-repeat; background-color: #F7F8F1;
  box-shadow: 0 50px 100px rgba(40,60,25,.28), 0 12px 30px rgba(40,60,25,.16); }
</style></head><body>
${heads.map(([title, sub], i) => `<div class="head" style="left:${i * W}px"><h1>${title}</h1><p>${sub}</p></div>`).join("")}
${body}</body></html>`;

const requested = process.argv.slice(2);
const browser = await chromium.launch();
for (const name of requested.length ? requested : Object.keys(TARGETS)) {
  const t = TARGETS[name];
  if (!t) throw new Error(`Unknown target "${name}"`);
  const k = kit(t.cw, t.ch, t.android);
  const scale = t.out / W;
  const tab = await browser.newPage({
    viewport: { width: W * 6, height: Math.round(t.h) },
    deviceScaleFactor: scale,
  });
  for (const [lang, shots] of Object.entries(COPY)) {
    const img: Img = {};
    for (const [shot] of shots) {
      const src = join(ROOT, "screenshots/raw", name, lang, `${shot}.png`);
      if (!existsSync(src)) throw new Error(`missing ${relative(ROOT, src)}`);
      img[shot] =
        `data:image/png;base64,${readFileSync(src).toString("base64")}`;
    }
    const body = shots
      .map(([shot], i) => t.shots[shot](k, img, i * W, lang))
      .join("");
    await tab.setContent(
      strip(
        t,
        lang,
        shots.map(([, title, sub]) => [title, sub]),
        body,
      ),
      { waitUntil: "load" },
    );
    const out = join(ROOT, "screenshots/final", name, lang);
    mkdirSync(out, { recursive: true });
    for (const [i, [shot]] of shots.entries()) {
      const file = join(out, `${String(i + 1).padStart(2, "0")}-${shot}.png`);
      await tab.screenshot({
        path: file,
        clip: { x: i * W, y: 0, width: W, height: Math.round(t.h) },
      });
      console.log(relative(ROOT, file));
    }
  }
  await tab.close();
}
await browser.close();
