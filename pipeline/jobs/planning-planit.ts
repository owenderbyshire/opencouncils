/**
 * Planning applications for the planning guide from UK PlanIt, for the councils whose own registers we don't read. Its
 * robots file closes the addresses we need, but its owner has said we may use them within the FAQ's guidelines (Owen,
 * 23 December 2026): in the evening, a minute or more apart, an address to write to in the User-Agent, and no more than
 * 300 requests a day between us. opencouncil.wales spends up to 90 of those, and this job 90 at most.
 *
 *   pnpm pipeline planning-planit                      an evening's reading, in the order `evening` gives
 *   pnpm pipeline planning-planit --council leeds,fife [--budget 30]    those councils, read right through
 *   pnpm pipeline planning-planit --compare reading    checks PlanIt against a register we read ourselves; saves nothing
 *   pnpm pipeline planning-planit --report             asks PlanIt nothing; lists which councils are fit for the guide
 *
 * A council cut short by the end of the evening carries on the next one from where it stopped. An evening starts with a
 * look at whether PlanIt still goes back to the undecided applications of a few councils we show (`dueALook`).
 */
import { sql } from "drizzle-orm";
import { REGISTER } from "../../data/curated/councils";
import { GUIDE_COUNCILS, GUIDE_FROM, OLD, type GuideMore } from "../../src/lib/planning-guide";
import { planningStatus } from "../../src/lib/planning-status";
import { councilMatcher } from "../lib/council-names";
import { fetchText } from "../lib/http";
import { PartialFailure, type Job, type JobContext } from "../lib/job";
import { listReady, PLANNING_WATCHES } from "../lib/planning-ready";
import { planningTheme } from "../lib/planning-themes";
import { commonWordings } from "../lib/public-log";
import { argNumber, argString } from "../lib/util";
import { changedUrl, evening, matchAreas, mayRead, PLANIT, receivedUrl, registerKinds, stretches, toApplication, UK, UK_PAGE, type Application, type PlanitArea, type Reading } from "../sources/planit";
import { saveApplications } from "./planning";
import type { PlanningFigures } from "./planning-figures";

const APART = 65_000;
const DAILY = 90;
/** Records in any hour. PlanIt stopped us after about 4,800 on 22 December 2026 and 5,800 on the 23rd. */
const HOURLY = 4_000;
const HOUR = 3_600_000;
const DAY = 86_400_000;

export type PlanitState = Reading & {
  /** Requests made on the latest day. */
  day: string;
  used: number;
  /** The day PlanIt last told us to slow down, or answered with anything else unexpected. Nothing more is asked that day. */
  stopped?: string;
  /** Records received, with the time in milliseconds, to keep any hour under HOURLY. */
  received?: [number, number][];
  /** Our council id to PlanIt's name for the area. */
  areas: Record<string, string>;
  /** The last day read so far, for a council cut short. */
  through?: Record<string, string>;
  /**
   * Of a council's older applications still undecided when we read it right through, or last looked again: how many PlanIt
   * had gone back to the register for in the 45 days before, and how many there were.
   */
  checked?: Record<string, [number, number]>;
  /** When `checked` was last worked out. */
  looked?: Record<string, string>;
};

const dayAfter = (day: string) => new Date(Date.parse(day) + DAY).toISOString().slice(0, 10);

/** What PlanIt calls a council, where that isn't one of the register's names for it. */
const PLANIT_CALLS = new Map([["Western Isles", "eilean-siar"]]);

/**
 * PlanIt's name for the area of each council and Welsh national park, by our id. A park can share a council's name
 * ("New Forest"), so an area that says it is a park is never taken for a council. A council that fits two areas is left out.
 */
