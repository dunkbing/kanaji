import { expect, test } from "bun:test";

import { evaluateStroke, gradeStroke } from "./strokeEvaluator";

test("a borderline stroke passes on Lenient and Normal but fails on Strict", () => {
  // Right shape, drawn 30 units below the reference horizontal stroke
  const points = Array.from({ length: 30 }, (_, i) => ({
    x: 20 + (70 * i) / 29,
    y: 80,
  }));
  const { error } = evaluateStroke(points, "M20,50 L90,50", 109);

  expect(gradeStroke(error, "lenient")).toBe("correct");
  expect(gradeStroke(error, "normal")).toBe("correct");
  expect(gradeStroke(error, "strict")).not.toBe("correct");
});
