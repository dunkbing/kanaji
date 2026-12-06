import { useEffect, useRef, useState } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { RNHostView } from "@expo/ui";
import {
  Column,
  Host,
  ModalBottomSheet,
  type ModalBottomSheetRef,
} from "@expo/ui/jetpack-compose";

import { useThemeColor } from "@/hooks/use-theme-color";
import type { ThemedBottomSheetProps } from "./themed-bottom-sheet";

/**
 * Android implementation: uses Jetpack's `ModalBottomSheet` directly so we can
 * set `containerColor` — the universal `BottomSheet` doesn't expose it, leaving
 * the sheet chrome (drag-handle band, corners) painted with the default
 * Material surface color regardless of the app theme.
 *
 * RN content must be hosted via `RNHostView` (matchContents) wrapping an
 * explicitly-sized view; hosting RN children straight in a Compose `Column`
 * collapses them to their intrinsic size and breaks the inner ScrollView.
 */
export function ThemedBottomSheet({
  isPresented,
  onDismiss,
  children,
}: ThemedBottomSheetProps) {
  const sheetBgColor = useThemeColor({}, "sheetBackground");
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  // Fixed at half the screen.
  const sheetHeight = Math.round(windowHeight * 0.5);

  const sheetRef = useRef<ModalBottomSheetRef>(null);
  const [mount, setMount] = useState(isPresented);

  // Mount immediately on present (state adjusted during render, not in an effect)
  if (isPresented && !mount) {
    setMount(true);
  }

  // Unmount only after the hide animation finishes
  useEffect(() => {
    if (isPresented) return;
    let cancelled = false;
    sheetRef.current?.hide().then(() => {
      if (!cancelled) setMount(false);
    });
    return () => {
      cancelled = true;
    };
  }, [isPresented]);

  if (!mount) {
    return null;
  }

  return (
    <Host style={styles.host} pointerEvents="none">
      <ModalBottomSheet
        ref={sheetRef}
        onDismissRequest={onDismiss}
        containerColor={sheetBgColor}
        skipPartiallyExpanded
      >
        <Column>
          <RNHostView matchContents>
            <View
              style={[
                styles.container,
                {
                  width: windowWidth,
                  height: sheetHeight,
                  backgroundColor: sheetBgColor,
                },
              ]}
            >
              {children}
            </View>
          </RNHostView>
        </Column>
      </ModalBottomSheet>
    </Host>
  );
}

const styles = StyleSheet.create({
  host: {
    position: "absolute",
  },
  container: {
    overflow: "hidden",
  },
});
