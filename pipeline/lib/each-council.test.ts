import { describe, expect, it } from "vitest";
import { eachCouncil } from "./each-council";

function ctx() {
  const logs: string[] = [];
  const warns: string[] = [];
  return { logs, warns, log: (m: string) => void logs.push(m), warn: (m: string) => void warns.push(m), count: () => {} };
}

describe("eachCouncil", () => {
  it("reads every council and reports the slowest", async () => {
    const c = ctx();
    const seen: string[] = [];
    const r = await eachCouncil(c, [{ id: "a" }, { id: "b" }], async (x) => void seen.push(x.id));
    expect(seen.sort()).toEqual(["a", "b"]);
    expect(r.skipped).toEqual([]);
    expect(c.logs[0]).toMatch(/slowest councils/);
  });

  it("stops starting councils once the budget is spent and names the ones left", async () => {
    const c = ctx();
    const councils = Array.from({ length: 40 }, (_, i) => ({ id: `c${i}` }));
    const seen: string[] = [];
    const r = await eachCouncil(c, councils, async (x) => { seen.push(x.id); await new Promise((res) => setTimeout(res, 20)); }, 0.0005);
    expect(r.skipped.length).toBeGreaterThan(0);
    expect(seen.length + r.skipped.length).toBe(40);
    expect(c.warns[0]).toMatch(/not reached this run/);
  });
});
