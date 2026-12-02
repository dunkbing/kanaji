// Frames raw demo captures into store screenshots with localized headlines.
// Adapted from San Vocab's compose.js (headless Chromium via Playwright).
//
//   cd store && bun compose.ts [target...]      (targets: ios-iphone ios-ipad android-phone
//                                                android-tablet feature-graphic; default: all)
//
// Reads  screenshots/raw/<source>/<lang>/<shot>.png
// Writes screenshots/final/<target>/<lang>/NN-<shot>.png
// en-GB reuses the en finals (same English UI).

import { chromium } from "playwright";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = import.meta.dir;

type Shot = [shot: string, title: string, sub: string];

// One benefit per frame, in store order; headlines follow aso/keywords.md.
const COPY: Record<string, Shot[]> = {
  en: [
    ["writing", "Write kanji, stroke by stroke", "Every stroke checked for order, direction and shape"],
    ["kana", "Learn kana from zero", "Hiragana & katakana with instant feedback"],
    ["deck", "JLPT N5 to N1 decks", "2,211 kanji by level, plus school-grade kanji"],
    ["home", "Review at the right moment", "FSRS spaced repetition, streaks and daily goals"],
    ["kanji", "Everything about every kanji", "Readings, meanings, radicals and stroke animation"],
    ["radical", "Explore 225 radicals", "Browse by stroke count across 6,000+ characters"],
  ],
  vi: [
    ["writing", "Luyện viết kanji từng nét", "Chấm thứ tự nét, hướng viết và hình dạng"],
    ["kana", "Kana cho người mới bắt đầu", "Hiragana & katakana, chấm ngay từng nét"],
    ["deck", "Bộ kanji JLPT N5 đến N1", "2.211 hán tự theo cấp độ và theo lớp"],
    ["home", "Ôn đúng lúc sắp quên", "Lặp lại ngắt quãng FSRS, chuỗi ngày học và mục tiêu"],
    ["kanji", "Tra cứu hán tự đầy đủ", "Âm Hán Việt, nghĩa tiếng Việt, on/kun và thứ tự nét"],
    ["radical", "Khám phá 225 bộ thủ", "Duyệt theo số nét, hơn 6.000 chữ"],
  ],
  ja: [
    ["writing", "一画ずつ、書き順を判定", "向き・位置・形を画ごとにチェック"],
    ["kana", "ひらがな・カタカナから", "書いてすぐ判定、覚え具合を記録"],
    ["deck", "JLPT N5〜N1に対応", "レベル別の漢字2,211字と教育漢字"],
    ["home", "忘れる前に、ちょうどよく復習", "間隔反復FSRS・連続学習日数・1日の目標"],
    ["kanji", "漢字の情報をひと目で", "音訓・意味・部首・書き順アニメーション"],
    ["radical", "225の部首から探す", "画数で一覧、6,000字以上を収録"],
  ],
  es: [
    ["writing", "Escribe kanji trazo a trazo", "Cada trazo se revisa: orden, dirección y forma"],
    ["kana", "Aprende kana desde cero", "Hiragana y katakana con corrección al instante"],
    ["deck", "Mazos del JLPT N5 al N1", "2.211 kanji por nivel, más los kanji escolares"],
    ["home", "Repasa en el momento justo", "Repetición espaciada FSRS, rachas y metas diarias"],
    ["kanji", "Todo sobre cada kanji", "Lecturas, significados en español, radicales y trazos"],
    ["radical", "Explora 225 radicales", "Por número de trazos, más de 6.000 caracteres"],
  ],
  pt: [
    ["writing", "Escreva kanji traço a traço", "Cada traço é corrigido: ordem, direção e forma"],
    ["kana", "Aprenda kana do zero", "Hiragana e katakana com correção na hora"],
    ["deck", "Baralhos do JLPT N5 ao N1", "2.211 kanji por nível, mais os kanji escolares"],
    ["home", "Revise na hora certa", "Repetição espaçada FSRS, sequências e metas diárias"],
    ["kanji", "Tudo sobre cada kanji", "Leituras, significados em português, radicais e traços"],
    ["radical", "Explore 225 radicais", "Por número de traços, mais de 6.000 caracteres"],
  ],
};

