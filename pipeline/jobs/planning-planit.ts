/**
 * Planning applications for councils whose own registers we can't read, from UK PlanIt, for the planning guide. Its
 * robots file closes the addresses we need, but its owner has said we may use them within the FAQ's guidelines (Owen,
 * 23 December 2026): in the evening, a minute or more apart, an address to write to in the User-Agent, and no more than
 * 300 requests a day. opencouncil.wales spends about 200 of those, so this job spends 90 at most.
 *
 *   pnpm pipeline planning-planit --council leeds,highland [--budget 90]
 *   pnpm pipeline planning-planit --compare reading    checks PlanIt against a register we read ourselves; saves nothing
 *   pnpm pipeline planning-planit --report             asks PlanIt nothing: how many of each month's applications have an outcome
 *
 * Works through each council a month at a time, and carries on the next evening from where it stopped.
 */
import { sql } from "drizzle-orm";
import { fetchText } from "../lib/http";
import { PartialFailure, type Job } from "../lib/job";
import { councilMatcher } from "../lib/council-names";
import { argNumber, argString } from "../lib/util";
import { GUIDE_FROM } from "../../src/lib/planning-guide";
import { planningStatus, planningStatusSql } from "../../src/lib/planning-status";
import { mayRead, months, PLANIT, receivedUrl, toApplication, UK, UK_PAGE, type Application, type PlanitArea } from "../sources/planit";
import { saveApplications } from "./planning";

const APART = 65_000;
const DAILY = 90;

type State = {
  /** Requests made on the latest day. */
  day: string;
  used: number;
  /** Our council id to PlanIt's name for the area. */
  areas: Record<string, string>;
  /** Months read in full so far, by council, in the round under way. */
  done: Record<string, string[]>;
  /** When each council was last read right through. */
  read: Record<string, string>;
};

