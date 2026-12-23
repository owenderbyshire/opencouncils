/** Reads the Government's lists of local plans and local authorities (planning.data.gov.uk). */
import { csvRecords } from "./statswales";

export type LocalPlan = { name: string; adopted: string | null; until: number | null; url: string | null };

/** A plan's name without years or the council's style, to tell when two entries are one plan. */
const bare = (n: string) => n.toLowerCase().replace(/london borough of|royal borough of|borough council|city council|district council|council|borough|district|adopted|\d{4}|\bto\b|[^a-z ]/g, " ").replace(/\s+/g, " ").trim();

const web = (u: string | undefined) => (u && /^https:\/\/[^\s"<>]+$/.test(u) ? u : null);

/** Plans by the authority's GSS code: those adopted, newest first, and the newest one still being made. */
export function plansByAuthority(plansCsv: string, authoritiesCsv: string): Map<string, { adopted: LocalPlan[]; coming: LocalPlan | null }> {
  const gss = new Map(csvRecords(authoritiesCsv).filter((a) => !a["end-date"]).map((a) => [a.entity, a["statistical-geography"]]));
  const by = new Map<string, LocalPlan[]>();
  for (const p of csvRecords(plansCsv)) {
    const code = gss.get(p["organisation-entity"]);
    const name = (p.name ?? "").replace(/\s+/g, " ").trim();
    if (!code || !name || p["end-date"]) continue;
    const year = Number((p["period-end-date"] ?? "").slice(0, 4));
    by.set(code, [...(by.get(code) ?? []), { name, adopted: /^\d{4}-\d{2}-\d{2}$/.test(p["adopted-date"] ?? "") ? p["adopted-date"] : null, until: year > 2000 ? year : null, url: web(p["documentation-url"]) }]);
  }
  const out = new Map<string, { adopted: LocalPlan[]; coming: LocalPlan | null }>();
  for (const [code, plans] of by) {
    // The list sometimes holds one plan twice under two names ("Bromley Local Plan", "London Borough of Bromley Local Plan 2019").
    const twice = (p: LocalPlan, i: number, all: LocalPlan[]) => /local plan/i.test(p.name) && all.findIndex((q) => q.adopted === p.adopted && /local plan/i.test(q.name) && bare(q.name) === bare(p.name)) < i;
    const adopted = plans.filter((p) => p.adopted).sort((a, b) => b.adopted!.localeCompare(a.adopted!) || a.name.length - b.name.length).filter((p, i, all) => !twice(p, i, all));
    // A draft of the plan that was later adopted stays on the list. One that runs further ahead is a new plan.
    const reach = Math.max(0, ...adopted.map((p) => p.until ?? 0));
    const coming = plans.filter((p) => !p.adopted && p.until && p.until > reach && (reach > 0 || !adopted.length)).sort((a, b) => b.until! - a.until!)[0] ?? null;
    if (adopted.length || coming) out.set(code, { adopted, coming });
  }
  return out;
}
