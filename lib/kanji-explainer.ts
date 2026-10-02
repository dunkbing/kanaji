import { getComponentMeanings } from "@/db/repositories/kanjiRepository";
import { isOnDeviceModelAvailable, respond } from "@/modules/on-device-model";
import type { Kanji } from "@/types";

// "Explain this kanji": a memory story written by Apple's on-device model.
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
        language === "vi" && kanji.meaningsVi?.length
          ? kanji.meaningsVi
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
