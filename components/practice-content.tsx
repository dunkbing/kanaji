import { useRef, useState, type ReactNode } from "react";
import {
  ScrollView,
  type ScrollViewInstance,
  type StyleProp,
  type ViewStyle,
} from "react-native";

// The portrait practice column (prompt, canvas, buttons). Short screens with a
// banner ad and tall navigation bars can't fit the rating buttons once a
// character is written (issue #17): then it scrolls, and jumps to the buttons.
// Scrolling stays off while everything fits, so it never fights the canvas.
export function PracticeContent({
  style,
  children,
}: {
  style: StyleProp<ViewStyle>;
  children: ReactNode;
}) {
  const scrollRef = useRef<ScrollViewInstance>(null);
  const [viewportHeight, setViewportHeight] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);
  const overflows = viewportHeight > 0 && contentHeight > viewportHeight + 1;

  return (
    <ScrollView
      ref={scrollRef}
      style={{ flex: 1 }}
      contentContainerStyle={[{ flexGrow: 1 }, style]}
      scrollEnabled={overflows}
      showsVerticalScrollIndicator={overflows}
      bounces={false}
      onLayout={(e) => setViewportHeight(e.nativeEvent.layout.height)}
      onContentSizeChange={(_, height) => {
        // Buttons appeared below the fold: bring them up; next character: back to top
        if (height > contentHeight && height > viewportHeight) {
          scrollRef.current?.scrollToEnd();
        } else if (height < contentHeight) {
          scrollRef.current?.scrollTo({ y: 0, animated: false });
        }
        setContentHeight(height);
      }}
    >
      {children}
    </ScrollView>
  );
}
