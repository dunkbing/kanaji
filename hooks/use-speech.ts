import { useCallback, useEffect, useRef, useState } from "react";
import * as Speech from "expo-speech";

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
      const finish = () => setState(false);
      try {
        Speech.stop().catch(() => {});
        setState(true);
        Speech.speak(text, {
          language: "ja-JP",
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
