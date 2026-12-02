// Google Ads image creatives from real Android app screens (demo mode captures in
// aso/screenshots/raw/android-phone/en). Crops leave out the status bar, the
// back/close bar and the bottom nav, so nothing reads as device or fake UI.
//
//   cd aso && bun ads/make-images.ts    -> ads/<theme>-<w>x<h>.jpg
import { chromium } from "playwright";
import { join } from "node:path";

const ROOT = join(import.meta.dir, "..");
const RAW = join(ROOT, "screenshots/raw/android-phone/en"); // 1080x2400

type Crop = { shot: string; y: number; h: number; x?: number; w?: number };
const THEMES: { name: string; title: string; crops: Crop[] }[] = [
  { name: "stroke-feedback", title: "Every stroke checked as you write", crops: [{ shot: "writing", y: 190, h: 1230 }] },
  {
    name: "kanji-details",
    title: "Everything about every kanji",
    crops: [
      { shot: "kanji", y: 235, h: 690 }, // kanji + stroke order
      { shot: "kanji", y: 1150, h: 660 }, // meanings + readings
    ],
  },
  {
    name: "srs-review",
    title: "Review right before you forget",
    crops: [
      { shot: "home", y: 320, h: 530, x: 40, w: 1000 }, // today's progress
      { shot: "kana", y: 1470, h: 200 }, // FSRS intervals
    ],
  },
];
const SIZES = [
  [1200, 628],
  [1200, 1200],
  [628, 1200],
] as const;

const crop = (c: Crop): string => {
  const p = Bun.spawnSync(
    ["ffmpeg", "-loglevel", "error", "-i", join(RAW, `${c.shot}.png`),
      "-vf", `crop=${c.w ?? 1080}:${c.h}:${c.x ?? 0}:${c.y}`, "-f", "image2pipe", "-vcodec", "png", "-"],
    { stderr: "pipe" },
  );
  if (p.exitCode !== 0) throw new Error(p.stderr.toString());
  return p.stdout.toString("base64");
};

const html = (w: number, h: number, title: string, imgs: string[]) => {
  const landscape = w > h;
  const s = Math.min(w, h) / 628; // scale fonts/padding from the smallest side
  return `<!doctype html><html><head><meta charset="utf-8"><style>
* { margin: 0; box-sizing: border-box; }
body { width: ${w}px; height: ${h}px; overflow: hidden; display: flex;
  flex-direction: ${landscape ? "row" : "column"}; align-items: center; justify-content: center;
  gap: ${32 * s}px; padding: ${36 * s}px;
  font-family: -apple-system, "SF Pro Display", system-ui, sans-serif;
  background: linear-gradient(160deg, #5A8F68 0%, #4A7C59 50%, #2E5A3A 100%); }
h1 { color: #fff; font-weight: 800; letter-spacing: -0.02em; line-height: 1.1; text-wrap: balance;
  font-size: ${(landscape ? 54 : 50) * s}px; ${landscape ? `flex: 0 0 ${w * 0.36}px;` : "text-align: center;"} }
.card { background: #F7F4EC; border-radius: ${22 * s}px; padding: ${14 * s}px; display: flex;
  flex-direction: column; justify-content: center; overflow: hidden; gap: ${10 * s}px; box-shadow: 0 ${12 * s}px ${36 * s}px rgba(10,30,18,.4);
  min-height: 0; ${landscape ? `height: ${h - 72 * s}px;` : `width: 100%; flex: 0 1 auto;`} }
.card img { display: block; min-height: 0; flex: 0 1 auto; width: 100%; height: auto; object-fit: contain; }
</style></head><body><h1>${title}</h1>
<div class="card">${imgs.map((b) => `<img src="data:image/png;base64,${b}">`).join("")}</div></body></html>`;
};

const browser = await chromium.launch();
const page = await browser.newPage();
for (const t of THEMES) {
  const imgs = t.crops.map(crop);
  for (const [w, h] of SIZES) {
    await page.setViewportSize({ width: w, height: h });
    await page.setContent(html(w, h, t.title, imgs), { waitUntil: "load" });
    const file = join(import.meta.dir, `${t.name}-${w}x${h}.jpg`);
    await page.screenshot({ path: file, type: "jpeg", quality: 85 });
    console.log(file.slice(ROOT.length + 1));
  }
}
await browser.close();
