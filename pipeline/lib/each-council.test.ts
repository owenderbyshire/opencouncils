import { describe, expect, it } from "vitest";
import { eachCouncil } from "./each-council";
import { COUNCILS_AT_ONCE } from "./util";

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

  const councils = Array.from({ length: 40 }, (_, i) => ({ id: `c${i}` }));

  it("reads the others when one breaks off, and still ends as failed", async () => {
    const c = ctx();
    const seen: string[] = [];
    const read = eachCouncil(c, councils, async (x) => {
      if (x.id === "c3") throw new Error("lost its connection\nand more");
      seen.push(x.id);
    });
    await expect(read).rejects.toThrow("lost its connection");
    expect(seen).toHaveLength(39);
    expect(c.warns).toEqual(["c3: broke off, and is left for the next run: Error: lost its connection"]);
  });

  it("starts no more once as many have broken off as it reads at a time", async () => {
    const c = ctx();
    const read = eachCouncil(c, councils, async () => {
      throw new Error("no connection");
    });
    await expect(read).rejects.toThrow("no connection");
    expect(c.warns).toHaveLength(COUNCILS_AT_ONCE);
  });
});
