// Well-known confusable simple kanji that share no components, so the
// component-overlap search can't find them. Every kanji in a group is a
// look-alike of every other one in it.
export const LOOK_ALIKE_GROUPS: readonly string[] = [
  "土士",
  "日曰目",
  "己已巳",
  "人入八",
  "刀力",
  "刀刃",
  "千干于",
  "牛午",
  "矢失",
  "天夫",
  "大犬太",
  "王玉主",
  "木本未末",
  "田由甲申",
  "白百",
  "右石",
  "手毛",
  "冫氵",
  "鳥烏",
  "戊戌戍",
];

// Hand-made look-alikes first (in list order), then the component-based ones
// in their own order, without duplicates, capped at `limit`.
export const mergeLookAlikes = (
  kanji: string,
  fromComponents: string[],
  limit: number,
  groups: readonly string[] = LOOK_ALIKE_GROUPS,
): string[] => {
  const curated = groups
    .filter((group) => group.includes(kanji))
    .flatMap((group) => [...group]);
  return [...new Set([...curated, ...fromComponents])]
    .filter((c) => c !== kanji)
    .slice(0, limit);
};