export function areaNames(areas: PlanitArea[]) {
  const match = councilMatcher();
  const found = new Map<string, Set<string>>();
  const spare: string[] = [];
  const wales = matchAreas(areas);
  const welsh = new Set([...wales.values()].map((a) => a.area_name));
  for (const a of areas) {
    if (welsh.has(a.area_name)) continue;
    const park = /\bpark\b/i.test(`${a.area_type} ${a.long_name} ${a.area_name}`);
    const id = park ? undefined : (PLANIT_CALLS.get(a.area_name) ?? match(a.long_name ?? "")?.id ?? match(a.area_name)?.id);
    if (id) found.set(id, (found.get(id) ?? new Set()).add(a.area_name));
    else spare.push(a.area_name);
  }
  const names: Record<string, string> = Object.fromEntries([...wales].map(([id, a]) => [id, a.area_name]));
  const twice: string[] = [];
  for (const [id, fits] of found) {
    if (fits.size === 1 && !names[id]) names[id] = [...fits][0];
    else twice.push(...fits);
  }
  return { names, spare, twice };
}

/** Days between one look at a council's older undecided applications and the next, and how many councils get one in an evening. */
const LOOK_AGAIN = 30;
const LOOKS = 5;
/**
 * Councils whose older undecided applications are due another look, those longest without one first. PlanIt can stop going
 * back to a council after we have read it right through, and Wales's come from another site that doesn't say when it did.
 */
export function dueALook(ids: string[], state: Pick<PlanitState, "areas" | "read" | "checked" | "looked">, today: string): string[] {
  const last = (id: string) => (state.looked?.[id] ?? (state.checked?.[id] && state.read[id]) ?? "").slice(0, 10);
  return [...new Set(ids)]
    .filter((id) => state.areas[id] && (!last(id) || Date.parse(today) - Date.parse(last(id)) >= LOOK_AGAIN * DAY))
    .sort((a, b) => last(a).localeCompare(last(b)))
    .slice(0, LOOKS);
}

type Pages = {
  apps: Application[];
  /** When PlanIt last went back to each application on the council's register, by PlanIt's name for it. */
  scraped: Map<string, string>;
  /** For each: what the council's register calls that kind of application, PlanIt's type for it, and the group it gets in the guide. */
  kinds: string[];
};

/** How long ago PlanIt went back to each older application it still shows as undecided, in days. */
const sinceLooked = (got: Pages) =>
  got.apps
    .filter((x) => planningStatus(x) === "waiting" && x.startDate && Date.parse(x.startDate) <= Date.now() - OLD * DAY)
    .map((x) => (Date.now() - Date.parse(got.scraped.get(x.name) ?? "")) / DAY);
/** What of that is kept: how many it went back to in the last 45 days, and how many there are. */
const lately = (ages: number[]): [number, number] => [ages.filter((d) => d <= 45).length, ages.length];

/** Councils to read from PlanIt: Scotland's first, because nothing else covers them, then the most people. */
const COUNCILS = REGISTER.filter(
  (c) => c.current && c.nation !== "Wales" && !["county", "combined"].includes(c.kind) && !(GUIDE_COUNCILS as readonly string[]).includes(c.id)
    // Its register's terms need Owen's agreement.
    && c.id !== "west-northamptonshire",
)
  .sort((a, b) => Number(b.nation === "Scotland") - Number(a.nation === "Scotland") || (b.population ?? 0) - (a.population ?? 0))
  .map((c) => c.id);

/** Councils with few enough applications to ask for all of them at once: about four pages at most. The others go two months at a time. */
const SMALL = new Set(REGISTER.filter((c) => (c.population ?? Infinity) < 150_000).map((c) => c.id));

