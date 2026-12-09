// Google Ads video creatives from Android screen recordings of the demo mode
// (adb shell screenrecord, 1080x2400). Each clip: a cropped app screen (no status
// bar, close/back bar or bottom nav) on the brand background with one headline,
// then a 2 s end card. Silent.
//
//   cd aso && bun ads/make-videos.ts <recordings-dir>   (needs write-sho.mp4, search-gaku.mp4)
//   -> ads/<name>.mp4
import { chromium } from "playwright";
import { join } from "node:path";

const REC = process.argv[2];
if (!REC) throw new Error("usage: bun ads/make-videos.ts <recordings-dir>");
const OUT = import.meta.dir;
const ICON = join(OUT, "../../assets/images/icon.png");
const CREAM = "#F7F6EF"; // app background, sampled from the recording
const END = 2; // end card seconds

type Clip = {
  name: string;
  src: string;
  title: string;
  W: number;
  H: number;
  crop: { y: number; h: number }; // full width (1080)
  segments: [number, number][]; // seconds kept from the recording
};
const writing = {
  src: "write-sho.mp4",
  crop: { y: 170, h: 1650 },
  segments: [[1.5, 17]] as [number, number][],
};
const CLIPS: Clip[] = [
  {
    name: "stroke-feedback-9x16",
    title: "Write kanji.<br>Every stroke checked.",
    W: 1080,
    H: 1920,
    ...writing,
  },
  {
    name: "stroke-feedback-16x9",
    title: "Write kanji.<br>Every stroke checked.",
    W: 1920,
    H: 1080,
    ...writing,
  },
  {
    name: "draw-to-search-9x16",
    src: "search-gaku.mp4",
    title: "Draw a kanji<br>to look it up",
    W: 1080,
    H: 1920,
    crop: { y: 420, h: 1440 },
    segments: [
      [1.5, 14.1],
      [18, 27],
    ],
  },
];

// Where the video sits: below the headline (portrait) or right of it (landscape).
const layout = (c: Clip) => {
  const pad = 24;
  const portrait = c.H > c.W;
  const box = portrait
    ? { w: c.W - 120, h: c.H - 440 }
    : { w: c.W * 0.45, h: c.H - 120 };
  const s = Math.min(box.w / 1080, box.h / c.crop.h);
  const vw = Math.round((1080 * s) / 2) * 2,
    vh = Math.round((c.crop.h * s) / 2) * 2;
  const cw = vw + 2 * pad,
    ch = vh + 2 * pad;
  const cx = portrait ? (c.W - cw) / 2 : c.W - 90 - cw;
  const cy = portrait ? 400 + (c.H - 400 - 50 - ch) / 2 : (c.H - ch) / 2;
  return {
    portrait,
    vw,
    vh,
    cw,
    ch,
    cx: Math.round(cx),
    cy: Math.round(cy),
    pad,
  };
};

const page = await (await chromium.launch()).newPage();
const shot = async (w: number, h: number, body: string, file: string) => {
  await page.setViewportSize({ width: w, height: h });
  await page.setContent(
    `<!doctype html><html><head><meta charset="utf-8"><style>
* { margin: 0; box-sizing: border-box; }
body { width: ${w}px; height: ${h}px; overflow: hidden; position: relative; color: #fff;
  font-family: -apple-system, "SF Pro Display", system-ui, sans-serif;
  background: linear-gradient(160deg, #5A8F68 0%, #4A7C59 50%, #2E5A3A 100%); }
h1 { font-weight: 800; letter-spacing: -0.02em; line-height: 1.08; }
</style></head><body>${body}</body></html>`,
    { waitUntil: "load" },
  );
  await page.screenshot({ path: file });
};
const icon = (await Bun.file(ICON).bytes()).toBase64();
const tmp = (n: string) => join(REC, n);

for (const c of CLIPS) {
  const L = layout(c);
  const title = L.portrait
    ? `<h1 style="position:absolute; top:130px; width:100%; text-align:center; font-size:88px">${c.title}</h1>`
    : `<h1 style="position:absolute; left:110px; top:50%; transform:translateY(-50%); width:${c.W - L.cw - 300}px; font-size:96px">${c.title}</h1>`;
  await shot(
    c.W,
    c.H,
    `${title}<div style="position:absolute; left:${L.cx}px; top:${L.cy}px; width:${L.cw}px; height:${L.ch}px;
    border-radius:36px; background:${CREAM}; box-shadow:0 30px 80px rgba(10,30,18,.45)"></div>`,
    tmp(`${c.name}-bg.png`),
  );
  await shot(
    c.W,
    c.H,
    `<div style="position:absolute; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center; gap:40px">
    <img src="data:image/png;base64,${icon}" style="width:${L.portrait ? 300 : 260}px; border-radius:22%; box-shadow:0 24px 60px rgba(10,30,18,.4)">
    <h1 style="font-size:${L.portrait ? 120 : 110}px">Kanaji</h1>
    <p style="font-size:${L.portrait ? 52 : 48}px; font-weight:600; color:#F3EFE7">Write kanji &amp; kana, stroke by stroke</p></div>`,
    tmp(`${c.name}-end.png`),
  );

  const segs = c.segments
    .map(
      ([a, b], i) =>
        `[0:v]trim=${a}:${b},setpts=PTS-STARTPTS,crop=1080:${c.crop.h}:0:${c.crop.y},scale=${L.vw}:${L.vh},fps=30[s${i}]`,
    )
    .join(";");
  const cat =
    c.segments.map((_, i) => `[s${i}]`).join("") +
    `concat=n=${c.segments.length}:v=1:a=0[v]`;
  const length = c.segments.reduce((t, [a, b]) => t + b - a, 0);
  const filter =
    `${segs};${cat};[1:v][v]overlay=${L.cx + L.pad}:${L.cy + L.pad}:shortest=1,format=yuv420p[main];` +
    `[2:v]format=yuv420p[end];[main][end]xfade=transition=fade:duration=0.5:offset=${(length - 0.5).toFixed(2)}[out]`;
  const out = join(OUT, `${c.name}.mp4`);
  const p = Bun.spawnSync(
    [
      "nice",
      "-n",
      "10",
      "ffmpeg",
      "-loglevel",
      "error",
      "-y",
      "-i",
      join(REC, c.src),
      "-loop",
      "1",
      "-framerate",
      "30",
      "-i",
      tmp(`${c.name}-bg.png`),
      "-loop",
      "1",
      "-framerate",
      "30",
      "-t",
      String(END + 0.5),
      "-i",
      tmp(`${c.name}-end.png`),
      "-filter_complex",
      filter,
      "-map",
      "[out]",
      "-c:v",
      "libx264",
      "-preset",
      "slow",
      "-crf",
      "24",
      "-r",
      "30",
      "-movflags",
      "+faststart",
      out,
    ],
    { stderr: "pipe" },
  );
  if (p.exitCode !== 0) throw new Error(`${c.name}: ${p.stderr.toString()}`);
  console.log(`ads/${c.name}.mp4`);
}
await page.context().browser()?.close();
