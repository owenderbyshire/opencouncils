/**
 * Read-only report on two open official sources for England: the Government's planning decision figures for each
 * authority (PS2, last four quarters) and the national list of local plans on planning.data.gov.uk. Stores nothing.
 *
 *   pnpm pipeline planning-sources-report
 */
import { fetchText } from "../lib/http";
import type { Job } from "../lib/job";
import { parseCsv } from "../sources/statswales";

const PS2 = "https://assets.publishing.service.gov.uk/media/6ab280b6a9c3d267bcccecfb/PS2_data_-_last_four_quarters_open_data_table__202606_.csv";
const PLANS = "https://files.planning.data.gov.uk/dataset/local-plan.csv";
const NAMES = /ashford|burnley|cumberland|epping|folkestone|haringey|havant|manchester|reading|rochdale|salford/i;

export const planningSourcesReportJob: Job = {
  name: "planning-sources-report",
  description: "Read-only: what England's official planning figures and local plan list hold",
  async run(ctx) {
    const ps2 = await fetchText(PS2, { fresh: true, timeoutMs: 60_000 });
    if (!ps2.ok) throw new Error(ps2.error);
    const all = parseCsv(ps2.text);
    const at = all.findIndex((r) => r[1] === "LPANM");
    const head = all[at];
    ctx.log(`PERIOD ${all[at - 1]?.[0]} | ${head.length} columns: ${head.filter((h) => /total decisions/i.test(h) && /\(all\)|PAs\)$/.test(h)).map((h) => h.replace("Total decisions; ", "")).join(" ~ ").slice(0, 3500)}`);
    const data = all.slice(at + 1).filter((r) => r[1] && r[3]);
    ctx.log(`ROWS ${data.length}, authorities ${new Set(data.map((r) => r[1])).size}, quarters ${[...new Set(data.map((r) => r[3]))].join(", ")}`);
    const kinds = ["grand total", "major total", "minor total", "(other) total"].filter((k) => head.includes(`Total granted; ${k} (all)`));
    const add = (rows: string[][], name: string) => {
      const c = head.indexOf(name);
      return c < 0 ? null : rows.reduce<number | null>((n, r) => (n === null || !/^[\d,]+$/.test(r[c].trim()) ? null : n + Number(r[c].replace(/,/g, ""))), 0);
    };
    const line = (rows: string[][]) =>
      kinds
        .map((k) => {
          const [g, x, d, t, pd, pt] = [`Total granted; ${k} (all)`, `Total refused; ${k} (all)`, `Total decisions; ${k} (excluding PAs)`, `Total decisions in time; ${k} (excluding PAs)`, `Total decisions; ${k} (PAs only)`, `Total decisions in time; ${k} (PAs only)`].map((n) => add(rows, n));
          return `${k}: granted ${g} refused ${x} share ${g !== null && x ? ((g / (g + x)) * 100).toFixed(1) : "-"}% | statutory time ${t}/${d}, agreed extension ${pt}/${pd}`;
        })
        .join(" ; ");
    const names = [...new Set(data.map((r) => r[1]))];
    for (const n of names.filter((x) => NAMES.test(x))) {
      const rows = data.filter((r) => r[1] === n);
      ctx.log(`COUNCIL ${n} (${rows.length} quarters): ${line(rows)}`);
    }
    // By development type, for the councils in the draft tool and for every authority with a full year of figures.
    const types = head.filter((h) => /^Total granted; .*\(all\)$/.test(h)).map((h) => h.slice("Total granted; ".length));
    const byType = (rows: string[][]) =>
      types.map((k) => [k, add(rows, `Total granted; ${k}`), add(rows, `Total refused; ${k}`)] as const).filter(([, g, x]) => g || x).map(([k, g, x]) => `${k.replace(/ \(all\)$/, "")} ${g}/${x}`).join(" ~ ");
    for (const n of names.filter((x) => /^(ashford|epping forest|reading)$/i.test(x))) ctx.log(`TYPES ${n}: ${byType(data.filter((r) => r[1] === n))}`);
    const full = names.map((n) => data.filter((r) => r[1] === n)).filter((rows) => rows.length === 4 && add(rows, "Total granted; grand total (all)") !== null);
    ctx.log(`TYPES England, ${full.length} authorities with four full quarters: ${byType(full.flat())}`);
    ctx.log(`GAPS authorities without four full quarters: ${names.filter((n) => data.filter((r) => r[1] === n).length < 4 || add(data.filter((r) => r[1] === n), "Total granted; grand total (all)") === null).join(", ")}`);

    const plans = await fetchText(PLANS, { fresh: true, timeoutMs: 60_000 });
    if (!plans.ok) throw new Error(plans.error);
    const [h, ...rows] = parseCsv(plans.text);
    const col = (r: string[], c: string) => r[h.indexOf(c)] ?? "";
    const orgs = (rs: string[][]) => new Set(rs.map((r) => col(r, "organisation-entity"))).size;
    const adopted = rows.filter((r) => col(r, "adopted-date"));
    ctx.log(`PLANS ${rows.length} from ${orgs(rows)} bodies; adopted ${adopted.length} from ${orgs(adopted)}; with a document link ${rows.filter((r) => col(r, "document-url")).length}, a web page ${rows.filter((r) => col(r, "documentation-url")).length}, homes required ${rows.filter((r) => col(r, "required-housing")).length}`);
    for (const r of rows.filter((x) => NAMES.test(`${col(x, "reference")} ${col(x, "name")}`))) ctx.log(`PLAN ${col(r, "reference")} | ${col(r, "name")} | adopted ${col(r, "adopted-date") || "-"} | homes ${col(r, "required-housing") || "-"} | document ${col(r, "document-url") ? "yes" : "no"}`);
  },
};
