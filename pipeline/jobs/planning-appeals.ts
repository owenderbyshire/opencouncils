/**
 * How planning appeals went for each English council, for the planning guide. Run by hand when the Planning
 * Inspectorate puts out a new month: change DATABASE and the year it covers. Kept in pipeline_state under
 * `planning-appeals`.
 *
 *   pnpm pipeline planning-appeals [--look]
 */
import { REGISTER } from "../../data/curated/councils";
import { councilMatcher } from "../lib/council-names";
import { fetchBytes } from "../lib/http";
import type { Job } from "../lib/job";
import { readXlsx } from "../lib/xlsx";
import { appealTable, countAppeals, excelDay, type AppealPair } from "../sources/planning-appeals";

const DATABASE = "https://assets.publishing.service.gov.uk/media/6afc62401ac98ad124e088e3/Casework_Database_-_2611.xlsx";
const FROM = "2025-11-01";
const TO = "2026-10-31";
const PAGE = "https://www.gov.uk/government/statistics/planning-inspectorate-appeals-database";

export type PlanningAppeals = { readAt: string; from: string; to: string; page: string; england: { homes: AppealPair; others: AppealPair }; councils: Record<string, { homes: AppealPair; others: AppealPair }> };

export const planningAppealsJob: Job = {
  name: "planning-appeals",
  watches: [{ tags: ["planning"], sources: [{ table: "pipeline_state", where: "key = 'planning-appeals'", expr: "value::text" }] }],
  description: "Planning appeals allowed and dismissed by council in England, from the Planning Inspectorate",
  async run(ctx) {
    const file = await fetchBytes(DATABASE);
    if (!file.ok) throw new Error(file.error);
    const sheets = readXlsx(file.bytes);
    if (ctx.args.look === true) {
      // The file's own words for each kind and outcome in the year, as counts.
      const { head, rows } = appealTable(sheets);
      const day = head.indexOf("Decision Date");
      const year = rows.filter((r) => (excelDay(r[day] ?? "") ?? "") >= FROM);
      ctx.log(`LOOK ${rows.length} rows, ${year.length} since ${FROM}, newest ${year.map((r) => excelDay(r[day])!).sort().at(-1)}; columns ${head.join(" | ")}`);
      for (const pair of [["Type of Casework", "Decision"], ["Type of Casework", "Type - Detail"], ["Appeal Type Reason"], ["Link Status"]]) {
        const n = new Map<string, number>();
        for (const r of year) n.set(pair.map((p) => r[head.indexOf(p)] ?? "").join(" / "), (n.get(pair.map((p) => r[head.indexOf(p)] ?? "").join(" / ")) ?? 0) + 1);
        for (const [k, v] of [...n].sort((a, b) => b[1] - a[1]).slice(0, 30)) ctx.log(`LOOK ${v} ${k}`);
      }
      return;
    }
    const counted = countAppeals(sheets, FROM, TO);
    const find = councilMatcher(REGISTER.filter((c) => c.current && c.nation === "England" && c.kind !== "combined" && c.kind !== "county"));
    const next: PlanningAppeals = { readAt: new Date().toISOString(), from: FROM, to: TO, page: PAGE, england: { homes: [0, 0], others: [0, 0] }, councils: {} };
    const add = (to: AppealPair, n: AppealPair) => {
      to[0] += n[0];
      to[1] += n[1];
    };
    for (const a of counted) {
      add(next.england.homes, a.homes);
      add(next.england.others, a.others);
      const id = find(a.name)?.id ?? (/national park|development corporation/i.test(a.name) ? a.name.toLowerCase().replace(/ authority$/, "").replace(/[^a-z]+/g, "-") : null);
      if (!id) {
        ctx.log(`no current council for "${a.name}": ${a.homes.join("/")} home, ${a.others.join("/")} other`);
        continue;
      }
      const mine = (next.councils[id] ??= { homes: [0, 0], others: [0, 0] });
      add(mine.homes, a.homes);
      add(mine.others, a.others);
    }
    const total = next.england.homes[0] + next.england.homes[1] + next.england.others[0] + next.england.others[1];
    if (Object.keys(next.councils).length < 250 || total < 5000) throw new Error(`only ${total} appeals in ${Object.keys(next.councils).length} councils: the file may have changed, so what was held stays`);
    ctx.log(`APPEALS ${JSON.stringify(next.england)} in ${Object.keys(next.councils).length} councils`);
    if (ctx.args.print === true) ctx.log(`HOLD ${JSON.stringify(next)}`);
    await ctx.setState("planning-appeals", next);
  },
};
