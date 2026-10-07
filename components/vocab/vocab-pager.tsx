import React, { useEffect, useState } from "react";
import { StyleSheet, View, type LayoutChangeEvent } from "react-native";
import { Gesture, GestureDetector } from "react-native-gesture-handler";
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withSpring,
  runOnJS,
} from "react-native-reanimated";
import * as Haptics from "expo-haptics";

// This component drives a TikTok-style pager entirely through react-native-
// reanimated shared values, which are mutated via `.value =` inside gesture
// worklets and sync effects — that is reanimated's intended API. The React
// Compiler's react-hooks/immutability rule does not model worklets / shared
// values and reports these mutations as false positives, so it is disabled for
// this file. (There is no non-mutating alternative for shared values.)
/* eslint-disable react-hooks/immutability */

// Spring config for snappy TikTok-like feel
const SPRING_CONFIG = {
  damping: 20,
  stiffness: 200,
  mass: 0.5,
};

// Thresholds for snap decision
const VELOCITY_THRESHOLD = 500;

interface VocabPagerProps<T> {
  data: T[];
  currentIndex: number;
  onIndexChange: (index: number) => void;
  onEndReached?: () => void;
  renderItem: (item: T, index: number) => React.ReactNode;
  keyExtractor: (item: T, index: number) => string;
}

export function VocabPager<T>({
  data,
  currentIndex,
  onIndexChange,
  onEndReached,
  renderItem,
  keyExtractor,
}: VocabPagerProps<T>) {
  // Measured from layout so pages fit whatever space the screen gives us
  // (tab bar, ad banner, rotation) instead of guessing from the window size.
  const [cardHeight, setCardHeight] = useState(0);

  // Shared values for worklet access
  const cardHeightShared = useSharedValue(0);
  const distanceThreshold = useSharedValue(0);

  const translateY = useSharedValue(0);
  const startY = useSharedValue(0);
  const activeIndex = useSharedValue(currentIndex);

  const handleLayout = (event: LayoutChangeEvent) => {
    const newHeight = event.nativeEvent.layout.height;
    if (newHeight === cardHeight) return;
    setCardHeight(newHeight);
    cardHeightShared.value = newHeight;
    distanceThreshold.value = newHeight * 0.25;
    // Snap to current index with new height
    translateY.value = -currentIndex * newHeight;
  };

  // Sync with external index changes
  useEffect(() => {
    translateY.value = withSpring(
      -currentIndex * cardHeightShared.value,
      SPRING_CONFIG,
    );
    activeIndex.value = currentIndex;
  }, [currentIndex, translateY, activeIndex, cardHeightShared]);

  const triggerHaptic = () => {
    Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  };

  const handleIndexChange = (newIndex: number) => {
    if (newIndex !== currentIndex) {
      onIndexChange(newIndex);
      // Check if we need to load more
      if (onEndReached && newIndex >= data.length - 3) {
        onEndReached();
      }
    }
  };

  const panGesture = Gesture.Pan()
    .onStart(() => {
      "worklet";
      startY.value = translateY.value;
    })
    .onUpdate((event) => {
      "worklet";
      const newY = startY.value + event.translationY;
      const height = cardHeightShared.value;

      // Add resistance at edges
      if (activeIndex.value === 0 && newY > 0) {
        // Top edge - rubber band effect
        translateY.value = newY * 0.3;
      } else if (
        activeIndex.value === data.length - 1 &&
        newY < -activeIndex.value * height
      ) {
        // Bottom edge - rubber band effect
        const overflow = newY - -activeIndex.value * height;
        translateY.value = -activeIndex.value * height + overflow * 0.3;
      } else {
        translateY.value = newY;
      }
    })
    .onEnd((event) => {
      "worklet";
      const velocity = event.velocityY;
      const distance = event.translationY;
      const height = cardHeightShared.value;
      const threshold = distanceThreshold.value;

      let targetIndex = activeIndex.value;

      // Determine direction based on velocity or distance
      if (velocity < -VELOCITY_THRESHOLD || distance < -threshold) {
        // Swipe up - next word
        targetIndex = Math.min(activeIndex.value + 1, data.length - 1);
      } else if (velocity > VELOCITY_THRESHOLD || distance > threshold) {
        // Swipe down - previous word
        targetIndex = Math.max(activeIndex.value - 1, 0);
      }

      // Animate to target position
      translateY.value = withSpring(-targetIndex * height, SPRING_CONFIG);

      if (targetIndex !== activeIndex.value) {
        activeIndex.value = targetIndex;
        runOnJS(triggerHaptic)();
        runOnJS(handleIndexChange)(targetIndex);
      }
    });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.value }],
  }));

  // Only render current card and adjacent cards for performance
  const visibleRange = {
    start: Math.max(0, currentIndex - 1),
    end: Math.min(data.length - 1, currentIndex + 1),
  };

  return (
    <View style={styles.viewport} onLayout={handleLayout}>
      <GestureDetector gesture={panGesture}>
        <Animated.View style={[styles.container, animatedStyle]}>
          {cardHeight > 0 &&
            data.map((item, index) => {
              // Only render cards within visible range
              if (index < visibleRange.start || index > visibleRange.end) {
                return (
                  <View
                    key={keyExtractor(item, index)}
                    style={[
                      styles.card,
                      { top: index * cardHeight, height: cardHeight },
                    ]}
                  />
                );
              }

              return (
                <View
                  key={keyExtractor(item, index)}
                  style={[
                    styles.card,
                    { top: index * cardHeight, height: cardHeight },
                  ]}
                >
                  {renderItem(item, index)}
                </View>
              );
            })}
        </Animated.View>
      </GestureDetector>
    </View>
  );
}

const styles = StyleSheet.create({
  viewport: {
    flex: 1,
    overflow: "hidden",
  },
  container: {
    flex: 1,
  },
  card: {
    position: "absolute",
    left: 0,
    right: 0,
  },
});
