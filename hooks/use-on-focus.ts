import { useEffect, useEffectEvent } from "react";
import { useNavigation } from "expo-router";

import { useUserDataVersion } from "@/db/user-store";

/**
 * Run `callback` each time the screen gains focus (including the first time).
 * Unlike `useFocusEffect(() => ...)`, the callback doesn't need to be stable:
 * an inline one there re-runs on every render, and a load that sets state
 * then loops forever. Mirrors useFocusEffect's focus/blur bookkeeping.
 * Also re-runs on the focused screen when iCloud brings in another device's data.
 */
export function useOnFocus(callback: () => void) {
  const navigation = useNavigation();
  const onFocus = useEffectEvent(callback);
  const dataVersion = useUserDataVersion();

  useEffect(() => {
    if (dataVersion > 0 && navigation.isFocused()) onFocus();
  }, [dataVersion, navigation]);

  useEffect(() => {
    let focused = navigation.isFocused();
    if (focused) onFocus();

    const unsubscribeFocus = navigation.addListener("focus", () => {
      // The focus event may also fire on the initial render
      if (focused) return;
      focused = true;
      onFocus();
    });
    const unsubscribeBlur = navigation.addListener("blur", () => {
      focused = false;
    });

    return () => {
      unsubscribeFocus();
      unsubscribeBlur();
    };
  }, [navigation]);
}
