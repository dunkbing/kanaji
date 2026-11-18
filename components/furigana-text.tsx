import React from "react";
import { View, StyleSheet } from "react-native";
import { Text } from "@/components/app-text";
import { useThemeColor } from "@/hooks/use-theme-color";
import type { FuriganaSegment } from "@/db";

interface FuriganaTextProps {
  furigana: FuriganaSegment[];
  textSize?: number;
  annotationSize?: number;
  hideCharacters?: string; // Characters to replace with ○
}

export function FuriganaText({
  furigana,
  textSize = 20,
  annotationSize = 10,
  hideCharacters,
}: FuriganaTextProps) {
  const textColor = useThemeColor({}, "text");

  if (furigana.length === 0) {
    return null;
  }

  // Calculate line height for consistent alignment
  const textLineHeight = Math.round(textSize * 1.2);
  const annotationLineHeight = Math.round(annotationSize * 1.2);

  return (
    <View style={styles.container}>
      {furigana.map((segment, index) => {
        // Per character: one segment can span several kanji (今日 → きょう)
        const displayText = hideCharacters
          ? [...segment.text]
              .map((ch) => (hideCharacters.includes(ch) ? "○" : ch))
              .join("")
          : segment.text;

        return (
          <View key={`${segment.text}-${index}`} style={styles.segment}>
            {segment.annotation ? (
              <>
                <Text
                  style={[
                    styles.annotation,
                    {
                      fontSize: annotationSize,
                      lineHeight: annotationLineHeight,
                      color: textColor,
                    },
                  ]}
                >
                  {segment.annotation}
                </Text>
                <Text
                  style={[
                    styles.text,
                    {
                      fontSize: textSize,
                      lineHeight: textLineHeight,
                      height: textLineHeight,
                      color: textColor,
                    },
                  ]}
                >
                  {displayText}
                </Text>
              </>
            ) : (
              <>
                <Text
                  style={[
                    styles.annotation,
                    {
                      fontSize: annotationSize,
                      lineHeight: annotationLineHeight,
                      color: "transparent",
                    },
                  ]}
                >
                  {" "}
                </Text>
                <Text
                  style={[
                    styles.text,
                    {
                      fontSize: textSize,
                      lineHeight: textLineHeight,
                      height: textLineHeight,
                      color: textColor,
                    },
                  ]}
                >
                  {displayText}
                </Text>
              </>
            )}
          </View>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "flex-end",
  },
  segment: {
    alignItems: "center",
  },
  annotation: {
    textAlign: "center",
    opacity: 0.7,
  },
  text: {
    textAlign: "center",
  },
});