export const planningPlanitJob: Job = {
  name: "planning-planit",
  watches: [{ tags: ["planning"], sources: [{ table: "planning_applications" }] }],
  description: "Planning applications from UK PlanIt, in the evening and within its guidelines",
  async run(ctx) {
    const today = new Date().toISOString().slice(0, 10);
    if (ctx.args.report === true) {
      const held = await ctx.db.execute<{ authority: string; month: string; n: number; out: number; dated: number; moved: number; newest: string }>(sql`
        select authority, to_char(start_date, 'YYYY-MM') as month, count(*)::int as n,
          count(*) filter (where ${planningStatusSql("")} not in ('waiting', 'unknown'))::int as out,
          count(decided_date)::int as dated,
          count(*) filter (where last_changed::date > start_date + 21)::int as moved,
          max(last_changed)::date::text as newest
        from planning_applications where start_date >= ${GUIDE_FROM}::date group by 1, 2 order by 1, 2`);
      const by = new Map<string, string[]>();
      for (const h of held) by.set(h.authority, [...(by.get(h.authority) ?? []), `${h.month} ${h.out}/${h.n} dated ${h.dated} moved ${h.moved} to ${h.newest}`]);
      for (const [id, months] of by) ctx.log(`HELD ${id} ${months.join("; ")}`);
      return;
    }
    const state: State = (await ctx.getState<State>("planit-uk")) ?? { day: today, used: 0, areas: {}, done: {}, read: {} };
    if (state.day !== today) Object.assign(state, { day: today, used: 0 });
    const cap = Math.min(DAILY, state.used + (argNumber(ctx.args, "budget") ?? DAILY));
    const problems: string[] = [];
    let stop: string | null = null;
    let first = true;

    /** One request, or null once we should stop for the evening. */
    const ask = async <T>(url: string): Promise<T | null> => {
      if (stop) return null;
      if (!first) await new Promise((r) => setTimeout(r, APART));
      first = false;
      if (!mayRead(new Date())) stop = "outside the hours we read PlanIt";
      else if (state.used >= cap) stop = "out of requests for today";
      if (stop) return null;
      state.used++;
      await ctx.setState("planit-uk", state);
      const r = await fetchText(url, { fresh: true, retries: 0, timeoutMs: 90_000, accept: "application/json" });
      if (!r.ok) {
        // Told to slow down, or anything else unexpected: leave it until tomorrow.
        stop = r.error.slice(0, 160);
        problems.push(stop);
        return null;
      }
      return JSON.parse(r.text) as T;
    };

    const compare = argString(ctx.args, "compare");
    const wanted = (compare ?? argString(ctx.args, "council") ?? "").split(",").filter(Boolean);
    if (wanted.some((id) => !state.areas[id])) {
      const got = await ask<{ records?: PlanitArea[] }>(`${PLANIT}/api/areas/json?pg_sz=1000&select=area_id,area_name,long_name,area_type`);
      const match = councilMatcher();
      const found = new Map<string, Set<string>>();
      for (const a of got?.records ?? []) {
        const c = match(a.long_name ?? "") ?? match(a.area_name);
        if (c) found.set(c.id, (found.get(c.id) ?? new Set()).add(a.area_name));
      }
      // A council that fits two of PlanIt's areas is left out, and named.
      for (const [id, names] of found) if (names.size === 1) state.areas[id] = [...names][0];
      if (got) ctx.log(`AREAS ${got.records?.length ?? 0} listed, ${Object.keys(state.areas).length} matched`);
    }

    for (const id of wanted.sort((a, b) => (state.read[a] ?? "").localeCompare(state.read[b] ?? ""))) {
      if (stop) break;
      const area = state.areas[id];
      if (!area) {
        problems.push(`${id}: not matched to one of PlanIt's areas`);
        continue;
      }
      const all: Application[] = [];
      const done = new Set(compare ? [] : (state.done[id] ?? []));
      for (const [from, to] of months(GUIDE_FROM, today)) {
        if (done.has(from)) continue;
        const apps: Application[] = [];
        let whole = false;
        for (let page = 1; page <= 20; page++) {
          const got = await ask<{ records?: Record<string, unknown>[] }>(receivedUrl(area, from, to, page));
          if (!got) break;
          const records = got.records ?? [];
          for (const r of records) {
            const app = toApplication({ id }, r, UK);
            if (app) apps.push(app);
          }
          if (records.length < UK_PAGE) {
            whole = true;
            break;
          }
        }
        all.push(...apps);
        if (!compare && apps.length) await saveApplications(ctx, apps, { fill: true });
        if (!whole) break;
        done.add(from);
        if (!compare) state.done[id] = [...done];
      }
      const n = (s: string) => all.filter((x) => planningStatus(x) === s).length;
      ctx.log(`PLANIT ${id} ${JSON.stringify({ read: all.length, months: done.size, approved: n("approved"), refused: n("refused"), waiting: n("waiting"), decided: n("decided"), unknown: n("unknown"), withdrawn: n("withdrawn"), dated: all.filter((x) => x.decidedDate).length, newest: all.map((x) => x.startDate ?? "").sort().at(-1) })}`);
      if (compare) {
        const ours = await ctx.db.execute<{ reference: string; app_state: string | null; decided_date: string | null; decision: string | null }>(sql`
          select reference, app_state, decided_date::text, decision from planning_applications where authority = ${id} and reference is not null and start_date >= ${GUIDE_FROM}::date`);
        const theirs = new Map(all.map((x) => [x.reference, planningStatus(x)]));
        const pairs = new Map<string, number>();
        for (const o of ours) {
          const k = `${planningStatus({ appState: o.app_state, decidedDate: o.decided_date, decision: o.decision })} > ${theirs.get(o.reference) ?? "missing"}`;
          pairs.set(k, (pairs.get(k) ?? 0) + 1);
        }
        const held = new Set(ours.map((o) => o.reference));
        ctx.log(`COMPARE ${id} (register > PlanIt) ours ${ours.length}, only PlanIt's ${all.filter((x) => !held.has(x.reference ?? "")).length}: ${[...pairs].sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k}: ${v}`).join("; ")}`);
      } else if (!stop && done.size === months(GUIDE_FROM, today).length) {
        state.read[id] = new Date().toISOString();
        delete state.done[id];
      }
    }
    await ctx.setState("planit-uk", state);
    ctx.count("requests today", state.used);
    if (stop) ctx.log(`stopped: ${stop}`);
    if (problems.length) throw new PartialFailure(problems.join("; "));
  },
};
