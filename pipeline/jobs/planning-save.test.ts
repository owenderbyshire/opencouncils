import { describe, expect, it } from "vitest";
import { oncePerName } from "./planning";

describe("oncePerName", () => {
  it("keeps one record for each reference: the decided one, or the later decision", () => {
    const got = oncePerName([{ name: "A/1", decidedDate: "2026-10-01" }, { name: "A/1", decidedDate: null }, { name: "A/2", decidedDate: "2026-09-01" }, { name: "A/2", decidedDate: "2026-11-01" }, { name: "A/3" }]);
    expect(got).toEqual([{ name: "A/1", decidedDate: "2026-10-01" }, { name: "A/2", decidedDate: "2026-11-01" }, { name: "A/3" }]);
  });
});
