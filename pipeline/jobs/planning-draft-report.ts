/**
 * Read-only: what the planning records held say about each council named, for the draft planning tool. What was
 * decided, how long it took and what people apply for, from planning_applications. No address, name or postcode is
 * printed. Every query runs in a read-only transaction. The report is in the run log.
 *
 *   pnpm pipeline planning-draft-report --council ashford,epping-forest,reading
 *   pnpm pipeline planning-draft-report --privacy     checks what the public guide would show for addresses and names
 */
import { sql } from "drizzle-orm";
import { planningStatus } from "../../src/lib/planning-status";
import { councilGuide, GUIDE_FROM, type GuideApp, type Reasons } from "../../src/lib/planning-guide";
import { REMOVED } from "../../src/lib/planning-privacy";
import type { Job, JobContext } from "../lib/job";
import type { HeldReasons } from "./planning-reasons";
import { planningTheme } from "../lib/planning-themes";
import { argString } from "../lib/util";

type App = { reference: string; description: string | null; type: string | null; state: string | null; start: string | null; decided: string | null; decision: string | null; level: string | null; ward: string | null; url: string | null };

const DAY = 86_400_000;
/** The registers were last read on this day, so nothing later is known. */
const READ = "2026-12-15";

/**
 * What the public planning guide would show for a council, checked against each application's own address on the
 * register: is any part of it still there? Prints counts, and the words around a miss with every digit hidden.
 */
async function privacyCheck(ctx: JobContext, id: string) {
  const apps = [...(await ctx.db.execute<GuideApp & { address: string | null; read: string }>(sql`
    select reference, description, app_type as type, app_state as state, start_date::text as start, decided_date::text as decided, decision, ward, url, address,
      (max(updated_at) over ())::date::text as read
    from planning_applications where authority = ${id} and reference is not null and start_date >= ${GUIDE_FROM}::date`))];
  const guide = councilGuide(apps, (await ctx.getState<Reasons>(`planning-reasons:${id}`)) ?? {}, apps[0].read);
  const shown = [...guide.homeRefusals, ...guide.refusals, ...guide.approvals];
  const words = shown.map((s) => [s.d, ...("r" in s ? s.r : [])].join(" "));
  // The first line of every address held for the council, without its number: the street or the house's name.
  const places = new Set(apps.flatMap((a) => (a.address ?? "").split(",").slice(0, 2)).map((x) => x.replace(/^[\s\d\w]*\d\w*\s+/, "").trim()).filter((x) => /^[A-Z][a-z]+ [A-Z]/.test(x)));
  const left = words.flatMap((w) => [...places].filter((p) => w.includes(p)).map((p) => w.slice(Math.max(0, w.indexOf(p) - 40), w.indexOf(p) + p.length + 25)));
  const names = words.filter((w) => /\b(?:Mr|Mrs|Ms|Miss|Dr)\b/.test(w)).length;
  const homeLinks = shown.filter((s) => ["extension", "loft", "outbuilding", "listed"].includes(s.t) && (s.u || s.ref || s.w)).length;
  ctx.log(`${id}: PRIVACY ${JSON.stringify({ read: guide.read, applications: guide.total, shown: shown.length, addressesRemoved: words.join(" ").split(REMOVED).length - 1, placesChecked: places.size, left: left.length, names, homeLinks, homes: [guide.homes.refused, guide.homes.read], others: [guide.others.refused, guide.others.read], listed: guide.refusals.length })}`);
  for (const x of new Set(left)) ctx.log(`${id}: LEFT ${x.replace(/\d/g, "#")}`);
}

