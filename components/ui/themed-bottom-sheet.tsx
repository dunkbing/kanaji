import type { ReactNode } from "react";
import { StyleSheet, View, useWindowDimensions } from "react-native";
import { BottomSheet, RNHostView } from "@expo/ui";
import { presentationBackground } from "@expo/ui/swift-ui/modifiers";

import { useThemeColor } from "@/hooks/use-theme-color";

export interface ThemedBottomSheetProps {
  isPresented: boolean;
  onDismiss: () => void;
  children: ReactNode;
}

/**
 * A bottom sheet whose chrome follows the app's selected theme.
 *
 * iOS hosts React Native content inside the SwiftUI sheet via `RNHostView`,
 * which sizes itself to its content — so the inner container is given an
 * explicit width/height derived from the sheet's fixed-height detent.
 */
export function ThemedBottomSheet({
  isPresented,
  onDismiss,
  children,
}: ThemedBottomSheetProps) {
  const sheetBgColor = useThemeColor({}, "sheetBackground");
  const { width: windowWidth, height: windowHeight } = useWindowDimensions();
  // Fixed at half the screen — the single detent prevents resizing.
  const sheetHeight = Math.round(windowHeight * 0.5);
  // Leave room for the drag indicator + bottom safe-area inset so the
  // scrollable content isn't clipped by the sheet's bottom edge.
  const sheetContentHeight = sheetHeight - 64;
  // matchContents sizes the host to its content, so give it an explicit
  // width (full sheet width minus the host's 16pt side padding).
  const sheetContentWidth = windowWidth - 32;

  return (
    <BottomSheet
      isPresented={isPresented}
      onDismiss={onDismiss}
      snapPoints={[{ height: sheetHeight }]}
      modifiers={[presentationBackground(sheetBgColor)]}
    >
      <RNHostView matchContents>
        <View
          style={[
            styles.container,
            {
              width: sheetContentWidth,
              height: sheetContentHeight,
              backgroundColor: sheetBgColor,
            },
          ]}
        >
          {children}
        </View>
      </RNHostView>
    </BottomSheet>
  );
}

const styles = StyleSheet.create({
  container: {
    overflow: "hidden",
  },
});
