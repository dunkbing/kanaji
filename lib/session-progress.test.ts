import { describe, expect, test } from "bun:test";

import { sessionItems, sessionProgress } from "./session-progress";

const id = (c: string) => c;

describe("sessionProgress", () => {
  test("counts characters, not turns, through trace → recall and a repeat", () => {
    // 日 traced, 一 traced, 日 recall, 国 traced, 一 recall, 国 recall, then 一 repeated
    const turns = ["日", "一", "日", "国", "一", "国", "一"];
    const seen = turns.map((_, i) => sessionProgress(turns, i, id));
    expect(seen.map((p) => p.total)).toEqual([3, 3, 3, 3, 3, 3, 3]);
    expect(seen.map((p) => p.done)).toEqual([0, 0, 0, 1, 1, 1, 2]);
    expect(sessionProgress(turns, turns.length, id)).toEqual({
      done: 3,
      total: 3,
    });
  });

  test("an item waiting in the repeat queue is not done", () => {
    expect(sessionProgress(["あ", "い"], 2, id, ["あ"])).toEqual({
      done: 1,
      total: 2,
    });
  });

  test("sessionItems lists each item once and marks the finished ones", () => {
    const turns = ["日", "一", "日", "国"];
    expect(sessionItems(turns, 3, id, id, ["一"])).toEqual([
      { key: "日", label: "日", done: true },
      { key: "一", label: "一", done: false },
      { key: "国", label: "国", done: false },
    ]);
  });
});
