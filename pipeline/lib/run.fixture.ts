/** Made-up jobs for run.test.ts, which starts this file as `pnpm pipeline` starts cli.ts. Each has a tag of its own. */
import { setTimeout as sleep } from "node:timers/promises";
import { sql } from "drizzle-orm";
import type { Job, JobContext } from "./job";
import { runPipeline } from "./run";

/** Keeps the whole process busy: it can neither read what the database says nor give its word. */
function hold(ms: number) {
  const until = Date.now() + ms;
  while (Date.now() < until);
}

/** When the run began, for each of its processes. */
process.env.RUN_BEGAN ??= String(Date.now());
const until = (ms: number) => sleep(Math.max(0, Number(process.env.RUN_BEGAN) + ms - Date.now()));

const does: Record<string, (ctx: JobContext) => unknown> = {
  one: () => {},
  two: () => {},
  three: () => {},
  four: () => {},
  fails: () => {
    throw new Error("a made-up fault");
  },
  // As on 29 December 2026: things are being saved side by side while one piece of work takes longer than the database waits.
  loses: async ({ db }) => {
    const saved = Array.from({ length: 8 }, () =>
      db.transaction(async (tx) => {
        await tx.execute(sql`set local idle_in_transaction_session_timeout = 200`);
        for (let i = 0; i < 500; i++) await tx.execute(sql`select 1`);
      }),
    );
    await sleep(50);
    hold(1000);
    await Promise.all(saved);
  },
  // An error outside anything that a job can catch, as the database's driver throws them.
  strays: async () => {
    setImmediate(() => {
      throw new TypeError("a made-up stray");
    });
    await sleep(60_000);
  },
  stuck: () => hold(60_000),
  // Ends the process as if all were done.
  leaves: () => process.exit(0),
  // As on 30 December 2026: nothing is wrong with it but that the site it asks all but stopped answering. It goes on giving its word.
  waits: () => sleep(60_000),
  // Done three seconds into the run, and nine.
  early: () => until(3_000),
  late: () => until(9_000),
  ...Object.fromEntries(["dies", "dies-too", "dies-again", "dies-as-well"].map((name) => [name, () => process.kill(process.pid, "SIGKILL")])),
};

const jobs = Object.entries(does).map(([name, run]): [string, Job] => [
  name,
  {
    name,
    description: "",
    watches: name === "stuck" ? [{ tags: ["watched"], sources: [{ table: "councils" }] }] : undefined,
    run: async (ctx) => {
      ctx.touched.add(name);
      await run(ctx);
    },
  },
]);

// A process that never comes to its first job.
const asleep = process.argv[2] === "asleep";
if (asleep && process.send) hold(60_000);

runPipeline(
  Object.fromEntries(jobs),
  {
    well: ["one", "two"],
    fault: ["one", "fails", "two"],
    lost: ["one", "loses", "two"],
    broken: ["one", "strays", "two", "stuck", "three", "dies", "four"],
    hopeless: ["one", "dies", "dies-too", "dies-again", "dies-as-well", "two", "three"],
    slow: ["one", "waits", "two"],
    left: ["one", "leaves", "two"],
    asleep: ["one", "two"],
    long: ["one", "waits", "two", "three"],
    later: ["early", "dies", "late", "two"],
  },
  { beat: 100, start: asleep ? 20 : 600, said: 5, stopped: 30, pause: 0, processes: 4, longest: { slow: 25 }, whole: { long: 50, later: 70, well: 600 } },
);
