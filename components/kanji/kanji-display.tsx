import React from 'react';
import { View, StyleSheet, Text as RNText } from 'react-native';
import Svg, { Path, G, Line } from 'react-native-svg';
import { useThemeColor } from '@/hooks/use-theme-color';

interface KanjiDisplayProps {
  character: string;
  strokes?: string[];
  size?: number;
  showGrid?: boolean;
  showCharacter?: boolean;
  strokeColor?: string;
  highlightStroke?: number;
  highlightColor?: string;
  animated?: boolean;
  animationProgress?: number;
}

export function KanjiDisplay({
  character,
  strokes = [],
  size = 200,
  showGrid = true,
  showCharacter = true,
  strokeColor,
  highlightStroke,
  highlightColor = '#FF5722',
  animated = false,
  animationProgress = 1,
}: KanjiDisplayProps) {
  const backgroundColor = useThemeColor({}, 'background');
  const defaultStrokeColor = useThemeColor({}, 'text');
  const gridColor = useThemeColor({ light: '#E0E0E0', dark: '#333333' }, 'icon');

  const actualStrokeColor = strokeColor || defaultStrokeColor;

  // If no strokes provided, show the character as text
  if (strokes.length === 0) {
    return (
      <View
        style={[
          styles.container,
          { width: size, height: size, backgroundColor },
        ]}
      >
        {showCharacter && (
          <RNText
            style={[
              styles.character,
              { fontSize: size * 0.7, color: actualStrokeColor },
            ]}
          >
            {character}
          </RNText>
        )}
      </View>
    );
  }

  // Calculate how many strokes to show based on animation progress
  const strokesToShow = animated
    ? Math.ceil(strokes.length * animationProgress)
    : strokes.length;

  return (
    <View
      style={[
        styles.container,
        { width: size, height: size, backgroundColor },
      ]}
    >
      <Svg width={size} height={size} viewBox="0 0 109 109">
        {/* Grid lines */}
        {showGrid && (
          <G stroke={gridColor} strokeWidth={0.5} strokeDasharray="2,2">
            <Line x1={54.5} y1={0} x2={54.5} y2={109} />
            <Line x1={0} y1={54.5} x2={109} y2={54.5} />
          </G>
        )}

        {/* Strokes */}
        {strokes.slice(0, strokesToShow).map((stroke, index) => {
          const isHighlighted = highlightStroke === index;
          const color = isHighlighted ? highlightColor : actualStrokeColor;
          const strokeWidth = isHighlighted ? 4 : 3;

          return (
            <Path
              key={index}
              d={stroke}
              stroke={color}
              strokeWidth={strokeWidth}
              fill="none"
              strokeLinecap="round"
              strokeLinejoin="round"
            />
          );
        })}
      </Svg>

      {/* Border */}
      <View style={[styles.border, { borderColor: gridColor }]} pointerEvents="none" />
    </View>
  );
}

interface KanjiThumbnailProps {
  character: string;
  size?: number;
  isSelected?: boolean;
  disabled?: boolean;
}

export function KanjiThumbnail({
  character,
  size = 50,
  isSelected = false,
  disabled = false,
}: KanjiThumbnailProps) {
  const backgroundColor = useThemeColor({}, 'background');
  const textColor = useThemeColor({}, 'text');
  const tintColor = useThemeColor({}, 'tint');

  return (
    <View
      style={[
        styles.thumbnail,
        {
          width: size,
          height: size,
          backgroundColor,
          borderColor: isSelected ? tintColor : 'transparent',
          opacity: disabled ? 0.5 : 1,
        },
      ]}
    >
      <RNText
        style={[
          styles.thumbnailText,
          { fontSize: size * 0.6, color: textColor },
        ]}
      >
        {character}
      </RNText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 8,
    overflow: 'hidden',
  },
  character: {
    fontWeight: '400',
  },
  border: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    borderWidth: 1,
    borderRadius: 8,
  },
  thumbnail: {
    justifyContent: 'center',
    alignItems: 'center',
    borderRadius: 4,
    borderWidth: 2,
  },
  thumbnailText: {
    fontWeight: '400',
  },
});
