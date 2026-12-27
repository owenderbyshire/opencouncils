/**
 * Deletes the email addresses of readers who stopped our emails, or never confirmed them, 27 days on
 * (pipeline/lib/expire-subscribers.ts has the rule). Owen, 27 December 2026: "Yes, on all four sites".
 *
 * Switched off until someone switches it on, by hand and from main:
 *
 *   pnpm pipeline expire-subscribers --dry     looks and deletes nothing
 *   pnpm pipeline expire-subscribers --on      switches it on, and deletes what is due
 *   pnpm pipeline expire-subscribers --off     switches it off
 *   pnpm pipeline expire-subscribers --all     goes ahead when many more than usual are due
 *
 * The privacy notice gives the 30 days once a run has deleted what was due, right to its end, and nobody is left who had
 * stopped before this was switched on (`promiseHolds`). It takes them back when this is switched off (src/data/privacy.ts).
 * How many went is kept in `pipeline_runs` and never printed: the log is public.
 */
import { ukToday } from "../../src/i18n/format";
import { countDue, EXPIRY_STATE, type ExpiryState, forget, KEPT_DAYS, promiseHolds, seenStopped, stoppedFor, stoppedNow, tooMany } from "../lib/expire-subscribers";
import type { Job } from "../lib/job";

export const expireSubscribersJob: Job = {
  name: "expire-subscribers",
  description: "Deletes addresses that stopped the emails or never confirmed them, 27 days on (--dry looks only)",
  quiet: true,
  async run(ctx) {
    const today = ukToday();
    const held = (await ctx.getState<ExpiryState>(EXPIRY_STATE)) ?? { on: null, since: null, stopped: {} };
    const dry = ctx.args.dry === true;
    if (ctx.args.off === true) {
      await ctx.setState(EXPIRY_STATE, { ...held, on: null, since: null } satisfies ExpiryState);
      ctx.touched.add("reference");
      return ctx.log("Switched off.");
    }
    const on = held.on ?? (ctx.args.on === true ? today : null);
    if (!on && !dry) return ctx.log("Switched off: nothing looked at.");

    const stopped = seenStopped(held.stopped, await stoppedNow(ctx.db), today);
    const ready = stoppedFor(stopped, KEPT_DAYS, today);
    const n = await countDue(ctx.db, ready, KEPT_DAYS);
    ctx.count("due", n.due);
    ctx.count("held", n.all);
    const many = tooMany(n.due, n.all) && ctx.args.all !== true;
    if (dry) return ctx.log(`Looked only: nothing deleted. ${many ? "Many more than usual are due." : "Nothing unusual."}`);

    // Saved before anything is deleted, so that a stopped reader's days are counted from tonight even if the rest fails.
    const state: ExpiryState = { on, since: held.since, stopped };
    await ctx.setState(EXPIRY_STATE, state);
    if (many) throw new Error("Many more addresses than usual are due, so nothing was deleted. Find out why, then run it once with --all.");
    const gone = await forget(ctx.db, ready, KEPT_DAYS);
    ctx.count("deleted", gone.length);
    for (const id of gone) delete state.stopped[id];
    if (!state.since && promiseHolds(state, today)) {
      state.since = today;
      ctx.touched.add("reference");
    }
    await ctx.setState(EXPIRY_STATE, state);
    ctx.log("Done.");
  },
};