/** Each council's share refused among the kinds of application the official figures count, beside the official share. Counts only. */
async function compareWithOfficial(ctx: JobContext) {
  const figures = await ctx.getState<PlanningFigures>("planning-figures");
  const official = new Map([figures?.england, figures?.wales, figures?.ni].flatMap((f) => (f?.authorities ?? []).map((a) => [a.id, a] as const)));
  const held = await ctx.db.execute<{ authority: string; reference: string; description: string | null; app_type: string | null; app_state: string | null; decided: string | null; decision: string | null; start: string }>(sql`
    select authority, reference, left(description, 300) as description, app_type, app_state, decided_date::text as decided, decision, start_date::text as start
    from planning_applications where reference is not null and start_date >= ${GUIDE_FROM}::date`);
  const by = Map.groupBy([...held], (x) => x.authority);
  const old = new Date(Date.now() - OLD * DAY).toISOString().slice(0, 10);
  for (const [id, all] of [...by].sort()) {
    const like = all.filter((x) => !["conditions", "trees", "amendment", "certificate", "notice"].includes(planningTheme(x.description, x.reference, x.app_type, x.decision)));
    const share = (list: typeof like) => {
      const s = (w: string) => list.filter((x) => planningStatus({ appState: x.app_state, decidedDate: x.decided, decision: x.decision }) === w).length;
      return `${s("refused")}/${s("refused") + s("approved")} (${Math.round((1000 * s("refused")) / Math.max(1, s("refused") + s("approved"))) / 10}%), waiting ${s("waiting")}, decided ${s("decided")}, unknown ${s("unknown")}, withdrawn ${s("withdrawn")}`;
    };
    const a = official.get(id)?.all;
    ctx.log(`SHARE ${id} all ${share(like)}; older ${share(like.filter((x) => x.start <= old))}; official ${a ? `${a[1]}/${a[0] + a[1]} (${Math.round((1000 * a[1]) / (a[0] + a[1])) / 10}%)` : "none"}`);
  }
}

