import { eq } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { oldAddressesDeletedSince } from "../../src/data/privacy";
import type { Db } from "../../src/db/client";
import * as schema from "../../src/db/schema";
import { ukToday } from "../../src/i18n/format";
import { expireSubscribersJob } from "../jobs/expire-subscribers";
import { EXPIRY_STATE, type ExpiryState, promiseBroken, promiseHolds, seenStopped, stoppedFor, tooMany } from "./expire-subscribers";
import type { JobContext } from "./job";
import { addDays } from "./util";

/** The database the website reads: the one these tests make. */
const site = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
vi.mock("@/db", () => ({ getDb: () => site.db }));

describe("when a reader stopped", () => {
  it("is the day they were first seen to have stopped", () => {
    expect(seenStopped({ a: "2026-12-01", b: "2026-12-02" }, ["a", "c"], "2026-12-29")).toEqual({ a: "2026-12-01", c: "2026-12-29" });
  });
  it("is long enough ago from the last of the days we keep", () => {
    expect(stoppedFor({ a: "2026-12-01", b: "2026-12-02", c: "2026-12-03" }, 27, "2026-12-29")).toEqual(["a", "b"]);
  });
});

describe("the 30 days in the privacy notice", () => {
  const holds = (stopped: Record<string, string>, today: string, on: string | null = "2026-12-29") => promiseHolds({ on, since: null, stopped }, today);
  it("hold at once when nobody had stopped before deleting was switched on", () => {
    expect(holds({}, "2026-12-29")).toBe(true);
    expect(holds({ later: "2026-12-30" }, "2026-12-30")).toBe(true);
  });
  it("wait for anybody who had, because nobody knows how long ago that was", () => {
    expect(holds({ before: "2026-12-29", later: "2026-12-30" }, "2026-12-30")).toBe(false);
    expect(holds({ before: "2026-12-29" }, "2027-01-24")).toBe(false);
  });
  it("hold after 27 days, when only someone owed something can be left", () => {
    expect(holds({ owed: "2026-12-29" }, "2027-01-25")).toBe(true);
  });
  it("never hold while nothing is deleted", () => {
    expect(holds({}, "2027-01-25", null)).toBe(false);
  });
});

it("asks for a person when many more than usual are due", () => {
  expect(tooMany(50, 60)).toBe(false); // a handful of readers, most of them old sign-ups
  expect(tooMany(51, 60)).toBe(true);
  expect(tooMany(200, 10_000)).toBe(false);
});

