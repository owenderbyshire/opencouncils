import { describe, expect, it } from "vitest";
import { ACTIVE_COUNCILS } from "../../data/curated/councils";
import { historyReadBefore, noReportsKey } from "../lib/history-marks";
import { PartialFailure, type JobContext } from "../lib/job";
import { PIPELINE_RELAY_HOSTS } from "../../src/lib/relay-hosts";
import { ASIDE_KEY, HISTORY_AT_ONCE, HISTORY_FROM, HISTORY_GRACE_MINUTES, HISTORY_TRIES, HISTORY_MINUTES, nextRelayWindow, nextWindow, runHistory, throughRelay, WINDOW_DAYS, type HistoryDeps, type WindowResult } from "./history";

describe("a relayed council's history, a quarter at a time", () => {
  it("reads the quarter before the earliest date read, and stops at HISTORY_FROM", () => {
    expect(nextRelayWindow("2026-10-11")).toEqual({ from: "2026-07-11", to: "2026-10-10" });
    expect(nextRelayWindow("2022-01-15")).toEqual({ from: HISTORY_FROM, to: "2022-01-14" });
    expect(nextRelayWindow(HISTORY_FROM)).toBeNull();
    expect(nextRelayWindow("2021-06-01")).toBeNull();
  });

  it("knows which councils go through the relay", () => {
    const caerphilly = ACTIVE_COUNCILS.find((c) => c.id === "caerphilly");
    expect(caerphilly && throughRelay(caerphilly)).toBe(true);
    // Anglesey's firewall refuses outright, so the relay is not used for it.
    const anglesey = ACTIVE_COUNCILS.find((c) => c.id === "anglesey");
    expect(anglesey && throughRelay(anglesey)).toBe(false);
    expect(throughRelay({ moderngovBase: "https://cardiff.moderngov.co.uk" })).toBe(false);
    expect(throughRelay({ moderngovBase: null })).toBe(false);
    expect(throughRelay({ moderngovBase: "not a url" })).toBe(false);
  });

  it("takes about five years in twenty quarters", () => {
    let reached = "2026-10-11";
    let runs = 0;
    for (let w = nextRelayWindow(reached); w; w = nextRelayWindow(reached)) {
      reached = w.from;
      runs++;
    }
    expect(reached).toBe(HISTORY_FROM);
    expect(runs).toBeGreaterThanOrEqual(19);
    expect(runs).toBeLessThanOrEqual(21);
  });
});

/** A job context that keeps its state in memory, and a clock the test moves. */
function setUp(councils: HistoryDeps["councils"], opts: { held?: string[]; earliest?: Record<string, string>; minutesPerWindow?: number; noCommittees?: string[]; fail?: (council: string, from: string, stopAt: number, now: number) => WindowResult | Error | null } = {}) {
  const state = new Map<string, unknown>();
  const logs: string[] = [];
  const warnings: string[] = [];
  const stats: Record<string, number | string> = {};
  const reads: Array<{ council: string; from: string; to: string }> = [];
  let clock = Date.parse("2026-12-14T00:45:00Z");
  let running = 0;
  let most = 0;
  const ctx = {
    db: null as never,
    args: {} as Record<string, string | boolean>,
    log: (m: string) => void logs.push(m),
    warn: (m: string) => void warnings.push(m),
    stats,
    count: (k: string, by = 1) => void (stats[k] = (Number(stats[k]) || 0) + by),
    getState: async <T,>(k: string) => (state.get(k) as T) ?? null,
    setState: async (k: string, v: unknown) => void state.set(k, v),
    touched: new Set<string>(),
  } satisfies JobContext;
  const deps: HistoryDeps = {
    councils,
    held: async () => new Set(opts.held ?? []),
    earliestRead: async (c) => opts.earliest?.[c] ?? null,
    committees: async (c) => (opts.noCommittees?.includes(c) ? 0 : 12),
    read: async (council, from, to, stopAt) => {
      running++;
      most = Math.max(most, running);
      await Promise.resolve();
      reads.push({ council, from, to });
      clock += (opts.minutesPerWindow ?? 0) * 60_000;
      running--;
      const bad = opts.fail?.(council, from, stopAt, clock) ?? null;
      if (bad instanceof Error) throw bad;
      return bad ?? { failed: null };
    },
    now: () => clock,
    today: () => "2026-12-14",
  };
  return { ctx, deps, state, logs, warnings, stats, reads, most: () => most };
}

