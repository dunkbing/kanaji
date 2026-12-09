"use client";

const kanjiChars = [
  "学",
  "日",
  "本",
  "語",
  "読",
  "書",
  "漢",
  "字",
  "愛",
  "心",
  "友",
  "花",
  "空",
  "山",
  "水",
  "火",
  "風",
  "木",
  "月",
  "星",
  "雨",
  "雪",
  "光",
  "夢",
  "道",
  "力",
  "人",
  "大",
  "生",
  "時",
  "見",
  "言",
  "思",
  "知",
  "行",
  "来",
  "出",
  "年",
  "国",
  "世",
];

const colors = {
  primary: "#4A7C59",
  tertiary: "#C17F59",
};

function seededRandom(seed: number) {
  const x = Math.sin(seed) * 10000;
  return x - Math.floor(x);
}

const cols = 8;
const rows = 5;
const cellWidth = 100 / cols;
const cellHeight = 100 / rows;

const kanjiPositions = kanjiChars.map((char, i) => {
  const seed = i * 137;
  const col = i % cols;
  const row = Math.floor(i / cols);
  const offsetX = seededRandom(seed) * (cellWidth * 0.5);
  const offsetY = seededRandom(seed + 1) * (cellHeight * 0.5);
  const top = row * cellHeight + offsetY + 2;
  const left = col * cellWidth + offsetX + 2;
  const sizes = ["text-5xl", "text-6xl", "text-7xl", "text-8xl"];
  const size = sizes[Math.floor(seededRandom(seed + 2) * sizes.length)];
  const color = seededRandom(seed + 3) > 0.5 ? colors.primary : colors.tertiary;
  const isNearCenter = top > 25 && top < 75 && left > 20 && left < 80;
  const opacity = isNearCenter
    ? `0${Math.floor(seededRandom(seed + 4) * 3) + 3}`
    : `${Math.floor(seededRandom(seed + 4) * 8) + 12}`;

  return { char, top, left, size, color, opacity };
});

export function FloatingKanji() {
  return (
    <div className="absolute inset-0 overflow-hidden pointer-events-none">
      {kanjiPositions.map((item, i) => (
        <span
          key={i}
          className={`absolute font-serif ${item.size}`}
          style={{
            top: `${item.top}%`,
            left: `${item.left}%`,
            color: `${item.color}${item.opacity}`,
          }}
        >
          {item.char}
        </span>
      ))}
    </div>
  );
}
