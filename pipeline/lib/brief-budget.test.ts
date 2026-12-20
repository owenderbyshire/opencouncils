import { describe, expect, it } from "vitest";
import { BRIEFS_MONTHLY_BUDGET_GBP, briefRoomPence, callPence } from "./brief-budget";

describe("the overviews' monthly cap", () => {
  it("is £25, set in code", () => {
    expect(BRIEFS_MONTHLY_BUDGET_GBP).toBe(25);
  });
  it("counts the larger of the ledger and what the overviews record, and stops short of the cap", () => {
    expect(briefRoomPence(0, 0)).toBe(2460);
    expect(briefRoomPence(1000, 400)).toBe(1460);
    expect(briefRoomPence(400, 1000)).toBe(1460);
    expect(briefRoomPence(2470, 0)).toBeLessThanOrEqual(0);
  });
  it("adds each web search to a call's token cost", () => {
    const tokens = callPence("claude-sonnet-5-5", { input_tokens: 1_000_000, output_tokens: 0 });
    expect(tokens).toBeCloseTo(160);
    expect(callPence("claude-sonnet-5-5", { input_tokens: 1_000_000, output_tokens: 0, server_tool_use: { web_search_requests: 5 } })).toBeCloseTo(164);
  });
});
