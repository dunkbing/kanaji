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

// Shared values use .get()/.set() (not `.value`) so the React Compiler can
// compile this component.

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
    cardHeightShared.set(newHeight);
    distanceThreshold.set(newHeight * 0.25);
    // Snap to current index with new height
    translateY.set(-currentIndex * newHeight);
  };

  // Sync with external index changes
  useEffect(() => {
    translateY.set(withSpring(
      -currentIndex * cardHeightShared.get(),
      SPRING_CONFIG,
    ));
    activeIndex.set(currentIndex);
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
      startY.set(translateY.get());
    })
    .onUpdate((event) => {
      "worklet";
      const newY = startY.get() + event.translationY;
      const height = cardHeightShared.get();

      // Add resistance at edges
      if (activeIndex.get() === 0 && newY > 0) {
        // Top edge - rubber band effect
        translateY.set(newY * 0.3);
      } else if (
        activeIndex.get() === data.length - 1 &&
        newY < -activeIndex.get() * height
      ) {
        // Bottom edge - rubber band effect
        const overflow = newY - -activeIndex.get() * height;
        translateY.set(-activeIndex.get() * height + overflow * 0.3);
      } else {
        translateY.set(newY);
      }
    })
    .onEnd((event) => {
      "worklet";
      const velocity = event.velocityY;
      const distance = event.translationY;
      const height = cardHeightShared.get();
      const threshold = distanceThreshold.get();

      let targetIndex = activeIndex.get();

      // Determine direction based on velocity or distance
      if (velocity < -VELOCITY_THRESHOLD || distance < -threshold) {
        // Swipe up - next word
        targetIndex = Math.min(activeIndex.get() + 1, data.length - 1);
      } else if (velocity > VELOCITY_THRESHOLD || distance > threshold) {
        // Swipe down - previous word
        targetIndex = Math.max(activeIndex.get() - 1, 0);
      }

      // Animate to target position
      translateY.set(withSpring(-targetIndex * height, SPRING_CONFIG));

      if (targetIndex !== activeIndex.get()) {
        activeIndex.set(targetIndex);
        runOnJS(triggerHaptic)();
        runOnJS(handleIndexChange)(targetIndex);
      }
    });

  const animatedStyle = useAnimatedStyle(() => ({
    transform: [{ translateY: translateY.get() }],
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
