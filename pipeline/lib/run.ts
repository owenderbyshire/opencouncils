/**
 * Runs what the command line asks for: one job, or the jobs of a sequence one after the other. Then tells the website which pages to refresh.
 */
import { readingReport } from "./http";
import { closePipelineDb, runJob, type Job } from "./job";
import { handedOn, keepTelling, lastWord, LIMITS, oversee, stepsAfter, type Limits } from "./oversee";
import { forPublicLog } from "./public-log";
import { fewerTags, revalidateSite } from "./revalidate";

function parseArgs(argv: string[]) {
  const args: Record<string, string | boolean> = {};
  const positional: string[] = [];
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a.startsWith("--")) {
      const key = a.slice(2);
      const next = argv[i + 1];
      if (next !== undefined && !next.startsWith("--")) {
        args[key] = next;
        i++;
      } else {
        args[key] = true;
      }
    } else positional.push(a);
  }
  return { args, positional };
}

/** Pages a robots.txt closes: those read because someone agreed to it, and those left alone. Then the sites that asked us to wait. */
function tellReading() {
  const { agreed, closed, waits } = readingReport();
  for (const line of agreed) console.log(`read by agreement, ${line}`);
  if (closed.length) console.warn(`${process.env.GITHUB_ACTIONS ? "::warning title=robots.txt::" : ""}not asked for, as the site's robots.txt closes it: ${closed.join("; ")}`);
  if (waits.length) console.warn(`${process.env.GITHUB_ACTIONS ? "::warning title=asked to wait::" : ""}asked us to wait, and left alone until then: ${waits.join("; ")}`);
}

export function runPipeline(jobs: Record<string, Job>, sequences: Record<string, string[]>, limits: Limits = LIMITS): void {
  const touched = new Set<string>();
  /** The job at work. */
  let at: string | null = null;
  let tell = async () => {};
  let stopping = false;

  async function main() {
    const argv = process.argv.slice(2);
    const { args, positional } = parseArgs(argv);
    const name = positional[0];
    if (!name || name === "list" || name === "help") {
      console.log("Jobs:");
      for (const j of Object.values(jobs))
        console.log(`  ${j.name.padEnd(14)} ${j.description}`);
      console.log("Sequences:");
      for (const [k, v] of Object.entries(sequences))
        console.log(`  ${k.padEnd(14)} ${v.join(" → ")}`);
      return;
    }
    const all = sequences[name] ?? [name];
    const steps = typeof args.after === "string" ? stepsAfter(all, args.after) : all;
    const before = handedOn();
    if (all.length > 1 && !before) {
      process.exitCode = await oversee(name, all, argv, limits);
      return;
    }
    for (const tag of before ?? []) touched.add(tag);
    // A job that is cut short never says whether the tables it watches have changed, so their pages are refreshed too.
    if (before) tell = keepTelling(() => ({ step: at, tags: fewerTags([...touched, ...((at && jobs[at].watches) || []).flatMap((w) => w.tags)]) }), limits);
    let worst: "ok" | "partial" | "failed" = "ok";
    for (const step of steps) {
      const job = jobs[step];
      if (!job) throw new Error(`Unknown job: ${step}`);
      at = step;
      void tell();
      const r = await runJob(job, args, touched);
      if (stopping) return;
      if (r.status === "failed") {
        worst = "failed";
        // Its connections may be lost, and the driver would go on handing them out. The next job gets new ones.
        await closePipelineDb();
      } else if (r.status === "partial" && worst === "ok") worst = "partial";
      // A failed step doesn't stop a sequence: later steps work from whatever
      // data is already in the database, and each failure is recorded.
    }
    tellReading();
    if (touched.size && args["no-revalidate"] !== true)
      await revalidateSite([...touched]);
    await closePipelineDb();
    if (worst === "failed") process.exitCode = 1;
    at = null;
    await lastWord(tell);
  }

  /** Anything that got past a job. Printed whole, an error would show the values of the query that failed. */
  async function stop(err: unknown) {
    console.error(forPublicLog(err));
    if (stopping) return;
    stopping = true;
    void tell();
    tellReading();
    await closePipelineDb().catch(() => {});
    process.exit(1);
  }
  process.on("unhandledRejection", stop);
  process.on("uncaughtException", stop);
  main().catch(stop);
}
