/**
 * A sequence of jobs does its work in a process of its own, and the one that was started looks after it.
 *
 * A job that fails doesn't stop the ones after it, but some faults end the whole process. On 29 December 2026 something kept the nightly run
 * busy for eleven minutes in its fifth job, the database hung up on all that was being saved, and its driver threw errors that no job can
 * catch. The day's summaries, its emails and the refresh of the site's pages were never reached.
 *
 * So when the process at work ends before its last job, another takes the sequence up after the one that was cut short. The same when it has
 * been stuck for a quarter of an hour.
 *
 * And the same when one job of the daily run has taken two hours. On 30 December 2026 one council's site had all but stopped answering, its
 * job waited nearly four hours for 80 pages, and GitHub stopped the whole run at its limit, before the summaries and the emails.
 *
 * A run that has nearly used up its time ends itself: GitHub would stop it at its limit, and the pages would never hear of what it had read.
 * What is left then waits for the next day.
 *
 * Whichever it was, the run ends as failed, so that somebody looks.
 */
import { fork } from "node:child_process";
import { performance } from "node:perf_hooks";
import { setTimeout as sleep } from "node:timers/promises";

/** What the process at work says of itself, every few seconds for as long as it isn't stuck. */
export interface Word {
  /** The job it is at. None once it has been through them all. */
  step: string | null;
  /** The tags of the pages to refresh, as far as it has got. */
  tags: string[];
}

export interface Limits {
  /** Milliseconds between one word and the next. */
  beat: number;
  /** Beats that a process may take to come to its first job. Until then it only loads its code, which takes seconds. */
  start: number;
  /** Beats without a word before the log says so. */
  said: number;
  /** Beats without a word before it is stopped. The database hangs up after five minutes, so little it was doing could still be saved. */
  stopped: number;
  /** Milliseconds before the next process starts, for a fault in the network to pass. */
  pause: number;
  /** The most processes that one run may use. By then the fault isn't passing. */
  processes: number;
  /** Beats that one job of a sequence may take before it is cut short. A sequence that isn't named may take as long as it needs: a backfill reads years. */
  longest: Record<string, number>;
  /** Beats that the whole run of a sequence may take. What is left of it then is dropped, and the pages are told of what was done. */
  whole: Record<string, number>;
}

/**
 * The longest that a job of the daily run has taken and ended well is 51 minutes, and the whole run 252 (December 2026).
 * GitHub stops the run after 355 (.github/workflows/pipeline.yml), and it needs a minute before this starts.
 */
export const LIMITS: Limits = { beat: 5_000, start: 60, said: 12, stopped: 180, pause: 60_000, processes: 4, longest: { daily: 1_440 }, whole: { daily: 4_080 } };

/** Set for a process at work: the tags that the one before it had come to. */
const HANDED_ON = "PIPELINE_HANDED_ON";

/** The jobs of a sequence after the one named. */
export function stepsAfter(steps: readonly string[], step: string): string[] {
  const at = steps.indexOf(step);
  if (at < 0) throw new Error(`Not one of its jobs: ${step}. They are ${steps.join(", ")}`);
  return steps.slice(at + 1);
}

/** For the process at work: the tags handed on to it. Null in a process that nobody looks after. */
export const handedOn = (): string[] | null => (process.send && process.env[HANDED_ON] ? (JSON.parse(process.env[HANDED_ON]) as string[]) : null);

/** For the process at work: gives its word now and then, and gives back how to give it at once. That ends once the word has gone. */
export function keepTelling(word: () => Word, limits: Limits): () => Promise<void> {
  const tell = () => new Promise<void>((gone) => (process.send ? process.send(word(), undefined, undefined, () => gone()) : gone()));
  setInterval(tell, limits.beat).unref();
  // The run has been called off.
  process.on("disconnect", () => process.exit(1));
  process.channel?.unref();
  return tell;
}

/** For the process at work: gives its last word, and stays until it has gone. Without it the one that looks after it takes the last job for cut short, whatever the exit code. */
export async function lastWord(tell: () => Promise<void>): Promise<void> {
  process.channel?.ref();
  await tell();
  process.channel?.unref();
}

