import { expect, test } from "bun:test";
import { deinflect } from "./deinflect";

const find = (text: string, term: string, cls: string) =>
  deinflect(text).find((d) => d.term === term && d.wordClass === cls);

test("verbs and adjectives deinflect to dictionary form", () => {
  expect(find("食べました", "食べる", "v1")?.reasons).toEqual(["politePast"]);
  expect(find("食べて", "食べる", "v1")?.reasons).toEqual(["te"]);
  expect(find("行った", "行く", "v5")?.reasons).toEqual(["past"]);
  expect(find("読んでいます", "読む", "v5")?.reasons).toEqual([
    "progressive",
    "polite",
  ]);
  expect(find("食べさせられた", "食べる", "v1")?.reasons).toEqual([
    "causative",
    "passive",
    "past",
  ]);
  expect(find("食べたくなかった", "食べる", "v1")?.reasons).toEqual([
    "want",
    "negative",
    "past",
  ]);
  expect(find("勉強しました", "勉強する", "vs")).toBeDefined();
  expect(find("来ない", "来る", "vk")).toBeDefined();
  expect(find("こなかった", "くる", "vk")).toBeDefined();
  expect(find("高くない", "高い", "adj")?.reasons).toEqual(["negative"]);
  expect(find("話せる", "話す", "v5")?.reasons).toEqual(["potential"]);
  expect(find("たべた", "たべる", "v1")).toBeDefined();
});

test("a dictionary form yields no bogus self match", () => {
  expect(find("食べる", "食べる", "v1")).toBeUndefined();
});
