import { describe, expect, it } from "vitest";
import { inReadingOrder } from "./cites";

describe("the numbers of an overview's sources", () => {
  it("run in the order a reader meets them", () => {
    const n = inReadingOrder([[5, 10, 8], [12, 5], [3]], [1, 2, 3, 5, 8, 10, 12]);
    expect([5, 8, 10, 12, 3].map((x) => n.get(x))).toEqual([1, 2, 3, 4, 5]);
  });

  it("keep a number for a source that nothing cites, after the rest", () => {
    expect([...inReadingOrder([[2]], [1, 2, 3])]).toEqual([[2, 1], [1, 2], [3, 3]]);
  });
});
