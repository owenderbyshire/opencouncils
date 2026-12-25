/**
 * Read-only: what the planning records held say about each council named, as counts. What was decided, how long it took
 * and what people apply for, from planning_applications, and with --reasons how many refusals have reasons, and of what
 * kinds. Every query runs in a read-only transaction. The report is in the run log, which is public.
 *
 *   pnpm pipeline planning-draft-report --council ashford,epping-forest,reading [--reasons]
 */
import { sql } from "drizzle-orm";
import { planningStatus } from "../../src/lib/planning-status";
import type { Job } from "../lib/job";
import type { HeldReasons } from "./planning-reasons";
import { planningTheme } from "../lib/planning-themes";
import { commonWordings } from "../lib/public-log";
import { argString } from "../lib/util";

type App = { reference: string; description: string | null; type: string | null; state: string | null; start: string | null; decided: string | null; decision: string | null };

const DAY = 86_400_000;
/** The registers were last read on this day, so nothing later is known. */
const READ = "2026-12-15";

export const planningDraftReportJob: Job = {
  name: "planning-draft-report",
  description: "Read-only: outcomes, speed and themes in the planning records held for given councils",
  async run(ctx) {
    for (const id of (argString(ctx.args, "council") ?? "ashford,epping-forest,reading").split(",")) {
      const apps = await ctx.db.transaction(
        async (tx) => [...(await tx.execute<App>(sql`
          select reference, description, app_type as type, app_state as state, start_date::text as start, decided_date::text as decided, decision
          from planning_applications where authority = ${id} and start_date >= '2026-06-15'`))],
        { accessMode: "read only" },
      );
      const rows = apps.map((a) => ({
        ...a,
        theme: planningTheme(a.description, a.reference, a.type),
        status: planningStatus({ appState: a.state, decidedDate: a.decided, decision: a.decision }),
        days: a.start && a.decided && a.decided >= a.start ? Math.round((Date.parse(a.decided) - Date.parse(a.start)) / DAY) : null,
      }));
      if (ctx.args.reasons === true) {
        // The reasons held (planning-reasons), beside what each application was for.
        const held = (await ctx.getState<HeldReasons>(`planning-reasons:${id}`)) ?? {};
        const refused = rows.filter((x) => x.status === "refused");
        const read = refused.filter((r) => held[r.reference]?.reasons.length);
        const each = (list: string[]) => commonWordings(list.map((x) => [x, 1] as const), 1);
        ctx.log(`${id}: REFUSED ${refused.length}, with reasons ${read.length}; by theme ${each(refused.map((r) => r.theme))}; kinds of reason ${each(read.flatMap((r) => held[r.reference].kinds))}`);
        continue;
      }
      ctx.log(`${id}: ${rows.length} received since 2026-06-15`);
      const themes = [...new Set(rows.map((r) => r.theme))].sort();
      for (const t of themes) {
        const mine = rows.filter((r) => r.theme === t);
        const count = (s: string) => mine.filter((r) => r.status === s).length;
        // Speed is judged only on applications received at least 91 days before the last read, undecided ones included.
        const old = mine.filter((r) => r.start! <= new Date(Date.parse(READ) - 91 * DAY).toISOString().slice(0, 10) && r.status !== "withdrawn" && r.status !== "unknown" && r.status !== "referred");
        const days = old.map((r) => (r.status === "waiting" ? Infinity : (r.days ?? NaN))).filter((d) => !Number.isNaN(d)).sort((x, y) => x - y);
        const at = (q: number) => (days.length ? days[Math.min(days.length - 1, Math.ceil(q * days.length) - 1)] : null);
        ctx.log(`${id}: THEME ${JSON.stringify({ t, received: mine.length, approved: count("approved"), refused: count("refused"), withdrawn: count("withdrawn"), waiting: count("waiting"), decidedOther: count("decided"), unknown: count("unknown"), speedBase: days.length, median: String(at(0.5)), p80: String(at(0.8)), in56: days.filter((d) => d <= 56).length })}`);
      }
    }
  },
};
