// Store-asset demo entry point: kanaji://demo?shot=kanji&lang=ja&theme=light
// Dev builds with EXPO_PUBLIC_DEMO=1 only; any other build redirects home.
//
// shot:   home | settings | vocab-deck | listening | practice | writing | writing-hint | kanji | kanji-anim | deck | search |
//         search-draw | jlpt | radical | vocab            (default: home)
//         search-draw: draws `char` (default 学) on the search pad, taps it, and the
//         kanji page plays its stroke order. jlpt: one N5 漢字読み question, answered.
// lang:   en | ja | vi               theme: light | dark
// char:   character for writing/kanji (default 書)
// strokes: auto-draw stops after N strokes (writing-hint defaults to 3)

import { useEffect } from "react";
import { View } from "react-native";
import {
  type Href,
  Redirect,
  useLocalSearchParams,
  useRouter,
} from "expo-router";

import { getAllLetterDecks, getAllVocabDecks } from "@/db";
import { changeLanguage, type SupportedLanguage } from "@/i18n";
import { DEMO_MODE, demoState } from "@/lib/demo";
import { useAppStore, type ThemeMode } from "@/store";

const LANGS: SupportedLanguage[] = [
  "en",
  "ja",
  "vi",
  "es",
  "pt",
  "zh-Hans",
  "zh-Hant",
];
const THEMES: ThemeMode[] = ["light", "dark"];
const DEMO_VOCAB_ID = 1512670; // 勉強

type DemoParams = {
  // Not "screen": React Navigation reserves that param for nested navigators.
  shot?: string;
  lang?: string;
  theme?: string;
  char?: string;
  strokes?: string;
};

const resolveHref = async (p: DemoParams): Promise<Href> => {
  const char = p.char ?? "書";
  const decks = await getAllLetterDecks();
  const n5Deck = decks.find((d) => d.name === "JLPT N5 Kanji") ?? decks[0];
  switch (p.shot) {
    case "practice":
      return "/practice";
    case "writing":
    case "writing-hint":
      return `/practice/character/writing?characters=${encodeURIComponent(char)}${
        n5Deck ? `&deckId=${n5Deck.id}` : ""
      }` as Href;
    case "kanji":
    case "kanji-anim":
      return `/kanji/${encodeURIComponent(char)}` as Href;
    case "deck":
      return n5Deck
        ? (`/deck/character/${n5Deck.id}?practiceType=writing` as Href)
        : "/practice";
    case "search":
    case "search-draw":
      return "/search";
    case "jlpt":
      return `/practice/vocab/jlpt?jlptLevel=5&vocabIds=${DEMO_VOCAB_ID}` as Href;
    case "vocab-deck": {
      const vocabDeck = (await getAllVocabDecks())[0];
      return vocabDeck ? (`/deck/vocab/${vocabDeck.id}` as Href) : "/practice";
    }
    case "listening":
    case "listening-answered":
      return "/practice/vocab/listening?jlptLevel=5" as Href;
    case "settings":
      return "/settings";
    case "radical":
      return "/radical";
    case "vocab":
      return `/vocab/${DEMO_VOCAB_ID}` as Href;
    default:
      return "/";
  }
};

export default function DemoScreen() {
  const params = useLocalSearchParams<DemoParams>();
  const router = useRouter();
  const setLanguage = useAppStore((s) => s.setLanguage);
  const setTheme = useAppStore((s) => s.setTheme);

  useEffect(() => {
    if (!DEMO_MODE) return;
    const run = async () => {
      const lang = LANGS.find((l) => l === params.lang);
      if (lang) {
        setLanguage(lang);
        await changeLanguage(lang);
      }
      const theme = THEMES.find((t) => t === params.theme);
      if (theme) setTheme(theme);

      const strokes = Number(params.strokes);
      demoState.autoDrawStrokes = Number.isFinite(strokes)
        ? strokes
        : params.shot === "writing-hint"
          ? 3
          : Infinity;
      demoState.alwaysHint = params.shot === "writing-hint";
      demoState.autoPlayStrokeOrder =
        params.shot === "kanji-anim" || params.shot === "search-draw";
      demoState.searchDraw =
        params.shot === "search-draw" ? (params.char ?? "学") : null;
      // Also answers the listening question
      demoState.jlptAutoAnswer =
        params.shot === "jlpt" || params.shot === "listening-answered";

      const href = await resolveHref(params);
      router.replace(href);
    };
    void run();
  }, [params, router, setLanguage, setTheme]);

  if (!DEMO_MODE) return <Redirect href="/" />;
  return <View />;
}
