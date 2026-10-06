import { useState } from "react";
import {
  StyleSheet,
  View,
  Pressable,
  LayoutChangeEvent,
  ScrollView,
} from "react-native";
import { Text } from "@/components/app-text";
import Svg, { Line } from "react-native-svg";
import { useRouter } from "expo-router";
import { useThemeColor } from "@/hooks/use-theme-color";
import type { DecompositionNode } from "@/db";

interface DecompositionTreeProps {
  decomposition: DecompositionNode;
  rootCharacter: string;
}

interface NodePosition {
  x: number;
  y: number;
  character: string;
  children: NodePosition[];
}

const NODE_SIZE = 48;
const VERTICAL_GAP = 60;
const MIN_HORIZONTAL_GAP = 20;

export function DecompositionTree({
  decomposition,
  rootCharacter,
}: DecompositionTreeProps) {
  const router = useRouter();
  const backgroundColor = useThemeColor({}, "chip");
  const rootBgColor = useThemeColor(
    { light: "#3B82F6", dark: "#2563EB" },
    "tint",
  );
  const textColor = useThemeColor({}, "text");
  const lineColor = useThemeColor({}, "placeholder");

  const [containerWidth, setContainerWidth] = useState(0);

  const handleLayout = (event: LayoutChangeEvent) => {
    setContainerWidth(event.nativeEvent.layout.width);
  };

  const handleNodePress = (character: string) => {
    if (character !== rootCharacter) {
      router.push(`/kanji/${encodeURIComponent(character)}`);
    }
  };

  // Calculate tree width at each level
  const calculateTreeWidth = (node: DecompositionNode): number => {
    if (node.children.length === 0) {
      return NODE_SIZE;
    }
    const childrenWidth = node.children.reduce(
      (sum, child) => sum + calculateTreeWidth(child) + MIN_HORIZONTAL_GAP,
      -MIN_HORIZONTAL_GAP,
    );
    return Math.max(NODE_SIZE, childrenWidth);
  };

  // Calculate positions for all nodes
  const calculatePositions = (
    node: DecompositionNode,
    centerX: number,
    y: number,
  ): NodePosition => {
    const treeWidth = calculateTreeWidth(node);

    if (node.children.length === 0) {
      return {
        x: centerX,
        y,
        character: node.character,
        children: [],
      };
    }

    // Calculate positions for children
    let currentX = centerX - treeWidth / 2;
    const childPositions: NodePosition[] = [];

    for (const child of node.children) {
      const childWidth = calculateTreeWidth(child);
      const childCenterX = currentX + childWidth / 2;
      childPositions.push(
        calculatePositions(child, childCenterX, y + VERTICAL_GAP),
      );
      currentX += childWidth + MIN_HORIZONTAL_GAP;
    }

    return {
      x: centerX,
      y,
      character: node.character,
      children: childPositions,
    };
  };

  // Flatten positions for rendering
  const flattenPositions = (pos: NodePosition): NodePosition[] => {
    return [pos, ...pos.children.flatMap(flattenPositions)];
  };

  // Get all lines to draw
  const getLines = (
    pos: NodePosition,
  ): { x1: number; y1: number; x2: number; y2: number }[] => {
    const lines: { x1: number; y1: number; x2: number; y2: number }[] = [];
    for (const child of pos.children) {
      lines.push({
        x1: pos.x,
        y1: pos.y + NODE_SIZE / 2,
        x2: child.x,
        y2: child.y - NODE_SIZE / 2,
      });
      lines.push(...getLines(child));
    }
    return lines;
  };

  // Calculate tree depth
  const getTreeDepth = (node: DecompositionNode): number => {
    if (node.children.length === 0) return 1;
    return 1 + Math.max(...node.children.map(getTreeDepth));
  };

  if (containerWidth === 0) {
    return <View style={styles.container} onLayout={handleLayout} />;
  }

  const treeWidth = calculateTreeWidth(decomposition);
  const treeDepth = getTreeDepth(decomposition);

  // Add padding to prevent edge clipping
  const PADDING = NODE_SIZE / 2 + 8;
  const contentWidth = treeWidth + PADDING * 2;
  // Height = node size + gaps between levels
  const contentHeight = NODE_SIZE + (treeDepth - 1) * VERTICAL_GAP;

  const positions = calculatePositions(
    decomposition,
    contentWidth / 2,
    NODE_SIZE / 2,
  );
  const allPositions = flattenPositions(positions);
  const lines = getLines(positions);

  // Calculate initial scroll offset to center the tree
  const initialScrollX = Math.max(0, (contentWidth - containerWidth) / 2);

  return (
    <View
      style={[styles.container, { height: contentHeight }]}
      onLayout={handleLayout}
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={[
          styles.scrollContent,
          { minWidth: containerWidth },
        ]}
        contentOffset={{ x: initialScrollX, y: 0 }}
      >
        <View style={{ width: contentWidth, height: contentHeight }}>
          <Svg
            style={StyleSheet.absoluteFill}
            width={contentWidth}
            height={contentHeight}
          >
            {lines.map((line, index) => (
              <Line
                key={`${line.x1}-${line.y1}-${line.x2}-${line.y2}`}
                x1={line.x1}
                y1={line.y1}
                x2={line.x2}
                y2={line.y2}
                stroke={lineColor}
                strokeWidth={2}
              />
            ))}
          </Svg>
          {allPositions.map((pos, index) => {
            const isRoot = pos.character === rootCharacter && index === 0;
            return (
              <Pressable
                key={`${pos.character}-${index}`}
                style={({ pressed }) => [
                  styles.node,
                  {
                    backgroundColor: isRoot ? rootBgColor : backgroundColor,
                    left: pos.x - NODE_SIZE / 2,
                    top: pos.y - NODE_SIZE / 2,
                  },
                  pressed && { opacity: 0.7 },
                ]}
                onPress={() => handleNodePress(pos.character)}
                disabled={isRoot}
              >
                <Text
                  style={[
                    styles.nodeText,
                    { color: isRoot ? "#FFFFFF" : textColor },
                  ]}
                >
                  {pos.character}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    minHeight: NODE_SIZE,
  },
  scrollContent: {
    alignItems: "center",
  },
  node: {
    position: "absolute",
    width: NODE_SIZE,
    height: NODE_SIZE,
    borderRadius: NODE_SIZE / 2,
    justifyContent: "center",
    alignItems: "center",
  },
  nodeText: {
    fontSize: 24,
    fontWeight: "500",
  },
});
