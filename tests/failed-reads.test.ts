/**
 * What a reader is told after a short fault. An answer from "use cache" is kept for a week, so a read that failed must
 * never be kept like one that found nothing: the postcode page said "try again in a moment" and then went on saying it.
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { leftOut } from "@/data/db";
import { lookupPostcodeUk } from "@/data/postcode";

const kept = vi.hoisted(() => [] as string[]);
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: (life: string) => void kept.push(life), cacheTag: () => {} }));

beforeEach(() => void (kept.length = 0));
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const answering = (status: number, body: unknown) => vi.stubGlobal("fetch", async () => new Response(JSON.stringify(body), { status }));

describe("a postcode", () => {
  it("is asked for again after the service gave no answer", async () => {
    answering(503, { status: 503 });
    expect(await lookupPostcodeUk("SW1A 0AA")).toEqual({ ok: false, reason: "unavailable" });
    vi.stubGlobal("fetch", async () => Promise.reject(new Error("timed out")));
    expect(await lookupPostcodeUk("SW1A 0AA")).toEqual({ ok: false, reason: "unavailable" });
    expect(kept).toEqual(["seconds", "seconds"]);
  });

  it("that doesn't exist is remembered", async () => {
    answering(404, { status: 404, error: "Postcode not found" });
    expect(await lookupPostcodeUk("ZZ1 1ZZ")).toEqual({ ok: false, reason: "notFound" });
    expect(kept).toEqual(["pipeline"]);
  });
});

describe("a part that a page can do without", () => {
  it("is looked for again within a minute, and the log says nothing of what was asked", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const fault = Object.assign(new Error("Failed query: select … params: someone@example.com"), { cause: { code: "57P01" } });
    expect(await Promise.reject<string[]>(fault).catch(leftOut([]))).toEqual([]);
    expect(kept).toEqual(["minutes"]);
    expect(log.mock.calls).toEqual([["A read failed, so its part was left out:", "57P01"]]);
  });

  it("is never left out without a word", () => {
    const folder = path.join(process.cwd(), "src/data");
    const silent = readdirSync(folder).filter((f) => f.endsWith(".ts") && /\.catch\(\(\) =>/.test(readFileSync(path.join(folder, f), "utf8")));
    expect(silent).toEqual([]);
  });
});
