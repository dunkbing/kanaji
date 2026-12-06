import { expect, test } from "bun:test";

import { mergeLookAlikes } from "./look-alikes";

test("hand-made look-alikes come first, deduped, without the kanji itself, capped", () => {
  const groups = ["木本未末", "未味"];
  expect(mergeLookAlikes("未", ["末", "妹", "味"], 4, groups)).toEqual([
    "木",
    "本",
    "末",
    "味",
  ]);
  expect(mergeLookAlikes("待", ["持", "特"], 6, groups)).toEqual(["持", "特"]);
});