// Runs where a test database is given (TEST_DATABASE_URL), as in the checks on GitHub. Made-up readers throughout.
const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("deleting old addresses", () => {
  const today = ukToday();
  const ago = (days: number) => new Date(Date.now() - days * 86_400_000);
  const day = (days: number) => addDays(today, -days);
  let admin: postgres.Sql;
  let client: postgres.Sql;
  let db: Db;

  beforeAll(async () => {
    admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin`drop database if exists expire_subscribers_test`;
    await admin`create database expire_subscribers_test`;
    const at = new URL(url!);
    at.pathname = "/expire_subscribers_test";
    client = postgres(at.toString(), { max: 1, onnotice: () => {} });
    db = drizzle(client, { schema }) as unknown as Db;
    site.db = db;
    await migrate(drizzle(client), { migrationsFolder: "drizzle" });
  }, 60_000);
  afterAll(async () => {
    await client.end();
    await admin`drop database if exists expire_subscribers_test`;
    await admin.end();
  });
  beforeEach(() => client`truncate subscribers, monitors, briefing_credits, briefing_orders, alert_log, acquisition, pipeline_state`);

  const reader = (id: string, r: Partial<typeof schema.subscribers.$inferInsert> = {}) =>
    db.insert(schema.subscribers).values({ id, email: `${id}@example.test`, status: "stopped", createdAt: ago(200), ...r });
  const left = async () => (await db.select({ id: schema.subscribers.id }).from(schema.subscribers)).map((r) => r.id).sort();

  const keep = (state: ExpiryState) =>
    db.insert(schema.pipelineState).values({ key: EXPIRY_STATE, value: state }).onConflictDoUpdate({ target: schema.pipelineState.key, set: { value: state } });
  /** What the job keeps from one night to the next. */
  const kept = async (): Promise<ExpiryState | null> =>
    ((await db.select().from(schema.pipelineState).where(eq(schema.pipelineState.key, EXPIRY_STATE)))[0]?.value as ExpiryState | undefined) ?? null;

  /** Runs the job on what it kept from the night before. Gives what it keeps now, what it said and what it counted. */
  async function run(before: ExpiryState | null, args: Record<string, true> = {}) {
    if (before) await keep(before);
    const said: string[] = [];
    const counted: Record<string, number> = {};
    const touched = new Set<string>();
    const ctx = {
      db,
      args,
      touched,
      log: (m: string) => said.push(m),
      count: (k: string, n = 1) => (counted[k] = (counted[k] ?? 0) + n),
      getState: kept,
      setState: async (_: string, v: unknown) => void (await keep(v as ExpiryState)),
    } as unknown as JobContext;
    await expireSubscribersJob.run(ctx);
    return { state: await kept(), said: said.join(" "), counted, touched };
  }
  /** Switched on and deleting for 40 days, with each of these readers stopped 28 days ago. */
  const night = (...ids: string[]): ExpiryState => ({ on: day(40), since: day(40), stopped: Object.fromEntries(ids.map((id) => [id, day(28)])) });

  it("takes sign-ups nobody confirmed, and leaves the recent ones and every reader", async () => {
    await reader("old", { status: "pending", confirmSentAt: ago(28) });
    await reader("never-sent", { status: "pending", createdAt: ago(28) });
    await reader("asked-again", { status: "pending", confirmSentAt: ago(20) });
    await reader("reading", { status: "active", confirmSentAt: ago(300), confirmedAt: ago(300) });
    expect((await run(night())).counted).toEqual({ due: 2, held: 4, deleted: 2 });
    expect(await left()).toEqual(["asked-again", "reading"]);
  });

  it("takes readers 27 days after they were first seen to have stopped", async () => {
    await reader("long-ago");
    await reader("lately");
    await reader("just-now");
    await reader("back-again", { status: "active" });
    const { state } = await run({ ...night(), stopped: { "long-ago": day(27), lately: day(26), "back-again": day(100) } });
    expect(await left()).toEqual(["back-again", "just-now", "lately"]);
    expect(state).toEqual({ ...night(), stopped: { lately: day(26), "just-now": today } });
  });

  it("waits for someone who stopped and has asked to start again", async () => {
    await reader("waiting", { pendingTopics: ["housing"], confirmSentAt: ago(2) });
    await reader("never-did", { pendingTopics: ["housing"], confirmSentAt: ago(28) });
    await run(night("waiting", "never-did"));
    expect(await left()).toEqual(["waiting"]);
  });

  it("keeps anyone still owed what they paid for", async () => {
    const owed = ["being-written", "card-failed", "credit-left", "not-sent", "paid-to-month-end", "paying"];
    for (const id of owed) await reader(id);
    await db.insert(schema.monitors).values([
      { subscriberId: "paying", plan: "one", status: "active", stripeSubscriptionId: "sub_1" },
      { subscriberId: "card-failed", plan: "one", status: "past_due", stripeSubscriptionId: "sub_2" },
      { subscriberId: "paid-to-month-end", plan: "one", status: "cancelled", stripeSubscriptionId: "sub_3", paidUntil: ago(-5) },
    ]);
    await db.insert(schema.briefingCredits).values([
      { subscriberId: "credit-left", delta: 6, reason: "purchase", stripeSession: "cs_1" },
      { subscriberId: "credit-left", delta: -1, reason: "order", orderId: "B1" },
      { subscriberId: "being-written", delta: 1, reason: "purchase", stripeSession: "cs_2" },
      { subscriberId: "being-written", delta: -1, reason: "order", orderId: "B2" },
    ]);
    await db.insert(schema.briefingOrders).values([
      { id: "B2", subscriberId: "being-written", kind: "council", subject: "leeds", status: "queued" },
      { id: "B3", subscriberId: "not-sent", kind: "council", subject: "leeds", status: "done" },
    ]);
    await run(night(...owed));
    expect(await left()).toEqual(owed);
  });

  it("deletes what we kept about a reader with them, and leaves the record of what they paid", async () => {
    await reader("gone");
    await reader("reading", { status: "active" });
    await db.insert(schema.monitors).values({ subscriberId: "gone", plan: "one", status: "cancelled", stripeSubscriptionId: "sub_1", paidUntil: ago(60) });
    await db.insert(schema.briefingCredits).values([
      { subscriberId: "gone", delta: 1, reason: "purchase", stripeSession: "cs_1" },
      { subscriberId: "gone", delta: -1, reason: "order", orderId: "B1" },
    ]);
    await db.insert(schema.briefingOrders).values({ id: "B1", subscriberId: "gone", kind: "council", subject: "leeds", status: "done", emailedAt: ago(90) });
    await db.insert(schema.alertLog).values([
      { subscriberId: "gone", key: "week:1" },
      { subscriberId: "reading", key: "week:1" },
    ]);
    await db.insert(schema.acquisition).values([
      { stage: "signup", product: "weekly", ref: "gone", utmSource: "linkedin" },
      { stage: "signup", product: "weekly", ref: "reading", utmSource: "linkedin" },
      { stage: "paid", product: "monitor", ref: "cs_1" },
    ]);
    await run(night("gone"));
    expect(await left()).toEqual(["reading"]);
    expect((await db.select().from(schema.alertLog)).map((r) => r.subscriberId)).toEqual(["reading"]);
    expect((await db.select().from(schema.acquisition)).map((r) => r.ref).sort()).toEqual(["cs_1", "reading"]);
    expect(await db.$count(schema.monitors)).toBe(1);
    expect(await db.$count(schema.briefingCredits)).toBe(2);
    expect(await db.$count(schema.briefingOrders)).toBe(1);
  });

  it("deletes a monitor that was given, with its reader", async () => {
    await reader("given");
    await db.insert(schema.monitors).values({ subscriberId: "given", plan: "one", status: "granted" });
    await run(night("given"));
    expect(await left()).toEqual([]);
    expect(await db.$count(schema.monitors)).toBe(0);
  });

  it("does nothing until it is switched on, and only looks with --dry", async () => {
    await reader("old", { status: "pending", confirmSentAt: ago(60) });
    await reader("stopped");
    expect((await run(null)).state).toBeNull();
    const looked = await run(null, { dry: true });
    expect(looked.state).toBeNull();
    expect(looked.counted).toEqual({ due: 1, held: 2 });
    expect(await left()).toEqual(["old", "stopped"]);

    expect((await run(null, { on: true })).state).toEqual({ on: today, since: null, stopped: { stopped: today } });
    expect(await left()).toEqual(["stopped"]);
    expect((await run(await kept(), { off: true })).state).toEqual({ on: null, since: null, stopped: { stopped: today } });
  });

  it("does nothing when what it is told is misspelt", async () => {
    await reader("old", { status: "pending", confirmSentAt: ago(60) });
    for (const args of [{ "on:": true }, { "delete:": true }, { "dry:": true }] as Array<Record<string, true>>) {
      const { state, said, counted } = await run(null, args);
      expect([state, said, counted]).toEqual([null, "Switched off: nothing looked at.", {}]);
    }
    expect(await left()).toEqual(["old"]);
  });

  /** Sixty sign-ups that nobody confirmed, two months old: many more than on a normal night. */
  const manyDue = () => db.insert(schema.subscribers).values(Array.from({ length: 60 }, (_, i) => ({ id: `p${i}`, email: `p${i}@example.test`, status: "pending", createdAt: ago(60) })));

  it("leaves the privacy notice as it was until a run has deleted what was due", async () => {
    await manyDue();
    await expect(run(null, { on: true })).rejects.toThrow("nothing was deleted");
    expect(await kept()).toEqual({ on: today, since: null, stopped: {} });
    expect(await oldAddressesDeletedSince()).toBeNull();
    expect(await promiseBroken(db, await kept(), today)).toBe(false);

    const done = await run(await kept(), { all: true });
    expect(done.state?.since).toBe(today);
    expect([...done.touched]).toEqual(["reference"]);
    expect(await oldAddressesDeletedSince()).toBe(today);
    expect([...(await run(done.state)).touched]).toEqual([]);

    const off = await run(done.state, { off: true });
    expect(off.state).toEqual({ on: null, since: null, stopped: {} });
    expect([...off.touched]).toEqual(["reference"]);
    expect(await oldAddressesDeletedSince()).toBeNull();
  });

  it("leaves the notice as it was while anyone is held who had stopped before it was switched on", async () => {
    await reader("before");
    const first = await run(null, { on: true });
    expect(first.state).toEqual({ on: today, since: null, stopped: { before: today } });
    expect([...first.touched]).toEqual([]);

    const waiting = await run({ on: day(26), since: null, stopped: { before: day(26) } });
    expect(await left()).toEqual(["before"]);
    expect(waiting.state?.since).toBeNull();
    expect(await oldAddressesDeletedSince()).toBeNull();

    const done = await run({ on: day(27), since: null, stopped: { before: day(27) } });
    expect(await left()).toEqual([]);
    expect(done.state).toEqual({ on: day(27), since: today, stopped: {} });
    expect([...done.touched]).toEqual(["reference"]);
    expect(await oldAddressesDeletedSince()).toBe(today);
  });

  it("gives the notice its 30 days from the first run when nobody had stopped before", async () => {
    await reader("reading", { status: "active" });
    expect((await run(null, { on: true })).state).toEqual({ on: today, since: today, stopped: {} });
    expect(await oldAddressesDeletedSince()).toBe(today);
  });

  it("deletes nothing when many more than usual are due, until told to, and never says how many", async () => {
    await manyDue();
    await expect(run(night())).rejects.toThrow(/^Many more addresses than usual are due, so nothing was deleted[^0-9]*$/);
    expect(await left()).toHaveLength(60);
    const { said } = await run(night(), { all: true });
    expect(await left()).toHaveLength(0);
    expect(said).not.toMatch(/\d/);
  });

  it("knows when the notice's 30 days have been missed", async () => {
    await reader("late");
    expect(await promiseBroken(db, null, today)).toBe(false);
    expect(await promiseBroken(db, { ...night(), stopped: { late: day(29) } }, today)).toBe(false);
    expect(await promiseBroken(db, { ...night(), stopped: { late: day(30) } }, today)).toBe(true);
    expect(await promiseBroken(db, { on: null, since: null, stopped: { late: day(30) } }, today)).toBe(false);
  });
});
