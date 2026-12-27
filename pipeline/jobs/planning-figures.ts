/**
 * Planning decisions by planning authority, from each nation's own open figures (pipeline/sources/planning-figures.ts),
 * for the planning guide. Kept as one `pipeline_state` entry, "planning-figures". Run by hand when a new release is
 * out, after changing its address and period below. A nation that comes back empty keeps what it had.
 *
 *   pnpm pipeline planning-figures [--print]
 */
import { fetchBytes, fetchText } from "../lib/http";
import { PartialFailure, type Job } from "../lib/job";
import { REGISTER, type RegisterEntry } from "../../data/curated/councils";
import { councilMatcher } from "../lib/council-names";
import { readOds } from "../lib/ods";
import { surveyAuthority } from "../sources/dm-survey";
import { addUp, parseNiDataset, parsePs2, parseWelshSurvey, type AuthorityFigures } from "../sources/planning-figures";

const PS2 = "https://assets.publishing.service.gov.uk/media/6ab280b6a9c3d267bcccecfb/PS2_data_-_last_four_quarters_open_data_table__202606_.csv";
const WALES = "https://www.gov.wales/sites/default/files/publications/2026-07/development-management-quarterly-survey-january-to-march-2026_0.ods";
const NI = "https://admin.opendatani.gov.uk/dataset/77d2f25e-cc5a-495a-9e6c-d2fe2e3b6869/resource/b9f0315f-5ce8-4dac-904d-06b6e4711fdf/download/planning-statistics-2025-26-dataset.csv";

export type NationFigures = {
  readAt: string;
  /** First and last day the figures cover. */
  from: string;
  to: string;
  /** The page a reader can check them on. */
  page: string;
  total: Omit<AuthorityFigures, "name">;
  authorities: AuthorityFigures[];
  /** Authorities left out because a quarter is missing. */
  gaps: string[];
};
export type PlanningFigures = Partial<Record<"england" | "wales" | "ni", NationFigures>>;

const PARKS: Record<string, string> = { "bannau-brycheiniog": "Bannau Brycheiniog National Park", eryri: "Eryri National Park", "pembrokeshire-coast": "Pembrokeshire Coast National Park" };

export const planningFiguresJob: Job = {
  name: "planning-figures",
  watches: [{ tags: ["reference"], sources: [{ table: "pipeline_state", where: "key = 'planning-figures'", expr: "value::text" }] }],
  description: "Planning decisions by authority in England, Wales and Northern Ireland, from official open figures",
  async run(ctx) {
    const next: PlanningFigures = (await ctx.getState<PlanningFigures>("planning-figures")) ?? {};
    const problems: string[] = [];
    const current = (nation: string) => REGISTER.filter((c) => c.current && c.nation === nation && c.kind !== "combined" && c.kind !== "county");
    const named = (list: AuthorityFigures[], find: (name: string) => RegisterEntry | null | undefined) =>
      list.map((a) => {
        const name = a.name.replace(/\uFFFD/g, "’"); // the file is not in UTF-8
        const c = find(name);
        if (!c) ctx.log(`no council in the register for "${name}"`);
        return { ...a, id: c?.id ?? name.toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, ""), name: c?.short ?? name };
      });
    const keep = (nation: keyof PlanningFigures, least: number, about: Pick<NationFigures, "from" | "to" | "page">, authorities: AuthorityFigures[], gaps: string[]) => {
      if (authorities.length < least) return void problems.push(`${nation}: only ${authorities.length} authorities read; keeping what was held`);
      const total = addUp(authorities);
      next[nation] = { readAt: new Date().toISOString(), ...about, total, authorities: authorities.sort((a, b) => a.name.localeCompare(b.name)), gaps };
      ctx.count(`${nation} authorities`, authorities.length);
      if (ctx.args.print === true) ctx.log(`HOLD ${nation} ${JSON.stringify(next[nation])}`);
      ctx.log(`${nation}: ${JSON.stringify(total)}; left out: ${gaps.join(", ") || "none"}`);
    };

    const ps2 = await fetchText(PS2, { fresh: true, timeoutMs: 60_000 });
    if (!ps2.ok) problems.push(`england: ${ps2.error}`);
    else {
      const got = parsePs2(ps2.text);
      if (!/1 October 2025 - 30 September 2026/.test(got.period)) problems.push(`england: the file covers "${got.period}", not the year expected`);
      else keep("england", 300, { from: "2025-10-01", to: "2026-09-30", page: "https://www.gov.uk/government/statistics/planning-applications-in-england-july-to-september-2026" }, named(got.authorities, councilMatcher(current("England"))), got.gaps);
    }

    const wales = await fetchBytes(WALES);
    if (!wales.ok) problems.push(`wales: ${wales.error}`);
    else {
      const got = parseWelshSurvey(readOds(wales.bytes), "2025-26");
      const welsh = got.authorities.map((a) => {
        const id = surveyAuthority(a.name) ?? undefined;
        return { ...a, id, name: PARKS[id ?? ""] ?? REGISTER.find((c) => c.id === id)?.short ?? a.name };
      });
      keep("wales", 20, { from: "2025-04-01", to: "2026-03-31", page: "https://www.gov.wales/development-management-quarterly-survey-january-march-2026" }, welsh, got.gaps);
    }

    const ni = await fetchText(NI, { fresh: true, timeoutMs: 90_000 });
    if (!ni.ok) problems.push(`ni: ${ni.error}`);
    else keep("ni", 11, { from: "2025-04-01", to: "2026-03-31", page: "https://www.data.gov.uk/dataset/77d2f25e-cc5a-495a-9e6c-d2fe2e3b6869/northern-ireland-planning-statistics-annual-dataset" }, named(parseNiDataset(ni.text), councilMatcher(current("Northern Ireland"))), []);

    await ctx.setState("planning-figures", next);
    if (problems.length) throw new PartialFailure(problems.join("; "));
  },
};
