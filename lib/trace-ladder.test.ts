import { expect, test } from "bun:test";

import { queueRecallAfterTrace } from "./trace-ladder";

test("new items are traced in a small batch, then recalled in order", () => {
  let queue = ["A", "B", "C", "D"];
  // Trace A, B, C one after another (all new)
  queue = queueRecallAfterTrace(queue, 0);
  queue = queueRecallAfterTrace(queue, 1);
  queue = queueRecallAfterTrace(queue, 2);
  expect(queue).toEqual(["A", "B", "C", "A", "B", "C", "D"]);

  // At the end of the queue the recall comes straight after the trace
  expect(queueRecallAfterTrace(["A", "B"], 1)).toEqual(["A", "B", "B"]);
});
