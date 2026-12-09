import { useState, useEffect, useMemo } from "react";
import { Dimensions, type ScaledSize } from "react-native";
import { usePurchaseStore } from "@/store";

const TABLET_BREAKPOINT = 768;
const SIDEBAR_WIDTH = 280;
const TALL_TABLET_HEIGHT = 1100;
// Everything on a writing practice screen except the canvas, without tablet
// spacing: header, character info, stroke row, rating buttons, stats bar.
export const PRACTICE_CHROME_HEIGHT = 460;
// Phones are never this tall in landscape; tablets always are.
const TABLET_MIN_HEIGHT = 600;
// Header, safe area and padding around the canvas in landscape phone layout,
// where the other practice controls sit beside the canvas instead of below.
const LANDSCAPE_CHROME_HEIGHT = 110;

export interface ResponsiveConfig {
  isTablet: boolean;
  // Phone held sideways: practice screens put controls beside the canvas
  isLandscapePhone: boolean;
  screenWidth: number;
  screenHeight: number;
  // Grid columns
  searchGridColumns: number;
  deckGridColumns: number;
  practiceGroupItemsPerRow: number;
  radicalGridItemSize: number;
  // Canvas
  // Height the banner ad takes below the content (0 when no ad is shown)
  adHeight: number;
  canvasSize: number;
  // Spacing
  contentPadding: number;
  tabletTopPadding: number;
  tabletSpacing: number;
  // Navigation
  sidebarWidth: number;
}

// AdMob anchored adaptive banner: width * 50/320, 50-90dp, plus the ~16dp padding
// screens give it. Shown in portrait only (components/ad-banner.tsx).
// shortcut: estimated from the SDK formula, not measured; measure via onLayout if a
// screen still overflows.
const bannerHeight = (width: number) =>
  Math.min(90, Math.max(50, Math.round((width * 50) / 320))) + 16;

function calculateConfig(
  dimensions: ScaledSize,
  showsAds: boolean,
): ResponsiveConfig {
  const { width } = dimensions;
  const adHeight =
    showsAds && dimensions.width <= dimensions.height ? bannerHeight(width) : 0;
  // The canvas has to fit above the banner
  const height = dimensions.height - adHeight;
  const isTablet =
    width >= TABLET_BREAKPOINT && dimensions.height >= TABLET_MIN_HEIGHT;
  const isLandscapePhone = !isTablet && width > height;

  const contentWidth = isTablet ? width - SIDEBAR_WIDTH : width;
  // Landscape iPads (and small portrait ones) are too short for the roomy
  // tablet layout: the rating/continue buttons end up below the screen.
  const isTall = height >= TALL_TABLET_HEIGHT;

  return {
    isTablet,
    isLandscapePhone,
    screenWidth: width,
    screenHeight: dimensions.height,
    adHeight,
    // Grid columns - more columns on tablet
    searchGridColumns: isTablet || isLandscapePhone ? 5 : 3,
    deckGridColumns: isTablet || isLandscapePhone ? 3 : 2,
    practiceGroupItemsPerRow: isTablet || isLandscapePhone ? 5 : 3,
    radicalGridItemSize: isTablet ? 56 : 48,
    // Canvas - larger on tablet
    canvasSize: isTablet
      ? Math.max(
          200,
          Math.min(contentWidth - 120, 450, height - PRACTICE_CHROME_HEIGHT),
        )
      : isLandscapePhone
        ? Math.max(180, Math.min(height - LANDSCAPE_CHROME_HEIGHT, 300))
        : // Short phones (iPhone SE): keep the rating buttons on screen
          Math.max(
            200,
            Math.min(width - 64, 300, height - PRACTICE_CHROME_HEIGHT),
          ),
    // Spacing
    contentPadding: isTablet ? 24 : 16,
    tabletTopPadding: isTablet ? 24 : 0,
    tabletSpacing: isTablet && isTall ? 24 : 0,
    // Navigation
    sidebarWidth: SIDEBAR_WIDTH,
  };
}

export function useResponsive(): ResponsiveConfig {
  const showsAds = usePurchaseStore((s) => !s.isPremium && s.adsReady);
  const [window, setWindow] = useState<ScaledSize>(() =>
    Dimensions.get("window"),
  );

  useEffect(() => {
    const subscription = Dimensions.addEventListener(
      "change",
      ({ window }: { window: ScaledSize }) => {
        setWindow(window);
      },
    );

    return () => subscription.remove();
  }, []);

  return useMemo(() => calculateConfig(window, showsAds), [window, showsAds]);
}