export const planningDraftReportJob: Job = {
  name: "planning-draft-report",
  description: "Read-only: outcomes, speed and themes in the planning records held for given councils",
  async run(ctx) {
    if (ctx.args.api === true) {
      // Which fields of planning applications our own public API gives out, as counts.
      const site = process.env.SITE_URL ?? process.env.NEXT_PUBLIC_SITE_URL ?? "https://www.opencouncils.com";
      const res = await fetch(`${site.replace(/\/$/, "")}/api/v1/planning?from=2026-06-15&size=1000`);
      const got = (await res.json().catch(() => null)) as Record<string, unknown> | null;
      const list = (Object.values(got ?? {}).find(Array.isArray) ?? []) as Record<string, unknown>[];
      ctx.log(`API ${res.status}: total ${String(got?.total)}, read ${list.length}, authorities ${new Set(list.map((r) => r.authority)).size}, with address ${list.filter((r) => r.address).length}, postcode ${list.filter((r) => r.postcode).length}, map point ${list.filter((r) => r.lat).length}`);
    }
    for (const id of (argString(ctx.args, "council") ?? "ashford,epping-forest,reading").split(",")) {
      if (ctx.args.privacy === true) {
        await privacyCheck(ctx, id);
        continue;
      }
      const apps = await ctx.db.transaction(
        async (tx) => [...(await tx.execute<App>(sql`
          select reference, description, app_type as type, app_state as state, start_date::text as start, decided_date::text as decided, decision, decided_by as level, ward, url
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
        for (const r of rows.filter((x) => x.status === "refused")) {
          const h = held[r.reference];
          const hide = (t: string) => t.replace(/\s+/g, " ").replace(/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/g, "").replace(/\b(?:nos?\.? ?)?\d{1,3}[a-zA-Z]?(?=,? [A-Z][a-z]+ (?:Road|Street|Lane|Avenue|Close|Drive|Way|Hill|Gardens|Crescent|Place|Court|Green|Terrace|Rise|Grove))/gi, "[number]").replace(/\bnos?\.? ?\d+[a-zA-Z]?\b/gi, "[number]");
          ctx.log(`${id}: REFUSED ${JSON.stringify({ t: r.theme, ref: r.reference, decided: r.decided, ward: r.ward, url: r.url, d: hide(r.description ?? "").slice(0, 220), k: h?.kinds ?? [], l: h?.local ?? [], n: h?.national ?? [], r: (h?.reasons ?? []).map((x) => hide(x).slice(0, 700)) })}`);
        }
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
      const words = (list: string[]) => {
        const c = new Map<string, number>();
        for (const d of list) for (const w of new Set(d.toLowerCase().match(/[a-z]{4,}/g) ?? [])) c.set(w, (c.get(w) ?? 0) + 1);
        return [...c].sort((x, y) => y[1] - x[1]).slice(0, 25).map(([w, n]) => `${w} ${n}`).join(", ");
      };
      ctx.log(`${id}: OTHER WORDS ${words(rows.filter((r) => r.theme === "other").map((r) => r.description ?? ""))}`);
      ctx.log(`${id}: MISSING themes ${rows.filter((r) => r.theme === "other").slice(0, 20).map((r) => `[${r.type}] ${(r.description ?? "").replace(/\s+/g, " ").replace(/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/gi, "").slice(0, 90)}`).join(" | ")}`);
      for (const t of themes.filter((x) => x !== "other")) {
        // The newest decisions of each kind, refusals first, so the draft can show real examples.
        const done = rows.filter((r) => r.theme === t && (r.status === "approved" || r.status === "refused")).sort((x, y) => (y.decided ?? "").localeCompare(x.decided ?? ""));
        for (const r of [...done.filter((x) => x.status === "refused").slice(0, 4), ...done.filter((x) => x.status === "approved").slice(0, 4)])
          ctx.log(`${id}: EXAMPLE ${JSON.stringify({ t, ref: r.reference, s: r.status, start: r.start, decided: r.decided, days: r.days, ward: r.ward, url: r.url, d: (r.description ?? "").replace(/\s+/g, " ").replace(/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/gi, "").slice(0, 200) })}`);
      }
    }
  },
};
