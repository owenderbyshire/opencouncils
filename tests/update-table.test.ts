/** The table of updates on /about: when each part of the site was last brought up to date, from the pipeline's own record of its runs. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { nights } from "../pipeline/lib/nights.fixture";
import { runJob, type Job } from "../pipeline/lib/job";
import { pipelineRuns } from "@/db/schema";

const site = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
vi.mock("@/db", () => ({ getDb: () => site.db }));
vi.mock("../src/db/client", () => ({ createDb: () => ({ db: site.db }) }));

const { pipelineStatus } = await import("@/data/council");
const job = (name: string): Job => ({ name, description: "", run: async () => {} });
const hoursAgo = (n: number) => new Date(Date.now() - n * 3_600_000);
const status = async () => Object.fromEntries((await pipelineStatus()).map((r) => [r.job, r]));

describe.skipIf(!process.env.TEST_DATABASE_URL)("the table of updates", () => {
  const night = nights("update_table_test");
  beforeEach(() => {
    site.db = night.db();
    vi.stubEnv("DATABASE_URL", "postgres://made-up");
    vi.spyOn(console, "log").mockImplementation(() => {});
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("goes by whole runs, not by one council, a repair or a look asked for by hand", async () => {
    await night.db().insert(pipelineRuns).values({ job: "index", status: "partial", startedAt: hoursAgo(20), finishedAt: hoursAgo(19), stats: { items: 5 } });
    await runJob(job("index"), { council: "kent" }, new Set());
    await runJob(job("summaries"), { repair: true, "dry-run": true }, new Set());
    expect((await status()).index).toMatchObject({ status: "partial" });
    expect(await status()).not.toHaveProperty("summaries");

    // A run that broke off and went on again is the day's run all the same.
    await runJob(job("index"), { after: "cmis", "no-revalidate": true }, new Set());
    expect((await status()).index).toMatchObject({ status: "ok" });
  });

  it("says that a job was stopped once it has been at work for longer than any run of ours can last", async () => {
    await night.db().insert(pipelineRuns).values([
      { job: "vale", status: "running", startedAt: hoursAgo(7) },
      { job: "cmis", status: "running", startedAt: hoursAgo(5) },
    ]);
    expect(await status()).toMatchObject({ vale: { status: "stopped" }, cmis: { status: "running" } });
  });
});