interface Target {
  source: string; // raw capture folder
  w: number;
  h: number;
  copyTop: number;
  title: number; // px
  sub: number;
  deviceWidth: number; // px of the framed screenshot
  bezel: number;
  radius: number; // outer corner radius
}

const TARGETS: Record<string, Target> = {
  // App Store iPhone 6.9" (required)
  "ios-iphone": { source: "ios-iphone", w: 1320, h: 2868, copyTop: 190, title: 112, sub: 52, deviceWidth: 1010, bezel: 26, radius: 150 },
  // App Store iPad 13" (required: supportsTablet)
  "ios-ipad": { source: "ios-ipad", w: 2064, h: 2752, copyTop: 170, title: 124, sub: 58, deviceWidth: 1500, bezel: 34, radius: 90 },
  // Google Play phone, 9:16
  "android-phone": { source: "android-phone", w: 1080, h: 1920, copyTop: 110, title: 76, sub: 38, deviceWidth: 700, bezel: 18, radius: 70 },
  // Google Play tablet, 9:16
  "android-tablet": { source: "android-tablet", w: 1440, h: 2560, copyTop: 150, title: 96, sub: 46, deviceWidth: 1040, bezel: 24, radius: 60 },
};

// Faint kanji watermark, fixed positions so every frame matches.
const WATERMARK = ["書", "漢", "字", "あ", "学"];

const html = (t: Target, lang: string, img: string, title: string, sub: string) => `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><style>
* { margin: 0; box-sizing: border-box; }
body { width: ${t.w}px; height: ${t.h}px; overflow: hidden; position: relative;
  font-family: -apple-system, "SF Pro Display", "Hiragino Sans", system-ui, sans-serif;
  background: linear-gradient(165deg, #5A8F68 0%, #4A7C59 45%, #2E5A3A 100%); }
.wm { position: absolute; color: rgba(255,255,255,.07); font-family: "Hiragino Mincho ProN", serif;
  font-weight: 600; line-height: 1; user-select: none; }
.stack { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
  padding: ${t.copyTop}px 7% 0; }
.copy { text-align: center; color: #fff; }
h1 { font-size: ${t.title}px; font-weight: 800; letter-spacing: -0.02em; line-height: 1.08;
  text-wrap: balance; word-break: auto-phrase; /* no mid-word breaks in Japanese */ }
p { margin-top: ${Math.round(t.sub * 0.6)}px; font-size: ${t.sub}px; font-weight: 500; line-height: 1.3;
  color: #F3EFE7; opacity: .92; text-wrap: balance; word-break: auto-phrase; }
.device { flex: none; margin-top: ${Math.round(t.title * 0.9)}px; width: ${t.deviceWidth}px; padding: ${t.bezel}px; border-radius: ${t.radius}px; background: #141a16;
  box-shadow: 0 ${t.w * 0.04}px ${t.w * 0.08}px rgba(10,30,18,.45), inset 0 0 0 ${Math.max(3, t.bezel / 7)}px #2d3a31; }
.device img { display: block; width: 100%; border-radius: ${t.radius - t.bezel}px; }
</style></head><body>
<div class="wm" style="font-size:${t.w * 0.55}px; right:-${t.w * 0.12}px; top:${t.h * 0.02}px">${WATERMARK[0]}</div>
<div class="wm" style="font-size:${t.w * 0.4}px; left:-${t.w * 0.1}px; top:${t.h * 0.42}px">${WATERMARK[1]}</div>
<div class="wm" style="font-size:${t.w * 0.35}px; right:-${t.w * 0.06}px; bottom:-${t.h * 0.04}px">${WATERMARK[4]}</div>
<div class="stack">
  <div class="copy"><h1>${title}</h1><p>${sub}</p></div>
  <div class="device"><img src="data:image/png;base64,${img}"></div>
</div>
</body></html>`;

