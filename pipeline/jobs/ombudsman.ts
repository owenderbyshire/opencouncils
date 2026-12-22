/**
 * Complaints about each English council that reached the Local Government and Social Care Ombudsman
 * (pipeline/sources/ombudsman.ts), kept as one `pipeline_state` entry, "ombudsman". Out of the
 * nightly run: the site turned our reader away on 22 December 2026, so run it only once the ombudsman agrees. Each
 * council's page is then read at most once a month, as the figures come out once a year. A page that fails, names another council or has figures that do not
 * add up keeps what was held.
 *
 *   pnpm pipeline ombudsman [--force] [--limit 20]
 */
import { REGISTER } from "../../data/curated/councils";
import { councilMatcher } from "../lib/council-names";
import { fetchText, type FetchResult } from "../lib/http";
import type { Job } from "../lib/job";
import { argNumber, mapLimit } from "../lib/util";
import { LGO_COUNCILS, councilPages, pageCouncil, parseCouncilNames, parseFigures, type OmbudsmanFigures } from "../sources/ombudsman";

export interface OmbudsmanState {
  councils: Record<string, OmbudsmanFigures & { readAt: string; url: string }>;
}

const MONTH = 27 * 24 * 60 * 60 * 1000;

export const ombudsmanJob: Job = {
  name: "ombudsman",
  watches: [{ tags: ["reference"], sources: [{ table: "pipeline_state", where: "key = 'ombudsman'", expr: "value::text" }] }],
  description: "Complaints about each English council that reached the ombudsman, from the ombudsman's own pages",
  async run(ctx) {
    const held = (await ctx.getState<OmbudsmanState>("ombudsman"))?.councils ?? {};
    const next = { ...held };
    const england = REGISTER.filter((c) => c.current && c.kind !== "combined" && c.nation === "England");
    // A county and a district can share a name.
    const county = councilMatcher(england.filter((c) => c.kind === "county"));
    const others = councilMatcher(england.filter((c) => c.kind !== "county"));
    const match = (name: string) => (/county council$/i.test(name) ? (county(name) ?? others(name)) : others(name));

    const list = await fetchText(LGO_COUNCILS, { fresh: true });
    const names = list.ok ? parseCouncilNames(list.text) : [];
    if (!names.length) {
      ctx.warn(`the ombudsman's list of councils was not read${list.ok ? "" : `: ${list.error}`}; keeping what was held`);
      return;
    }
    const due = names.flatMap((name) => {
      const c = match(name);
      if (!c) {
        ctx.warn(`no one council matches "${name}"`);
        return [];
      }
      const last = held[c.id]?.readAt;
      return ctx.args.force !== true && last && Date.now() - Date.parse(last) < MONTH ? [] : [{ name, id: c.id, london: c.kind === "london-borough" }];
    });
    ctx.count("up to date", names.length - due.length);

    let shut: string | null = null;
    // One page at a time: the site is slow to answer.
    await mapLimit(due.slice(0, argNumber(ctx.args, "limit") ?? due.length), 1, async ({ name, id, london }) => {
      if (shut) return;
      let url = "";
      let page: FetchResult | null = null;
      for (url of councilPages(name, london)) {
        page = await fetchText(url, { fresh: true, retries: 2 });
        if (page.ok || page.status !== 404) break;
      }
      if (!page) return;
      // The site turned to asking for JavaScript and cookies after about 140 pages (22 December 2026). That is a bot check:
      // nothing more is asked for in this run, and what was read before it is kept.
      if (/enable JavaScript and cookies/i.test(page.ok ? page.text : page.error) || (page.ok && !pageCouncil(page.text))) {
        shut = name;
        return;
      }
      const heading = page.ok ? pageCouncil(page.text) : null;
      const figures = page.ok ? parseFigures(page.text) : null;
      // The page must be about this council: a wrong match would put one council's complaints on another's page.
      const why = !page.ok ? page.error : match(heading ?? "")?.id !== id ? `the page is headed "${heading ?? ""}"` : !figures ? "no figures that add up on the page" : null;
      if (why || !figures) {
        ctx.warn(`${name}: ${why}; ${held[id] ? "keeping what was held" : "left as a gap"}`);
        ctx.count("not read");
        return;
      }
      next[id] = { ...figures, readAt: new Date().toISOString(), url };
      ctx.count("read");
    });
    if (shut) ctx.warn(`stopped at ${shut}: the site no longer sends its page to us, which reads as a bot check`);
    if (Object.keys(next).length) await ctx.setState("ombudsman", { councils: next } satisfies OmbudsmanState);
  },
};