/** One process at work, to its end. It is late when the time of the whole run was up first. */
function atWork(
  name: string,
  argv: string[],
  tags: string[],
  limits: Limits,
  until: number,
  say: (msg: string) => void,
): Promise<{ last: Word | null; code: number; how: string; late: boolean }> {
  return new Promise((resolve) => {
    const child = fork(process.argv[1], argv, { env: { ...process.env, [HANDED_ON]: JSON.stringify(tags) } });
    let last: Word | null = null;
    /** Beats before its first word. */
    let starting = 0;
    let silent = 0;
    /** Beats since it came to the job it is at. */
    let spent = 0;
    let late = false;
    const stuck = () => `stuck for ${Math.round((silent * limits.beat) / 1000)} seconds in ${last?.step ?? "its last steps"}`;
    const clock = setInterval(() => {
      if (late) return;
      if (performance.now() >= until) {
        late = true;
        child.kill("SIGKILL");
        return;
      }
      if (!last) {
        if (++starting !== limits.start) return;
        say(`it hasn't come to a job in ${Math.round((starting * limits.beat) / 1000)} seconds, so its process is stopped`);
        child.kill("SIGKILL");
        return;
      }
      if (++spent === limits.longest[name]) {
        say(`${last.step ?? "its last steps"} has taken ${Math.round((spent * limits.beat) / 60_000)} minutes, so its process is stopped`);
        child.kill("SIGKILL");
      }
      silent++;
      if (silent === limits.said) say(`${stuck()} so far`);
      if (silent !== limits.stopped) return;
      say(`${stuck()}, so its process is stopped`);
      child.kill("SIGKILL");
    }, limits.beat);
    child.on("message", (word: Word) => {
      if (silent >= limits.said) say(`moving again: it was ${stuck()}`);
      silent = 0;
      if (word.step !== last?.step) spent = 0;
      last = word;
    });
    const ended = (code: number | null, how: string) => {
      clearInterval(clock);
      resolve({ last, code: code ?? 1, how, late });
    };
    child.on("error", (err) => ended(1, err.message));
    child.on("close", (code, signal) => ended(code, signal ?? `code ${code}`));
  });
}

/** Sees a sequence through, in as many processes as it takes. Gives the exit code. */
export async function oversee(name: string, steps: readonly string[], argv: readonly string[], limits: Limits = LIMITS): Promise<number> {
  const say = (msg: string) => {
    console.warn(`[${new Date().toISOString().slice(11, 19)}] ${name}: ${msg}`);
    if (process.env.GITHUB_ACTIONS) console.log(`::warning title=${name}::${msg}`);
  };
  const own = argv.filter((a, i) => a !== "--after" && argv[i - 1] !== "--after");
  let args = [...argv];
  let tags: string[] = [];
  const time = (limits.whole[name] ?? Infinity) * limits.beat;
  const until = performance.now() + time;
  /** After the last job there is only the refresh of the pages. */
  const refresh = (done: string[]) => atWork(name, [...own, "--after", steps.at(-1)!], done, limits, Infinity, say);
  for (let n = 1; ; n++) {
    const { last, code, how, late } = await atWork(name, args, tags, limits, until, say);
    if (last?.step === null) return n > 1 ? 1 : code;
    if (late) {
      const undone = last?.step ? `${last.step} was cut short. Not done: ${stepsAfter(steps, last.step).join(", ") || "nothing else"}` : "Its next job hadn't started";
      say(`the run has taken ${Math.round(time / 60_000)} minutes, so it ends here. ${undone}. Only the refresh of the pages follows`);
      await refresh(last?.tags ?? tags);
      return 1;
    }
    // It never came to a job, so the fault is in the code or in how it was called, and the next one would end the same way.
    if (!last) return code || 1;
    const left = stepsAfter(steps, last.step);
    if (n === limits.processes) {
      say(`${last.step} was cut short (${how}), as in ${n - 1} processes before this one. Not done: ${left.join(", ") || "nothing else"}. Only the refresh of the pages follows`);
      await refresh(last.tags);
      return 1;
    }
    say(`${last.step} was cut short (${how}). A new process goes on after it. Jobs left: ${left.length}`);
    await sleep(limits.pause);
    tags = last.tags;
    args = [...own, "--after", last.step];
  }
}