// Google Play feature graphic (1024x500): icon + wordmark + tagline, centred
// because some placements crop the edges. No device frame.
const FEATURE: Record<string, string> = {
  en: "Write kanji & kana, stroke by stroke",
  vi: "Luyện viết kanji & kana từng nét",
  ja: "漢字とかなを、<br>一画ずつ書いて覚える",
  es: "Escribe kanji y kana, trazo a trazo",
  pt: "Escreva kanji e kana, traço a traço",
};

const featureHtml = (lang: string, icon: string, tagline: string) => `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><style>
* { margin: 0; box-sizing: border-box; }
body { width: 1024px; height: 500px; overflow: hidden; position: relative; display: flex;
  align-items: center; justify-content: center; gap: 44px;
  font-family: -apple-system, "SF Pro Display", "Hiragino Sans", system-ui, sans-serif;
  background: linear-gradient(135deg, #5A8F68 0%, #4A7C59 50%, #2E5A3A 100%); color: #fff; }
.wm { position: absolute; color: rgba(255,255,255,.07); font-family: "Hiragino Mincho ProN", serif;
  font-weight: 600; line-height: 1; }
img { width: 190px; height: 190px; border-radius: 44px; box-shadow: 0 18px 40px rgba(10,30,18,.35); }
h1 { font-size: 92px; font-weight: 800; letter-spacing: -0.02em; line-height: 1; }
p { margin-top: 18px; font-size: 34px; font-weight: 600; color: #F3EFE7; max-width: 560px;
  line-height: 1.25; word-break: auto-phrase; text-wrap: balance; }
</style></head><body>
<div class="wm" style="font-size:420px; right:-60px; top:-40px">書</div>
<div class="wm" style="font-size:300px; left:-50px; bottom:-90px">字</div>
<img src="data:image/png;base64,${icon}">
<div><h1>Kanaji</h1><p>${tagline}</p></div>
</body></html>`;

const renderFeatureGraphics = async () => {
  const icon = readFileSync(join(ROOT, "../assets/images/icon.png")).toString("base64");
  const page = await browser.newPage({ viewport: { width: 1024, height: 500 } });
  for (const [lang, tagline] of Object.entries(FEATURE)) {
    const out = join(ROOT, "feature-graphic");
    mkdirSync(out, { recursive: true });
    await page.setContent(featureHtml(lang, icon, tagline), { waitUntil: "load" });
    const file = join(out, `${lang}.png`);
    await page.screenshot({ path: file });
    console.log(relative(ROOT, file));
  }
  await page.close();
};

const requested = process.argv.slice(2);
const targets = requested.length ? requested : [...Object.keys(TARGETS), "feature-graphic"];

const browser = await chromium.launch();
for (const name of targets) {
  if (name === "feature-graphic") {
    await renderFeatureGraphics();
    continue;
  }
  const t = TARGETS[name];
  if (!t) throw new Error(`Unknown target "${name}"`);
  const page = await browser.newPage({ viewport: { width: t.w, height: t.h } });
  for (const [lang, shots] of Object.entries(COPY)) {
    const rawDir = join(ROOT, "screenshots/raw", t.source, lang);
    if (!existsSync(rawDir)) continue;
    const out = join(ROOT, "screenshots/final", name, lang);
    mkdirSync(out, { recursive: true });
    for (const [i, [shot, title, sub]] of shots.entries()) {
      const src = join(rawDir, `${shot}.png`);
      if (!existsSync(src)) {
        console.warn(`missing ${relative(ROOT, src)}`);
        continue;
      }
      const img = readFileSync(src).toString("base64");
      await page.setContent(html(t, lang, img, title, sub), { waitUntil: "load" });
      const file = join(out, `${String(i + 1).padStart(2, "0")}-${shot}.png`);
      await page.screenshot({ path: file });
      console.log(relative(ROOT, file));
    }
  }
  await page.close();
}
await browser.close();
