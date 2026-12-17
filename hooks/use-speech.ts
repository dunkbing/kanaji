import { useCallback, useEffect, useRef, useState } from "react";
import { Alert, Linking, Platform } from "react-native";
import * as Speech from "expo-speech";
import i18n from "@/i18n";

// Android's TTS wants a bare language code: expo-speech treats "ja-JP" as
// ill-formed there and silently speaks in the phone's own language instead
export const SPEECH_LANGUAGE = Platform.OS === "android" ? "ja" : "ja-JP";

// A phone without Japanese voice data also falls back to its own language
// (kanji read in Chinese, kana silent), so say so once per launch
let voiceChecked = false;
export const checkJapaneseVoice = async () => {
  if (voiceChecked || Platform.OS !== "android") return;
  voiceChecked = true;
  const voices = await Speech.getAvailableVoicesAsync().catch(() => []);
  // An empty list means the engine didn't answer, not that Japanese is missing
  if (voices.length === 0 || voices.some((v) => v.language.startsWith("ja")))
    return;
  Alert.alert(i18n.t("speech.noVoiceTitle"), i18n.t("speech.noVoiceBody"), [
    { text: i18n.t("common.cancel"), style: "cancel" },
    {
      text: i18n.t("speech.openSettings"),
      onPress: () =>
        Linking.sendIntent("com.android.settings.TTS_SETTINGS").catch(() =>
          Linking.openSettings(),
        ),
    },
  ]);
};

// Speaks Japanese text with the device's built-in voice. toggle() starts
// speaking, or stops if this instance is already speaking. Starting stops any
// other speech first, so only one thing plays at a time. Failures (e.g. no
// Japanese voice installed) are ignored.
export function useSpeech() {
  const [speaking, setSpeaking] = useState(false);
  const speakingRef = useRef(false);
  const mountedRef = useRef(true);

  const setState = useCallback((value: boolean) => {
    speakingRef.current = value;
    if (mountedRef.current) setSpeaking(value);
  }, []);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      if (speakingRef.current) Speech.stop().catch(() => {});
    };
  }, []);

  const toggle = useCallback(
    (text: string) => {
      if (speakingRef.current) {
        setState(false);
        Speech.stop().catch(() => {});
        return;
      }
      if (!text) return;
      void checkJapaneseVoice();
      const finish = () => setState(false);
      try {
        Speech.stop().catch(() => {});
        setState(true);
        Speech.speak(text, {
          language: SPEECH_LANGUAGE,
          useApplicationAudioSession: false,
          onDone: finish,
          onStopped: finish,
          onError: finish,
        });
      } catch {
        finish();
      }
    },
    [setState],
  );

  return { speaking, toggle };
}
