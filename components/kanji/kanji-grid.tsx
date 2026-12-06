import { G, Line } from "react-native-svg";

const KANJI_SIZE = 109;

interface KanjiGridProps {
  color: string;
}

/**
 * Subtle dashed guide grid (center cross + diagonals) in the 109x109 kanji
 * viewbox, shared by the writing canvas, stroke animation and kanji display
 * so proportions can be judged the same way everywhere.
 */
export function KanjiGrid({ color }: KanjiGridProps) {
  return (
    <G stroke={color} strokeWidth={0.5} strokeDasharray="2,2">
      <Line x1={KANJI_SIZE / 2} y1={0} x2={KANJI_SIZE / 2} y2={KANJI_SIZE} />
      <Line x1={0} y1={KANJI_SIZE / 2} x2={KANJI_SIZE} y2={KANJI_SIZE / 2} />
      <Line x1={0} y1={0} x2={KANJI_SIZE} y2={KANJI_SIZE} />
      <Line x1={KANJI_SIZE} y1={0} x2={0} y2={KANJI_SIZE} />
    </G>
  );
}
