import * as wanakana from "wanakana";

import {
  getComponentMeanings,
  getKanji,
} from "@/db/repositories/kanjiRepository";
import { isOnDeviceModelAvailable, respond } from "@/modules/on-device-model";
import type { Kanji } from "@/types";

// Kanji help written by Apple's on-device model: memory stories ("Explain
// this kanji") and why a picked reading was wrong.
// The model only explains; every fact in the prompt comes from the bundled
// database, since it invents readings and meanings when asked directly.

type Language = "en" | "vi" | "ja";

const LANGUAGE_NAMES: Record<Language, string> = {
  en: "English",
  vi: "Vietnamese",
  ja: "Japanese",
};

// Tuned with `fm respond`: without "must clearly say the meaning" the model
// sometimes writes a pleasant scene that never mentions it.
const INSTRUCTIONS =
  "You are a friendly Japanese tutor. Write a short memory story (2 or 3 " +
  "sentences) that links the kanji's components to its meaning, so a learner " +
  "remembers both its shape and meaning. The story must clearly say the " +
  "kanji's meaning. Use only the data given and never add readings or " +
  "meanings that are not provided. Reply with only the story, in plain text " +
  "without Markdown.";

const toLanguage = (language: string): Language =>
  language === "vi" || language === "ja" ? language : "en";

export const canExplainKanji = (language: string): boolean =>
  isOnDeviceModelAvailable(toLanguage(language));

// Same kanji and language give the same story for the rest of the session
const cache = new Map<string, Promise<string>>();

export const explainKanji = (
  kanji: Kanji,
  components: string[],
  appLanguage: string,
): Promise<string> => {
  const language = toLanguage(appLanguage);
  const key = `${kanji.character}|${language}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const story = (async () => {
    const componentMeanings = await getComponentMeanings(components, language);
    // Vietnamese meanings repeat across senses (森: "rừng, rừng")
    const meanings = [
      ...new Set(
        language === "vi" && kanji.meaningsLocal?.length
          ? kanji.meaningsLocal
          : kanji.meanings,
      ),
    ];
    const lines = [
      `Kanji: ${kanji.character}`,
      `Meaning: ${meanings.slice(0, 3).join(", ")}`,
      language === "vi" &&
        kanji.hanviet &&
        `Hán Việt reading: ${kanji.hanviet}`,
      components.length > 0 &&
        `Components: ${components
          .map((c) =>
            componentMeanings.has(c) ? `${c} (${componentMeanings.get(c)})` : c,
          )
          .join(", ")}`,
      `Write the story in ${LANGUAGE_NAMES[language]}.`,
    ].filter(Boolean);
    const text = await respond(INSTRUCTIONS, lines.join("\n"));
    // The model sometimes bolds words anyway; the card shows plain text
    return text.replaceAll("**", "").trim();
  })();

  cache.set(key, story);
  // Let a failed attempt be retried
  story.catch(() => cache.delete(key));
  return story;
};

const MISTAKE_INSTRUCTIONS =
  "You are a Japanese tutor. A learner picked the wrong reading for a kanji " +
  "in a word. In 2 or 3 short sentences, explain why the correct reading is " +
  "right here and why their pick is wrong. Use only the facts given; never " +
  "add readings or meanings that are not provided, and never mention that " +
  "facts were given to you. Reply in plain text without Markdown.";

export interface ReadingMistake {
  word: string; // 学生
  wordReading: string; // がくせい
  meaning: string; // in the app language
  kanji: string; // the kanji asked about: 学
  correct: string; // がく
  picked: string; // まな
}

// Why `picked` is the wrong reading of `kanji` in `word`. Readings and the
// on/kun rules of thumb come from the DB and the word itself, not the model.
export const explainReadingMistake = async (
  mistake: ReadingMistake,
  appLanguage: string,
): Promise<string> => {
  const language = toLanguage(appLanguage);
  const { word, wordReading, meaning, kanji, correct, picked } = mistake;
  const data = await getKanji(kanji);
  const on = (data?.onReadings ?? []).map((r) => wanakana.toHiragana(r));
  // まな.ぶ → まな, shown "as in まなぶ"
  const kun = (data?.kunReadings ?? []).map((r) => {
    const bare = r.replaceAll("-", "");
    const stem = bare.split(".")[0];
    return bare.includes(".")
      ? `${stem} (as in ${bare.replace(".", "")})`
      : stem;
  });
  const isOwnReading = [...on, ...kun.map((k) => k.split(" ")[0])].includes(
    picked,
  );
  const nextChar = [...word][[...word].indexOf(kanji) + 1] ?? "";

  const lines = [
    `Word: ${word} (${wordReading}), meaning: ${meaning}`,
    `Kanji asked: ${kanji}`,
    `Correct reading here: ${correct}`,
    `Learner picked: ${picked}`,
    (on.length > 0 || kun.length > 0) &&
      `Readings of ${kanji}: on'yomi ${on.join(", ") || "none"}; kun'yomi ${
        kun.join(", ") || "none"
      }`,
    `The learner's pick is ${isOwnReading ? "another" : "not a"} reading of ${kanji}.`,
    [...word].every((c) => wanakana.isKanji(c)) &&
      "The word is written only in kanji, and such compounds usually use on'yomi.",
    wanakana.isHiragana(nextChar) &&
      "The kanji is followed by kana (okurigana), which usually means kun'yomi.",
    `Reply in ${LANGUAGE_NAMES[language]}.`,
  ].filter(Boolean);

  const text = await respond(MISTAKE_INSTRUCTIONS, lines.join("\n"));
  return text.replaceAll("**", "").trim();
};
