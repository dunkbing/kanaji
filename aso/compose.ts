// Frames raw demo captures into store screenshots with localized headlines.
// Adapted from San Vocab's compose.js (headless Chromium via Playwright).
//
//   cd aso && bun compose.ts [target...]      (targets:
//                                                feature-graphic; default: all)
//
// Reads  screenshots/raw/<source>/<lang>/<shot>.png
// Writes screenshots/final/<target>/<lang>/NN-<shot>.png
// en-GB reuses the en finals (same English UI).

import { chromium, type Browser } from "playwright";
import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";

const ROOT = import.meta.dir;

type Shot = [shot: string, title: string, sub: string];

// One benefit per frame, in store order; headlines follow aso/keywords.md.
export const COPY: Record<string, Shot[]> = {
  en: [
    [
      "writing",
      "Write kanji, stroke by stroke",
      "Every stroke checked for order, direction and shape",
    ],
    [
      "home",
      "Review at the right moment",
      "FSRS spaced repetition, streaks and daily goals",
    ],
    [
      "listening",
      "Train your ear",
      "Hear a word, pick the one you heard. Replay or slow it down",
    ],
    [
      "deck",
      "JLPT N5 to N1 decks",
      "2,211 kanji by level, plus school-grade kanji",
    ],
    [
      "kanji",
      "Everything about every kanji",
      "Readings, meanings, radicals and stroke animation",
    ],
    [
      "kana",
      "Learn kana from zero",
      "Hiragana & katakana with instant feedback",
    ],
  ],
  vi: [
    [
      "writing",
      "Luyện viết kanji từng nét",
      "Chấm thứ tự nét, hướng viết và hình dạng",
    ],
    [
      "home",
      "Ôn đúng lúc sắp quên",
      "Lặp lại ngắt quãng FSRS, chuỗi ngày học và mục tiêu",
    ],
    [
      "listening",
      "Luyện nghe từ vựng",
      "Nghe một từ, chọn đúng từ đã nghe. Nghe lại hoặc nghe chậm",
    ],
    ["deck", "Bộ kanji JLPT N5 đến N1", "2.211 hán tự theo cấp độ và theo lớp"],
    [
      "kanji",
      "Tra cứu hán tự đầy đủ",
      "Âm Hán Việt, nghĩa tiếng Việt, on/kun và thứ tự nét",
    ],
    [
      "kana",
      "Kana cho người mới bắt đầu",
      "Hiragana & katakana, chấm ngay từng nét",
    ],
  ],
  ja: [
    ["writing", "一画ずつ、書き順を判定", "向き・位置・形を画ごとにチェック"],
    [
      "home",
      "忘れる前に、ちょうどよく復習",
      "間隔反復FSRS・連続学習日数・1日の目標",
    ],
    [
      "listening",
      "耳で聞いて覚える",
      "音声を聞いて正しい言葉を選ぶ。ゆっくり再生も",
    ],
    ["deck", "JLPT N5〜N1に対応", "レベル別の漢字2,211字と教育漢字"],
    ["kanji", "漢字の情報をひと目で", "音訓・意味・部首・書き順アニメーション"],
    ["kana", "ひらがな・カタカナから", "書いてすぐ判定、覚え具合を記録"],
  ],
  es: [
    [
      "writing",
      "Escribe kanji trazo a trazo",
      "Cada trazo se revisa: orden, dirección y forma",
    ],
    [
      "home",
      "Repasa en el momento justo",
      "Repetición espaciada FSRS, rachas y metas diarias",
    ],
    [
      "listening",
      "Entrena el oído",
      "Escucha una palabra y elige la que oíste. Repite o más lento",
    ],
    [
      "deck",
      "Mazos del JLPT N5 al N1",
      "2.211 kanji por nivel, más los kanji escolares",
    ],
    [
      "kanji",
      "Todo sobre cada kanji",
      "Lecturas, significados en español, radicales y trazos",
    ],
    [
      "kana",
      "Aprende kana desde cero",
      "Hiragana y katakana con corrección al instante",
    ],
  ],
  pt: [
    [
      "writing",
      "Escreva kanji traço a traço",
      "Cada traço é corrigido: ordem, direção e forma",
    ],
    [
      "home",
      "Revise na hora certa",
      "Repetição espaçada FSRS, sequências e metas diárias",
    ],
    [
      "listening",
      "Treine o ouvido",
      "Ouça uma palavra e escolha a que ouviu. Repita ou mais devagar",
    ],
    [
      "deck",
      "Baralhos do JLPT N5 ao N1",
      "2.211 kanji por nível, mais os kanji escolares",
    ],
    [
      "kanji",
      "Tudo sobre cada kanji",
      "Leituras, significados em português, radicais e traços",
    ],
    [
      "kana",
      "Aprenda kana do zero",
      "Hiragana e katakana com correção na hora",
    ],
  ],
  "zh-Hans": [
    ["writing", "一笔一画，练写汉字", "逐笔检查笔顺、方向和字形"],
    ["home", "快忘记时，及时复习", "FSRS 间隔重复、连续打卡和每日目标"],
    ["listening", "练好听力", "听一个单词，选出你听到的那个。可重播或放慢"],
    ["deck", "JLPT N5 到 N1 卡组", "按级别分的 2,211 个汉字，外加日本小学汉字"],
    ["kanji", "每个汉字的完整信息", "音读训读、中文释义、部首和笔顺动画"],
    ["kana", "从零学五十音", "平假名和片假名，写完立即判定"],
  ],
  "zh-Hant": [
    ["writing", "一筆一畫，練寫漢字", "逐筆檢查筆順、方向和字形"],
    ["home", "快忘記時，及時複習", "FSRS 間隔重複、連續打卡和每日目標"],
    ["listening", "練好聽力", "聽一個單字，選出你聽到的那個。可重播或放慢"],
    [
      "deck",
      "JLPT N5 到 N1 牌組",
      "依級別分類的 2,211 個漢字，外加日本小學漢字",
    ],
    ["kanji", "每個漢字的完整資訊", "音讀訓讀、中文釋義、部首和筆順動畫"],
    ["kana", "從零學五十音", "平假名和片假名，寫完立即判定"],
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
  lines: number; // title and subtitle lines reserved, so every phone sits at the same height
}

const TARGETS: Record<string, Target> = {};

// App fonts, embedded so headless Chromium renders them (Klee One for Japanese)
const font = (family: string, weight: number, file: string) =>
  `@font-face { font-family: "${family}"; font-weight: ${weight}; src: url(data:font/ttf;base64,${readFileSync(
    join(ROOT, "../node_modules/@expo-google-fonts", file),
  ).toString("base64")}) format("truetype"); }`;
export const FONTS = [
  font("Nunito", 700, "nunito/700Bold/Nunito_700Bold.ttf"),
  font("Nunito", 800, "nunito/800ExtraBold/Nunito_800ExtraBold.ttf"),
  font("Klee One", 600, "klee-one/600SemiBold/KleeOne_600SemiBold.ttf"),
].join("\n");
export const family = (lang: string) =>
  lang === "ja"
    ? `"Klee One", "Hiragino Sans", sans-serif`
    : lang === "zh-Hans"
      ? `"Nunito", "PingFang SC", sans-serif`
      : lang === "zh-Hant"
        ? `"Nunito", "PingFang TC", sans-serif`
        : `"Nunito", "Hiragino Sans", sans-serif`;

// Matcha look (the app's Home hero): light green sky, two hills, ink text
export const INK = "#2E3328";
export const SKY =
  "linear-gradient(170deg, #F3F9EC 0%, #E6F4DA 40%, #CBE7B3 100%)";
export const hills = (
  w: number,
  h: number,
) => `<svg class="hills" viewBox="0 0 350 300" preserveAspectRatio="none"
  style="position:absolute; left:0; bottom:0; width:${w}px; height:${Math.round(h * 0.42)}px">
  <path d="M0 120 Q90 60 180 100 T350 80 V300 H0z" fill="#A9D58A"/>
  <path d="M0 175 Q110 125 210 165 T350 150 V300 H0z" fill="#6FAE4C" opacity=".75"/></svg>`;

const html = (
  t: Target,
  lang: string,
  img: string,
  title: string,
  sub: string,
) => `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><style>
${FONTS}
* { margin: 0; box-sizing: border-box; }
body { width: ${t.w}px; height: ${t.h}px; overflow: hidden; position: relative;
  font-family: ${family(lang)}; background: ${SKY}; color: ${INK}; }
.stack { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center;
  padding: ${t.copyTop}px 8% 0; }
.copy { text-align: center; height: ${Math.round((t.title * 1.12 + t.sub * 1.3) * t.lines + t.sub * 0.55)}px; }
h1 { font-size: ${t.title}px; font-weight: ${lang === "ja" ? 600 : 800}; letter-spacing: -0.01em; line-height: 1.12;
  text-wrap: balance; word-break: auto-phrase; /* no mid-word breaks in Japanese */ }
p { margin-top: ${Math.round(t.sub * 0.55)}px; font-size: ${t.sub}px; font-weight: 700; line-height: 1.3;
  color: #4F6A3E; text-wrap: balance; word-break: auto-phrase; }
.device { flex: none; position: relative; margin-top: ${Math.round(t.title * 0.85)}px; width: ${t.deviceWidth}px; padding: ${t.bezel}px;
  border-radius: ${t.radius}px; background: ${INK};
  box-shadow: 0 ${Math.round(t.w * 0.012)}px 0 rgba(46,51,40,.25), 0 ${t.w * 0.04}px ${t.w * 0.07}px rgba(40,70,25,.25); }
.device img { display: block; width: 100%; border-radius: ${t.radius - t.bezel}px; }
</style></head><body>
${hills(t.w, t.h)}
<div class="stack">
  <div class="copy"><h1>${title}</h1><p>${sub}</p></div>
  <div class="device"><img src="data:image/png;base64,${img}"></div>
</div>
</body></html>`;

// Google Play feature graphic (1024x500): icon + wordmark + tagline, centred
// because some placements crop the edges. No device frame.
export const FEATURE: Record<string, string> = {
  en: "Write kanji & kana, stroke by stroke",
  vi: "Luyện viết kanji & kana từng nét",
  ja: "漢字とかなを、<br>一画ずつ書いて覚える",
  es: "Escribe kanji y kana, trazo a trazo",
  pt: "Escreva kanji e kana, traço a traço",
  "zh-Hans": "一笔一画，练写汉字和假名",
  "zh-Hant": "一筆一畫，練寫漢字和假名",
};

const featureHtml = (
  lang: string,
  icon: string,
  tagline: string,
) => `<!doctype html>
<html lang="${lang}"><head><meta charset="utf-8"><style>
${FONTS}
* { margin: 0; box-sizing: border-box; }
body { width: 1024px; height: 500px; overflow: hidden; position: relative; display: flex;
  align-items: center; justify-content: center; gap: 44px; font-family: ${family(lang)};
  background: ${SKY}; color: ${INK}; }
.hills { z-index: 0; } img, .text { position: relative; z-index: 1; }
img { width: 190px; height: 190px; border-radius: 44px; box-shadow: 0 6px 0 rgba(46,51,40,.18), 0 18px 40px rgba(40,70,25,.25); }
h1 { font-family: "Nunito", sans-serif; font-size: 92px; font-weight: 800; letter-spacing: -0.01em; line-height: 1; }
p { margin-top: 18px; font-size: 34px; font-weight: ${lang === "ja" ? 600 : 800}; color: #4F6A3E; max-width: 560px;
  line-height: 1.25; word-break: auto-phrase; text-wrap: balance; }
</style></head><body>
${hills(1024, 500)}
<img src="data:image/png;base64,${icon}">
<div class="text"><h1>Kanaji</h1><p>${tagline}</p></div>
</body></html>`;

const renderFeatureGraphics = async (browser: Browser) => {
  const icon = readFileSync(join(ROOT, "../assets/images/icon.png")).toString(
    "base64",
  );
  const page = await browser.newPage({
    viewport: { width: 1024, height: 500 },
  });
  for (const [lang, tagline] of Object.entries(FEATURE)) {
    const out = join(ROOT, "feature-graphic");
    mkdirSync(out, { recursive: true });
    await page.setContent(featureHtml(lang, icon, tagline), {
      waitUntil: "load",
    });
    const file = join(out, `${lang}.png`);
    await page.screenshot({ path: file });
    console.log(relative(ROOT, file));
  }
  await page.close();
};

if (import.meta.main) {
  const requested = process.argv.slice(2);
  const targets = requested.length
    ? requested
    : [...Object.keys(TARGETS), "feature-graphic"];

  const browser = await chromium.launch();
  for (const name of targets) {
    if (name === "feature-graphic") {
      await renderFeatureGraphics(browser);
      continue;
    }
    const t = TARGETS[name];
    if (!t) throw new Error(`Unknown target "${name}"`);
    const page = await browser.newPage({
      viewport: { width: t.w, height: t.h },
    });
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
        await page.setContent(html(t, lang, img, title, sub), {
          waitUntil: "load",
        });
        const file = join(out, `${String(i + 1).padStart(2, "0")}-${shot}.png`);
        await page.screenshot({ path: file });
        console.log(relative(ROOT, file));
      }
    }
    await page.close();
  }
  await browser.close();
}
