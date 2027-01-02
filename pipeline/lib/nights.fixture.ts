/** For tests that run a job night after night, against a database of their own. They need TEST_DATABASE_URL, as in the checks on GitHub. */
import { gt, isNotNull } from "drizzle-orm";
import { drizzle } from "drizzle-orm/postgres-js";
import { migrate } from "drizzle-orm/postgres-js/migrator";
import postgres from "postgres";
import { afterAll, beforeAll } from "vitest";
import type { Db } from "../../src/db/client";
import * as schema from "../../src/db/schema";
import { PartialFailure, type Job, type JobContext } from "./job";

const LONG_AGO = new Date("2026-01-01T00:00:00Z");

/** A database made from the migrations before these tests and dropped after them, and what a job keeps in it from one night to the next. */
export function nights(name: string) {
  let admin: postgres.Sql;
  let client: postgres.Sql;
  let db: Db;
  const state = new Map<string, unknown>();
  const touched = new Set<string>();
  const said: string[] = [];

  beforeAll(async () => {
    const url = process.env.TEST_DATABASE_URL!;
    admin = postgres(url, { max: 1, onnotice: () => {} });
    await admin`drop database if exists ${admin(name)}`;
    await admin`create database ${admin(name)}`;
    const at = new URL(url);
    at.pathname = `/${name}`;
    client = postgres(at.toString(), { max: 1, onnotice: () => {} });
    db = drizzle(client, { schema }) as unknown as Db;
    await migrate(drizzle(client), { migrationsFolder: "drizzle" });
  }, 60_000);
  afterAll(async () => {
    await client.end();
    await admin`drop database if exists ${admin(name)}`;
    await admin.end();
  });

  return {
    db: () => db,
    /** What the job keeps from one night to the next, by key. */
    state,
    /** The parts of the site that its last night asked to have made again. */
    touched,
    /** What the job said in its log on its last night. */
    said,
    /** Empties the meetings and all that belongs to them, and what the job keeps. */
    async clear(): Promise<void> {
      state.clear();
      await client`truncate meetings, committees, agenda_items, documents, decisions, attendance`;
    },
    /** Runs a job for a night. Gives the meetings whose record it says has changed: those it stamped. */
    async changedBy(job: Job, args: JobContext["args"] = {}): Promise<number[]> {
      await db.update(schema.meetings).set({ detailFetchedAt: LONG_AGO }).where(isNotNull(schema.meetings.detailFetchedAt));
      const stats: Record<string, number> = {};
      touched.clear();
      said.length = 0;
      const ctx = {
        db,
        args,
        stats,
        touched,
        log: (line: string) => void said.push(line),
        warn: () => {},
        count: (k: string, n = 1) => void (stats[k] = (stats[k] ?? 0) + n),
        getState: async (k: string) => structuredClone(state.get(k)) ?? null,
        setState: async (k: string, v: unknown) => void state.set(k, structuredClone(v)),
      } as unknown as JobContext;
      await job.run(ctx).catch((e) => {
        // A site that answers for only some of its pages.
        if (!(e instanceof PartialFailure)) throw e;
      });
      const stamped = await db.select({ id: schema.meetings.id }).from(schema.meetings).where(gt(schema.meetings.detailFetchedAt, LONG_AGO)).orderBy(schema.meetings.id);
      return stamped.map((m) => m.id);
    },
  };
}