export const planningPlanitJob: Job = {
  name: "planning-planit",
  watches: PLANNING_WATCHES,
  description: "Planning applications from UK PlanIt, in the evening and within its guidelines",
  async run(ctx) {
    if (ctx.args.report === true) {
      const [size] = await ctx.db.execute<{ n: number; mb: number }>(sql`select count(*)::int as n, (pg_total_relation_size('planning_applications') / 1048576.0)::float8 as mb from planning_applications`);
      ctx.log(`SIZE ${size.n} applications take ${Math.round(size.mb)} MB`);
      await listReady(ctx);
      return void (await compareWithOfficial(ctx));
    }
    const today = new Date().toISOString().slice(0, 10);
    const state: PlanitState = (await ctx.getState<PlanitState>("planit-uk")) ?? { day: today, used: 0, areas: {}, read: {} };
    if (state.day !== today) Object.assign(state, { day: today, used: 0 });
    const updated = (state.updated ??= {});
    const failed = (state.failed ??= {});
    const checked = (state.checked ??= {});
    const looked = (state.looked ??= {});
    const through = (state.through ??= {});
    const cap = Math.min(DAILY, state.used + (argNumber(ctx.args, "budget") ?? DAILY));
    const problems: string[] = [];
    let stop: string | null = null;
    let last = 0;

    /** One request. "heavy" when PlanIt can't answer so much at once, null once we should stop for the evening. */
    const ask = async <T extends { records?: unknown[] }>(url: string): Promise<T | "heavy" | null> => {
      if (stop) return null;
      // Wait out the minute between requests, and then until another full page would fit in the hour.
      let wait = last ? last + APART - Date.now() : 0;
      let hour = (state.received ?? []).filter(([at]) => at > Date.now() - HOUR);
      while (hour.reduce((n, [, x]) => n + x, 0) > HOURLY - UK_PAGE) {
        wait = Math.max(wait, hour[0][0] + HOUR - Date.now());
        hour = hour.slice(1);
      }
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      if (!mayRead(new Date())) stop = "outside the hours we read PlanIt";
      else if (state.stopped === today) stop = "PlanIt has already stopped us today";
      else if (state.used >= cap) stop = "out of requests for today";
      if (stop) return null;
      state.used++;
      await ctx.setState("planit-uk", state);
      const r = await fetchText(url, { fresh: true, retries: 0, timeoutMs: 90_000, accept: "application/json" });
      last = Date.now();
      if (!r.ok && r.status === 400) return "heavy";
      if (!r.ok) {
        // Told to slow down, or anything else unexpected: leave it until tomorrow, even if this job is started again.
        stop = r.error.slice(0, 160);
        problems.push(stop);
        state.stopped = today;
        await ctx.setState("planit-uk", state);
        return null;
      }
      const got = JSON.parse(r.text) as T;
      state.received = [...hour, [last, got.records?.length ?? 0]];
      return got;
    };
    /** Every page of one question, saved as it comes unless `keep` is false. */
    const pages = async (id: string, url: (page: number) => string, keep: boolean): Promise<Pages | "heavy" | null> => {
      const out: Pages = { apps: [], scraped: new Map(), kinds: [] };
      for (let page = 1; page <= 30; page++) {
        const got = await ask<{ records?: Record<string, unknown>[] }>(url(page));
        if (!got || got === "heavy") return got;
        const records = got.records ?? [];
        const these: Application[] = [];
        for (const r of records) {
          const a = toApplication({ id }, r, UK);
          if (!a) continue;
          these.push(a);
          out.kinds.push(`${registerKinds(r).join(" / ") || "-"} | ${r.app_type ?? "-"} | ${planningTheme(a.description, a.reference ?? "", a.appType, a.decision)}`);
        }
        for (const r of records) if (typeof r.name === "string" && typeof r.last_scraped === "string") out.scraped.set(r.name, r.last_scraped);
        if (keep && these.length) await saveApplications(ctx, these, { fill: true });
        out.apps.push(...these);
        if (records.length < UK_PAGE) return out;
      }
      return "heavy";
    };
    /** Applications received between two days, in halves where that is too much for PlanIt at once. */
    const stretch = async (id: string, from: string, to: string, keep: boolean): Promise<Pages | null> => {
      const got = await pages(id, (page) => receivedUrl(state.areas[id], from, to, page), keep);
      if (got !== "heavy") return got;
      if (from === to) {
        problems.push(`${id}: too much for PlanIt on ${from} alone`);
        return null;
      }
      const middle = new Date((Date.parse(from) + Date.parse(to)) / 2).toISOString().slice(0, 10);
      const a = await stretch(id, from, middle, keep);
      const b = a && (await stretch(id, dayAfter(middle), to, keep));
      return a && b && { apps: [...a.apps, ...b.apps], scraped: new Map([...a.scraped, ...b.scraped]), kinds: [...a.kinds, ...b.kinds] };
    };

    const compare = argString(ctx.args, "compare");
    const named = (compare ?? argString(ctx.args, "council") ?? "").split(",").filter(Boolean);
    // What a council's own register says is never written over with PlanIt's copy of it, and the open data holds only the first.
    if (!compare && named.some((id) => (GUIDE_COUNCILS as readonly string[]).includes(id))) throw new Error("we read one of these councils' own register, so ask PlanIt about it only with --compare");
    const inGuide = Object.keys((await ctx.getState<GuideMore>("planning-guide-more")) ?? {});
    const turns = named.length ? named.map((id) => ({ id, since: null })) : evening(COUNCILS, state, inGuide, today);

    if (ctx.args.areas === true || !Object.keys(state.areas).length || named.some((id) => !state.areas[id])) {
      const got = await ask<{ records?: PlanitArea[] }>(`${PLANIT}/api/areas/json?pg_sz=1000&select=area_id,area_name,long_name,area_type`);
      if (got && got !== "heavy") {
        const { names, spare, twice } = areaNames(got.records ?? []);
        Object.assign(state.areas, names);
        ctx.log(`AREAS ${got.records?.length ?? 0} listed, ${Object.keys(state.areas).length} matched, two for one council: ${twice.join(", ") || "none"}, not matched: ${spare.join(", ")}`);
      }
    }

    // First, the councils we show whose undecided applications PlanIt may have stopped going back to.
    const wales = Object.keys((await ctx.getState<Record<string, string>>("planning-wales")) ?? {});
    const oldest = new Date(Date.now() - OLD * DAY).toISOString().slice(0, 10);
    for (const id of named.length ? [] : dueALook([...inGuide, ...wales], state, today)) {
      const got = await pages(id, (page) => `${receivedUrl(state.areas[id], GUIDE_FROM, oldest, page)}&app_state=Undecided`, false);
      // Out of time or requests, it stays due. One whose question fails waits a month like the rest, so as not to hold them up.
      if (!got && /hours we read|out of requests|already stopped/.test(stop ?? "")) break;
      looked[id] = new Date().toISOString();
      if (got && got !== "heavy") checked[id] = lately(sinceLooked(got));
      ctx.log(`LOOKED ${id} ${got && got !== "heavy" ? JSON.stringify({ undecided: checked[id][1], lately: checked[id][0] }) : (got ?? "failed")}`);
      if (!got) break;
    }

    const lost = turns.filter((t) => !state.areas[t.id]).map((t) => t.id);
    if (lost.length) (named.length ? ctx.warn : ctx.log)(`no area of PlanIt's matches ${lost.join(", ")}`);
    for (const { id, since } of turns.filter((t) => state.areas[t.id])) {
      if (stop) break;
      if (since) {
        const got = await pages(id, (page) => changedUrl(state.areas[id], GUIDE_FROM, since, page), true);
        if (got && got !== "heavy") updated[id] = new Date().toISOString();
        ctx.log(`CHANGED ${id} since ${since}: ${got && got !== "heavy" ? got.apps.length : (got ?? "cut short")}`);
        // Where too much has changed for one answer, read the council right through instead.
        if (got !== "heavy") continue;
      }
      const all: Application[] = [];
      const kinds: string[] = [];
      const from = through[id] && !compare ? dayAfter(through[id]) : GUIDE_FROM;
      if (!compare && from === GUIDE_FROM) checked[id] = [0, 0];
      const parts = stretches(from, today, SMALL.has(id) ? 12 : 2);
      let left = parts.length;
      // How long ago PlanIt went back to each older application it still shows as undecided, in days.
      const ages: number[] = [];
      for (const [first, last] of parts) {
        const got = await stretch(id, first, last, !compare);
        if (!got) break;
        all.push(...got.apps);
        kinds.push(...got.kinds);
        const these = sinceLooked(got);
        ages.push(...these);
        left--;
        if (!compare) {
          through[id] = last;
          const [recent, undecided] = lately(these);
          checked[id] = [(checked[id]?.[0] ?? 0) + recent, (checked[id]?.[1] ?? 0) + undecided];
        }
      }
      const n = (s: string) => all.filter((x) => planningStatus(x) === s).length;
      const within = (days: number) => ages.filter((d) => d <= days).length;
      ctx.log(`PLANIT ${id} ${JSON.stringify({ read: all.length, from, partsLeft: left, approved: n("approved"), refused: n("refused"), waiting: n("waiting"), decided: n("decided"), unknown: n("unknown"), withdrawn: n("withdrawn"), olderWaiting: ages.length, lookedAtIn: { 15: within(15), 30: within(30), 45: within(45), 90: within(90) } })}`);
      ctx.log(`KIND ${id} (register | PlanIt | guide) ${commonWordings(kinds.map((k) => [k, 1] as const))}`);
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
      } else if (!left) {
        state.read[id] = updated[id] = looked[id] = new Date().toISOString();
        delete through[id];
        delete failed[id];
      } else if (!stop || !/hours we read|out of requests|already stopped|429/.test(stop)) failed[id] = new Date().toISOString();
    }
    await ctx.setState("planit-uk", state);
    if (!compare) await listReady(ctx);
    ctx.count("requests today", state.used);
    if (stop) ctx.log(`stopped: ${stop}`);
    if (problems.length) throw new PartialFailure(problems.join("; "));
  },
};
