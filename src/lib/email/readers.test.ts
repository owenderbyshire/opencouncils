import { getTableColumns } from "drizzle-orm";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { Db } from "@/db/client";
import { subscribers } from "@/db/schema";
import { siteLogin } from "@/db/site-login.fixture";
import { askToFollow, canSave, CONFIRM_CEILING_PER_HOUR, confirmReader, linkNotSent, saveChoices, stopReader, type Reader } from "./readers";

const address = "someone@example.test";
const oldham = { councils: ["oldham"], topics: ["housing"], keywords: ["damp"], instant: false };
const lately = new Date(Date.now() - 60_000).toISOString();
const earlier = new Date(Date.now() - 3_600_000).toISOString();

/** The database holding this reader, or nobody. */
function holding(reader: Partial<Record<keyof Reader, unknown>> | null, sentThisHour = 0) {
  const row = reader && Object.keys(getTableColumns(subscribers)).map((k) => (reader as Record<string, unknown>)[k] ?? null);
  return siteLogin((q) => (q.includes("count(*)") ? [[sentThisHour]] : (q.startsWith("select") || q.includes("returning")) && row ? [row] : []));
}
/** The last thing written, as column: value. Postgres takes a list as {"a","b"}. */
function written(sent: { query: string; params: unknown[] }[]) {
  const last = sent.filter((s) => /^(insert|update)/.test(s.query)).at(-1);
  const set = [...(last?.query.match(/set (.+) where/)?.[1] ?? "").matchAll(/"(\w+)" = \$(\d+)/g)];
  return Object.fromEntries(set.map((m) => [m[1], last!.params[Number(m[2]) - 1]]));
}
const following = { id: "r1", email: address, status: "active", councils: ["leeds"], topics: [], keywords: ["bins"], instant: true, confirmedAt: earlier };

afterEach(() => vi.restoreAllMocks());

describe("a sign-up", () => {
  it("is saved with its choices waiting", async () => {
    const { db, sent } = holding(null);
    expect(await askToFollow(db, address, oldham, "en")).toMatchObject({ isNew: true });
    expect(sent.at(-1)!.query).toMatch(/^insert into "subscribers"/);
    expect(sent.at(-1)!.params).toEqual(expect.arrayContaining([address, "pending"]));
  });

  it("asked for again before the link is used waits for the same link", async () => {
    const { db, sent } = holding({ ...following, pendingCouncils: ["leeds"], pendingTopics: [], pendingKeywords: ["bins"], pendingInstant: true, confirmSentAt: lately });
    expect(await askToFollow(db, address, oldham, "en")).toBe("sent already");
    expect(written(sent)).toEqual({ pending_councils: '{"leeds","oldham"}', pending_topics: '{"housing"}', pending_keywords: '{"bins","damp"}', pending_instant: true });
  });

  it("gets its own email once the last link has been used, or is ten minutes old", async () => {
    expect(await askToFollow(holding({ ...following, confirmSentAt: lately }).db, address, oldham, "en")).toEqual({ send: "r1", isNew: false });
    expect(await askToFollow(holding({ ...following, pendingCouncils: ["leeds"], confirmSentAt: earlier }).db, address, oldham, "en")).toEqual({ send: "r1", isNew: false });
  });

  it("whose email may not have gone can ask again at once, and still counts among the hour's", async () => {
    const { db, sent } = holding(following);
    await linkNotSent(db, "r1");
    const at = String(written(sent).confirm_sent_at);
    expect(Date.now() - Date.parse(at)).toBeLessThan(3_600_000);
    expect(await askToFollow(holding({ ...following, pendingCouncils: ["leeds"], confirmSentAt: at }).db, address, oldham, "en")).toEqual({ send: "r1", isNew: false });
  });

  it("waits when the site has sent as many confirmations as it may in an hour", async () => {
    const { db, sent } = holding(null, CONFIRM_CEILING_PER_HOUR);
    expect(await askToFollow(db, address, oldham, "en")).toBe("busy");
    expect(sent.some((s) => s.query.startsWith("insert"))).toBe(false);
  });
});

describe("the link in the confirmation email", () => {
  const waiting = { pendingCouncils: ["oldham"], pendingTopics: ["housing"], pendingKeywords: ["damp"], pendingInstant: false };

  it("adds to what someone already gets", async () => {
    const { db, sent } = holding({ ...following, ...waiting });
    expect(await confirmReader(db, "r1")).toBe("saved");
    expect(written(sent)).toMatchObject({ status: "active", councils: '{"leeds","oldham"}', topics: '{"housing"}', keywords: '{"bins","damp"}', instant: true, pending_councils: null, pending_keywords: null });
  });

  it("starts afresh for someone who had stopped", async () => {
    const { db, sent } = holding({ ...following, ...waiting, status: "stopped" });
    expect(await confirmReader(db, "r1")).toBe("saved");
    expect(written(sent)).toMatchObject({ status: "active", councils: '{"oldham"}', keywords: '{"damp"}', instant: false });
  });

  it("says when the reader's list had no room for everything, and drops nothing they followed", async () => {
    const nine = Array.from({ length: 9 }, (_, i) => `word ${i + 1}`);
    const nearly = holding({ ...following, ...waiting, keywords: nine, pendingKeywords: ["damp", "potholes"] });
    expect(await confirmReader(nearly.db, "r1")).toBe("full");
    expect(written(nearly.sent).keywords).toBe(`{${[...nine, "damp"].map((w) => `"${w}"`).join(",")}}`);
    const again = holding({ ...following, ...waiting, keywords: [...nine, "damp"] });
    expect(await confirmReader(again.db, "r1")).toBe("saved");
  });

  it("used again changes nothing, and can't restart emails someone stopped", async () => {
    const active = holding(following);
    expect(await confirmReader(active.db, "r1")).toBe("saved");
    const stopped = holding({ ...following, status: "stopped" });
    expect(await confirmReader(stopped.db, "r1")).toBe("unknown");
    expect(written(active.sent)).toEqual({});
    expect(written(stopped.sent)).toEqual({});
  });
});

describe("a save the database refuses", () => {
  const refuses = {
    transaction: () => Promise.reject(new Error(`Failed query: insert into subscribers\nparams: ${address}`, { cause: new Error("permission denied for table subscribers") })),
  } as unknown as Db;

  it("is not called done, and keeps the address out of the log", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    expect(await askToFollow(refuses, address, oldham, "en")).toBe("failed");
    expect(await confirmReader(refuses, "r1")).toBe("failed");
    expect(await saveChoices(refuses, "r1", oldham, "en")).toBe("failed");
    expect(await stopReader(refuses, "r1")).toBe("failed");
    expect(await canSave(refuses)).toBe(false);
    expect(log.mock.calls.map((c) => c[0])).toEqual(["sign-up", "confirmation", "choices", "stop", "check of the sign-ups table"].map((w) => `${w} not saved: permission denied for table subscribers`));
  });

  it("is told apart from a link for someone we don't hold", async () => {
    expect(await confirmReader(holding(null).db, "nobody")).toBe("unknown");
    expect(await saveChoices(holding(null).db, "nobody", oldham, "en")).toBe("unknown");
    expect(await stopReader(holding(null).db, "nobody")).toBe("unknown");
    expect(await stopReader(holding(following).db, "r1")).toBe("saved");
  });
});
