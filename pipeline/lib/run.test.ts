/** Starts made-up runs as `pnpm pipeline` starts the real ones, each broken off in its own way (run.fixture.ts). */
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { DAILY_SEQUENCE } from "../sequences";
import { nights } from "./nights.fixture";
import { LIMITS, stepsAfter } from "./oversee";

/** A run to its end: how each job that ended did, its exit code, and how many tags of pages to refresh it had for the website. */
async function run(...argv: string[]) {
  const db = new URL(process.env.TEST_DATABASE_URL!);
  db.pathname = "/run_test";
  const child = spawn(process.execPath, ["--import", "tsx", "pipeline/lib/run.fixture.ts", ...argv], {
    env: { ...process.env, DATABASE_URL_DIRECT: db.toString(), SITE_URL: "", NEXT_PUBLIC_SITE_URL: "", GITHUB_ACTIONS: "" },
    stdio: ["ignore", "pipe", "pipe"],
  });
  let log = "";
  for (const out of [child.stdout, child.stderr]) out.setEncoding("utf8").on("data", (part) => (log += part));
  const [code] = await once(child, "close");
  const jobs = [...log.matchAll(/^\[[\d:]+\] ([\w-]+): (ok|failed)/gm)].map(([, job, how]) => `${job} ${how}`);
  return { code, jobs, tags: Number(/^revalidate: skipped \((\d+) tags/m.exec(log)?.[1] ?? 0), log };
}

describe.skipIf(!process.env.TEST_DATABASE_URL).concurrent("a sequence of jobs", { timeout: 60_000 }, () => {
  nights("run_test");

  it("ends well when each of them does", async ({ expect }) => {
    const { log, ...r } = await run("well");
    expect(r, log).toEqual({ code: 0, jobs: ["one ok", "two ok"], tags: 2 });
  });

  it("goes on after one that fails, and ends as failed", async ({ expect }) => {
    const { log, ...r } = await run("fault");
    expect(r, log).toEqual({ code: 1, jobs: ["one ok", "fails failed", "two ok"], tags: 3 });
    expect(log).not.toContain("cut short");
  });

  it("goes on after the database has hung up on one", async ({ expect }) => {
    const { code, jobs, tags, log } = await run("lost");
    expect(jobs, log).toContain("two ok");
    expect({ code, tags }, log).toEqual({ code: 1, tags: 3 });
  });

  it("goes on after one that ends the whole process, or gets it stuck", async ({ expect }) => {
    const { log, ...r } = await run("broken");
    // Those that were cut short didn't end, but their pages are refreshed as far as they had said.
    expect(r, log).toEqual({ code: 1, jobs: ["one ok", "two ok", "three ok", "four ok"], tags: 6 });
    expect(log).toContain("stuck was cut short (SIGKILL). A new process goes on after it. Jobs left: 3");
  });

  it("goes on after one that takes longer than a job may, though it isn't stuck", async ({ expect }) => {
    const { log, ...r } = await run("slow");
    expect(r, log).toEqual({ code: 1, jobs: ["one ok", "two ok"], tags: 3 });
    expect(log).toMatch(/waits has taken \d+ minutes, so its process is stopped[^]*waits was cut short \(SIGKILL\)\. A new process goes on after it\. Jobs left: 1/);
  });

  it("ends itself when its time is nearly up, and tells the pages of what it did", async ({ expect }) => {
    const { log, ...r } = await run("long");
    expect(r, log).toEqual({ code: 1, jobs: ["one ok"], tags: 2 });
    expect(log).toMatch(/the run has taken \d+ minutes, so it ends here\. waits was cut short\. Not done: two, three\. Only the refresh of the pages follows/);
    expect(log).not.toContain("A new process goes on after it");
  });

  it("counts the time of every process it took", async ({ expect }) => {
    const { log, ...r } = await run("later");
    // The second process has been at work for less than the time a run may take, and would have been done with its job.
    expect(r, log).toEqual({ code: 1, jobs: ["early ok"], tags: 2 });
    expect(log).toMatch(/dies was cut short[^]*the run has taken \d+ minutes, so it ends here\. late was cut short\. Not done: two\./);
  });

  it("goes on after one that leaves as if all were done", async ({ expect }) => {
    const { log, ...r } = await run("left");
    // It was gone before it could give its word.
    expect(r, log).toEqual({ code: 1, jobs: ["one ok", "two ok"], tags: 2 });
    expect(log).toContain("leaves was cut short (code 0). A new process goes on after it. Jobs left: 1");
  });

  it("doesn't wait for ever for a process that never comes to a job", async ({ expect }) => {
    const { log, ...r } = await run("asleep");
    expect(r, log).toEqual({ code: 1, jobs: [], tags: 0 });
    expect(log).toContain("it hasn't come to a job in 2 seconds, so its process is stopped");
  });

  it("stops at the fourth process, and says what isn't done", async ({ expect }) => {
    const { log, ...r } = await run("hopeless");
    // The pages still hear of the one that was done.
    expect(r, log).toEqual({ code: 1, jobs: ["one ok"], tags: 1 });
    expect(log).toContain("Not done: two, three. Only the refresh of the pages follows");
  });

  it("can be taken up after a job", async ({ expect }) => {
    const { log, ...r } = await run("broken", "--after", "dies");
    expect(r, log).toEqual({ code: 0, jobs: ["four ok"], tags: 1 });
    const wrong = await run("broken", "--after", "nowhere");
    expect(wrong.code).toBe(1);
    expect(wrong.log).toContain("Not one of its jobs: nowhere");
  });

  it("isn't needed for one job alone", async ({ expect }) => {
    const { log, ...r } = await run("one");
    expect(r, log).toEqual({ code: 0, jobs: ["one ok"], tags: 1 });
  });
});

it("ends the daily run before GitHub does, with time to tell the pages", () => {
  const workflow = readFileSync(".github/workflows/pipeline.yml", "utf8");
  const github = Number(/^ {4}timeout-minutes: (\d+)$/m.exec(workflow)![1]);
  const minutes = (beats: number) => (beats * LIMITS.beat) / 60_000;
  // GitHub's own limit for a job is 360. A run takes a minute to begin, and five to end where the website doesn't answer.
  expect(github).toBeLessThan(360);
  expect(minutes(LIMITS.whole.daily) + 10).toBeLessThan(github);
  // One that is well isn't cut: January's are expected to take up to 333.
  expect(minutes(LIMITS.whole.daily)).toBeGreaterThan(335);
});

it("names no job twice in the daily run, so that it can be taken up after any", () => {
  for (const [i, job] of DAILY_SEQUENCE.entries()) expect(stepsAfter(DAILY_SEQUENCE, job)).toEqual(DAILY_SEQUENCE.slice(i + 1));
});