const relayHost = [...PIPELINE_RELAY_HOSTS][0];
const plain = (id: string) => ({ id, moderngovBase: `https://${id}.moderngov.co.uk` });

describe("the history run", () => {
  it("reads a council a year at a time, newest first, back to HISTORY_FROM, then counts it done", async () => {
    const t = setUp([plain("leeds")], { earliest: { leeds: "2026-10-27" } });
    await runHistory(t.ctx, t.deps);
    expect(t.reads[0]).toEqual({ council: "leeds", from: "2025-10-26", to: "2026-10-26" });
    expect(t.reads.at(-1)?.from).toBe(HISTORY_FROM);
    // No day is read twice and none is left out.
    for (let i = 1; i < t.reads.length; i++) expect(nextWindow(t.reads[i - 1].from, WINDOW_DAYS)).toEqual({ from: t.reads[i].from, to: t.reads[i].to });
    expect(t.reads.length).toBe(5);
    expect(t.state.get("history-done-2021-11")).toEqual(["leeds"]);
    // A second run has nothing to do.
    await runHistory(t.ctx, t.deps);
    expect(t.reads.length).toBe(5);
  });

  it("marks where the reading without reports began, once, so summaries stop there", async () => {
    const t = setUp([plain("leeds")], { earliest: { leeds: "2026-10-27" } });
    expect(await historyReadBefore(t.ctx, "leeds")).toBeNull();
    await runHistory(t.ctx, t.deps);
    expect(t.state.get(noReportsKey("leeds"))).toBe("2026-10-27");
    expect(await historyReadBefore(t.ctx, "leeds")).toBe("2026-10-27");
    t.state.set(noReportsKey("leeds"), "not a date");
    expect(await historyReadBefore(t.ctx, "leeds")).toBeNull();
  });

  it("starts four weeks back for a council with nothing read yet", async () => {
    const t = setUp([plain("leeds")]);
    await runHistory(t.ctx, t.deps);
    expect(t.reads[0].to).toBe("2026-11-15");
  });

  it("stops starting windows when its time is spent, and carries on from there on the next run", async () => {
    const councils = ["a", "b", "c", "d", "e", "f"].map(plain);
    // Each window takes an hour of the test's clock: four hours allow about four windows.
    const t = setUp(councils, { earliest: Object.fromEntries(councils.map((c) => [c.id, "2026-10-27"])), minutesPerWindow: 60 });
    await runHistory(t.ctx, t.deps);
    const first = t.reads.length;
    expect(first).toBeGreaterThanOrEqual(HISTORY_MINUTES / 60);
    // Councils already reading when the time ran out finish their window, and no more.
    expect(first).toBeLessThanOrEqual(HISTORY_MINUTES / 60 + HISTORY_AT_ONCE);
    expect(t.logs.some((l) => /councils wait for the next run/.test(l))).toBe(true);
    expect(t.most()).toBeLessThanOrEqual(HISTORY_AT_ONCE);
    // The next runs read only what is left: every council ends with each window read once.
    for (let run = 0; run < 12; run++) await runHistory(t.ctx, t.deps);
    expect(t.reads.length).toBe(councils.length * 5);
    expect(new Set(t.reads.map((r) => `${r.council} ${r.from}`)).size).toBe(t.reads.length);
    expect((t.state.get("history-done-2021-11") as string[]).sort()).toEqual(councils.map((c) => c.id));
  });

  it("honours --minutes", async () => {
    const t = setUp([plain("a")], { earliest: { a: "2026-10-27" }, minutesPerWindow: 60 });
    t.ctx.args.minutes = "30";
    await runHistory(t.ctx, t.deps);
    expect(t.reads.length).toBe(1);
  });

  it("gives every relayed council one quarter a run, and reads the other councils in the same run", async () => {
    const relayed = [{ id: "r1", moderngovBase: `https://${relayHost}` }, { id: "r2", moderngovBase: `https://${relayHost}` }];
    const t = setUp([...relayed, plain("leeds")], { earliest: { r1: "2026-10-27", r2: "2026-10-27", leeds: "2026-10-27" } });
    await runHistory(t.ctx, t.deps);
    expect(t.reads.filter((r) => r.council === "r1")).toEqual([{ council: "r1", from: "2026-07-27", to: "2026-10-26" }]);
    expect(t.reads.filter((r) => r.council === "r2")).toHaveLength(1);
    expect(t.reads.filter((r) => r.council === "leeds")).toHaveLength(5);
    // A relayed council carries on from the place it had before this change (the same key).
    expect(t.state.get("history-relay-r1")).toBe("2026-07-27");
  });

  it("leaves a council whose history is held alone", async () => {
    const t = setUp([plain("cardiff"), plain("leeds")], { held: ["cardiff"], earliest: { leeds: "2026-10-27" } });
    await runHistory(t.ctx, t.deps);
    expect(t.reads.every((r) => r.council === "leeds")).toBe(true);
  });

  it("keeps a council's place when its calendar or meetings could not be read, reads the others, and says so", async () => {
    const t = setUp([plain("shut"), plain("leeds")], {
      earliest: { shut: "2026-10-27", leeds: "2026-10-27" },
      fail: (c) => (c === "shut" ? { failed: "30 of 40 calendars could not be fetched" } : null),
    });
    await expect(runHistory(t.ctx, t.deps)).rejects.toBeInstanceOf(PartialFailure);
    expect(t.reads.filter((r) => r.council === "shut")).toHaveLength(1);
    expect(t.state.has("history-relay-shut")).toBe(false);
    expect(t.state.has(noReportsKey("shut"))).toBe(false);
    expect(t.reads.filter((r) => r.council === "leeds")).toHaveLength(5);
    expect(t.state.get("history-done-2021-11")).toEqual(["leeds"]);
    expect(t.warnings[0]).toMatch(/shut: meetings from .* not read .*keeps its place/);
  });

  it("sets a council aside after three failed runs, stops asking its site, and starts afresh with --council", async () => {
    let refuse = true;
    const t = setUp([plain("shut")], { earliest: { shut: "2026-10-27" }, fail: () => (refuse ? new Error("HTTP 403") : null) });
    for (let run = 0; run < HISTORY_TRIES; run++) await expect(runHistory(t.ctx, t.deps)).rejects.toThrow(/shut: HTTP 403/);
    expect(t.reads).toHaveLength(HISTORY_TRIES);
    expect(Object.keys(t.state.get(ASIDE_KEY) as object)).toEqual(["shut"]);
    expect(t.warnings.at(-1)).toMatch(/set aside/);
    // Later runs leave its site alone, name it, and do not fail for it.
    await runHistory(t.ctx, t.deps);
    expect(t.reads).toHaveLength(HISTORY_TRIES);
    expect(t.logs.at(-1)).toMatch(/set aside, history not read: shut \(2025-10-26 to 2026-10-26: HTTP 403\)/);
    expect(t.logs.join("\n")).not.toMatch(/every council's history is in/);
    expect(t.state.has("history-done-2021-11") ? t.state.get("history-done-2021-11") : []).toEqual([]);
    // Asked for by name once its site answers again: read in full.
    refuse = false;
    t.ctx.args.council = "shut";
    await runHistory(t.ctx, t.deps);
    expect(t.reads).toHaveLength(HISTORY_TRIES + 5);
    expect(t.state.get(ASIDE_KEY)).toEqual({});
    expect(t.state.get("history-done-2021-11")).toEqual(["shut"]);
  });

  it("forgets earlier failures once a window is read, and one council's error never stops another", async () => {
    let n = 0;
    const t = setUp([plain("flaky"), plain("leeds")], {
      earliest: { flaky: "2026-10-27", leeds: "2026-10-27" },
      fail: (c) => (c === "flaky" && n++ < 2 ? new Error("connection reset") : null),
    });
    await expect(runHistory(t.ctx, t.deps)).rejects.toThrow(/1 problems/);
    expect(t.reads.filter((r) => r.council === "leeds")).toHaveLength(5);
    await expect(runHistory(t.ctx, t.deps)).rejects.toThrow(/flaky: connection reset/);
    await runHistory(t.ctx, t.deps);
    expect(t.state.get("history-tries-flaky")).toBe(0);
    expect((t.state.get("history-done-2021-11") as string[]).sort()).toEqual(["flaky", "leeds"]);
    expect(t.state.get(ASIDE_KEY) ?? {}).toEqual({});
  });

  it("never counts a council with no committees held as read, forgets what an earlier run recorded, and sets it aside", async () => {
    const relayed = { id: "empty", moderngovBase: `https://${relayHost}` };
    const t = setUp([relayed, plain("none"), plain("leeds")], { noCommittees: ["empty", "none"], earliest: { leeds: "2026-10-27" } });
    // An earlier run "read" the relayed council's quarters with no committee to ask about, down to the start.
    t.state.set("history-relay-empty", HISTORY_FROM);
    for (let run = 0; run < HISTORY_TRIES; run++) await expect(runHistory(t.ctx, t.deps)).rejects.toThrow(/no committees held/);
    expect(t.reads.every((r) => r.council === "leeds")).toBe(true);
    expect(t.state.get("history-relay-empty")).toBe("");
    expect(t.state.has(noReportsKey("none"))).toBe(false);
    expect(Object.keys(t.state.get(ASIDE_KEY) as object).sort()).toEqual(["empty", "none"]);
    expect(t.state.get("history-done-2021-11")).toEqual(["leeds"]);
    // Once its committees are held and someone asks for it, it is read from the right place.
    t.deps.committees = async () => 12;
    t.ctx.args.council = "none";
    await runHistory(t.ctx, t.deps);
    const read = t.reads.filter((r) => r.council === "none");
    expect(read[0].to).toBe("2026-11-15");
    expect(read.at(-1)?.from).toBe(HISTORY_FROM);
    expect(t.state.get(ASIDE_KEY)).toEqual({ empty: expect.stringContaining("no committees held") });
  });

  it("gives a window ten minutes past the run's time, then keeps what was read without counting the window or blaming the site", async () => {
    let first = true;
    const t = setUp([plain("slow")], {
      earliest: { slow: "2026-10-27" },
      minutesPerWindow: 300,
      // The stand-in reader says it ran out of time when the clock has passed the moment it was given.
      fail: (_c, _from, stopAt, now) => (first && now > stopAt ? ((first = false), { failed: null, outOfTime: true }) : null),
    });
    const start = t.deps.now();
    await runHistory(t.ctx, t.deps);
    expect(t.reads).toHaveLength(1);
    expect(t.stats.windowsCutShort).toBe(1);
    expect(t.state.has("history-relay-slow")).toBe(false);
    expect(t.state.has("history-tries-slow")).toBe(false);
    expect(t.logs.some((l) => /slow: time spent part way/.test(l))).toBe(true);
    // The moment handed to the reader is the run's time plus the grace.
    let seen = 0;
    t.deps.read = async (_c, _f, _t, stopAt) => ((seen = stopAt), { failed: null });
    t.ctx.args.minutes = "30";
    const again = t.deps.now();
    await runHistory(t.ctx, t.deps);
    expect(seen).toBe(again + (30 + HISTORY_GRACE_MINUTES) * 60_000);
    expect(again).toBeGreaterThan(start);
    // The same window was asked for again, and this time it counts.
    expect(t.state.get("history-relay-slow")).toBe(HISTORY_FROM);
  });

  it("reads only the council asked for with --council", async () => {
    const t = setUp([plain("leeds"), plain("york")], { earliest: { leeds: "2026-10-27", york: "2026-10-27" } });
    t.ctx.args.council = "york";
    await runHistory(t.ctx, t.deps);
    expect(new Set(t.reads.map((r) => r.council))).toEqual(new Set(["york"]));
  });
});
