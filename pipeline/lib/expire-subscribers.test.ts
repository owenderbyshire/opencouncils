import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import type { Db } from "../../src/db/client";
import * as schema from "../../src/db/schema";
import { ukToday } from "../../src/i18n/format";
import { expireSubscribersJob } from "../jobs/expire-subscribers";
import { type ExpiryState, promiseBroken, seenStopped, stoppedFor, tooMany } from "./expire-subscribers";
import type { JobContext } from "./job";
import { addDays } from "./util";

describe("when a reader stopped", () => {
  it("is the day they were first seen to have stopped", () => {
    expect(seenStopped({ a: "2026-12-01", b: "2026-12-02" }, ["a", "c"], "2026-12-29")).toEqual({ a: "2026-12-01", c: "2026-12-29" });
  });
  it("is long enough ago from the last of the days we keep", () => {
    expect(stoppedFor({ a: "2026-12-01", b: "2026-12-02", c: "2026-12-03" }, 27, "2026-12-29")).toEqual(["a", "b"]);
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
    await migrate(drizzle(client), { migrationsFolder: "drizzle" });
  }, 60_000);
  afterAll(async () => {
    await client.end();
    await admin`drop database if exists expire_subscribers_test`;
    await admin.end();
  });
  beforeEach(() => client`truncate subscribers, monitors, briefing_credits, briefing_orders, alert_log, acquisition`);

  const reader = (id: string, r: Partial<typeof schema.subscribers.$inferInsert> = {}) =>
    db.insert(schema.subscribers).values({ id, email: `${id}@example.test`, status: "stopped", createdAt: ago(200), ...r });
  const left = async () => (await db.select({ id: schema.subscribers.id }).from(schema.subscribers)).map((r) => r.id).sort();

  /** Runs the job on what it kept from the night before. Gives what it keeps now, what it said and what it counted. */
  async function run(kept: ExpiryState | null, args: Record<string, true> = {}) {
    let state = kept;
    const said: string[] = [];
    const counted: Record<string, number> = {};
    const touched = new Set<string>();
    const ctx = {
      db,
      args,
      touched,
      log: (m: string) => said.push(m),
      count: (k: string, n = 1) => (counted[k] = (counted[k] ?? 0) + n),
      getState: async () => state,
      setState: async (_: string, v: unknown) => void (state = structuredClone(v) as ExpiryState),
    } as unknown as JobContext;
    await expireSubscribersJob.run(ctx);
    return { state, said: said.join(" "), counted, touched };
  }
  /** Switched on, with each of these readers stopped 28 days ago. */
  const night = (...ids: string[]): ExpiryState => ({ on: day(40), stopped: Object.fromEntries(ids.map((id) => [id, day(28)])) });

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
    const { state } = await run({ on: day(40), stopped: { "long-ago": day(27), lately: day(26), "back-again": day(100) } });
    expect(await left()).toEqual(["back-again", "just-now", "lately"]);
    expect(state).toEqual({ on: day(40), stopped: { lately: day(26), "just-now": today } });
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

    const first = await run(null, { on: true });
    expect(first.state).toEqual({ on: today, stopped: { stopped: today } });
    expect([...first.touched]).toEqual(["reference"]);
    expect(await left()).toEqual(["stopped"]);
    expect([...(await run(first.state)).touched]).toEqual([]);
    expect((await run(first.state, { off: true })).state?.on).toBeNull();
  });

  it("deletes nothing when many more than usual are due, until told to, and never says how many", async () => {
    await db.insert(schema.subscribers).values(Array.from({ length: 60 }, (_, i) => ({ id: `p${i}`, email: `p${i}@example.test`, status: "pending", createdAt: ago(60) })));
    await expect(run(night())).rejects.toThrow(/^Many more addresses than usual are due, so nothing was deleted[^0-9]*$/);
    expect(await left()).toHaveLength(60);
    const { said } = await run(night(), { all: true });
    expect(await left()).toHaveLength(0);
    expect(said).not.toMatch(/\d/);
  });

  it("knows when the notice's 30 days have been missed", async () => {
    await reader("late");
    expect(await promiseBroken(db, null, today)).toBe(false);
    expect(await promiseBroken(db, { on: day(60), stopped: { late: day(29) } }, today)).toBe(false);
    expect(await promiseBroken(db, { on: day(60), stopped: { late: day(30) } }, today)).toBe(true);
    expect(await promiseBroken(db, { on: null, stopped: { late: day(30) } }, today)).toBe(false);
  });
});
