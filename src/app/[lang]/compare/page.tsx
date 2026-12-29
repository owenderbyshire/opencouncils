import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { councilActivity } from "@/data/council";
import { bandDBills } from "@/data/council-tax";
import { href, type Locale } from "@/i18n/config";
import { formatMoney, formatNumber, formatPercent } from "@/i18n/format";
import { walesMessages } from "@/i18n/messages/wales";
import { getLocale } from "@/i18n/server";
import { Rich } from "@/i18n/rich";
import { LIVE_COUNCILS, councilShort, saidNo } from "@/lib/councils";
import type { Unfiltered } from "@/lib/lists";
import { pageMetadata } from "@/lib/metadata";
import { oneOf, type SearchParams } from "@/lib/params";
import { NATION_SLUGS, NATIONS, nationSlug } from "@/lib/register";

// Figures read for the whole UK, or as much of it as publishes them: Band D is England's and Wales's (src/data/council-tax.ts).
// Budgets, Welsh speakers, deprivation and rurality came from Welsh sources (StatsWales, WIMD, Welsh neighbourhood maps)
// and stay on opencouncil.wales.
const COLS = ["councillors", "meetings", "attendance", "bandD"] as const;
type Col = (typeof COLS)[number];

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const t = walesMessages[locale].compare;
  return pageMetadata({ locale, path: "/compare", title: t.title, description: t.lede });
}

// With a filter chosen, made when it is asked for (src/lib/lists.ts).
export const instant = false;

export default async function ComparePage({ searchParams, unfiltered }: PageProps<"/[lang]/compare"> & Unfiltered) {
  const locale = await getLocale();
  const t = walesMessages[locale].compare;
  return (
    <div className="container-page">
      <PageHeader title={t.title} lede={t.lede} />
      <Table locale={locale} filters={unfiltered ? {} : await searchParams} />
    </div>
  );
}

async function Table({ locale, filters: sp }: { locale: Locale; filters: SearchParams }) {
  const t = walesMessages[locale].compare;
  const nationKey = oneOf(sp, "nation", Object.keys(NATION_SLUGS));
  const nation = nationKey ? NATION_SLUGS[nationKey] : undefined;
  const [activity, tax] = await Promise.all([councilActivity(), bandDBills()]);
  const act = new Map(activity.map((a) => [a.councilId, a]));

  const link = (n?: string) => href(locale, `/compare${n ? `?nation=${n}` : ""}`);

  // Councils we read in full. The rest of the register is on /councils, where each has its own page.
  // By name and no other way: put in order by a figure, the table would rank them.
  const rows = LIVE_COUNCILS.filter((c) => !nation || c.nation === nation).map((c) => {
    const a = act.get(c.id);
    // Only where OpenCouncils holds a full year of the council's meetings, up to today: not where its records have stopped.
    const year = a?.fullYear && !saidNo(c.id) ? a : null;
    const values: Record<Col, number | null> = {
      councillors: a?.councillors || null,
      meetings: year?.meetings ?? null,
      // The Vale's minutes don't record absences, so its rate isn't comparable.
      attendance: year && c.id !== "vale-of-glamorgan" ? year.attendance : null,
      // The whole bill, where the council sends the bills: a gap for counties, Scotland and Northern Ireland.
      bandD: tax.bills[c.id] ?? null,
    };
    // "Under a year" is said of the meetings held. Where none is, there is no figure and nothing to wait for.
    return { id: c.id, name: councilShort(locale, c), nation: c.nation, values, partial: Boolean(a?.meetings) && !a?.fullYear };
  });
  rows.sort((x, y) => x.name.localeCompare(y.name, locale));

  const taxYear = (tax.year ?? "").replace(/^(\d{2})(\d{2})-(\d{2})$/, (_, c, a, b) => `${c}${a} to ${Number(b) < Number(a) ? Number(c) + 1 : c}${b}`);
  const show = (col: Col, v: number | null) => {
    if (v == null)
      return (
        <span className="text-ink-3">
          <span aria-hidden="true">–</span>
          <span className="sr-only">{t.noFigure}</span>
        </span>
      );
    if (col === "attendance") return formatPercent(locale, v);
    if (col === "bandD") return formatMoney(locale, v, 2);
    return formatNumber(locale, Math.round(v));
  };

  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <span className="mr-1 text-small font-semibold">{t.nation}</span>
        <Link href={link()} className="chip" aria-current={!nation ? "page" : undefined} scroll={false}>
          {t.all}
        </Link>
        {NATIONS.map((n) => (
          <Link key={n} href={link(nationSlug(n))} className="chip" aria-current={nation === n ? "page" : undefined} scroll={false}>
            {n}
          </Link>
        ))}
      </div>
      <p className="mb-3 measure-62 text-small text-ink-2">{t.dash}</p>
      <div className="overflow-x-auto border-t border-rule">
        <table className="data-table data-table-stack data-table-stack-across w-full">
          <thead>
            <tr>
              <th scope="col">{t.council}</th>
              {!nation ? (
                <th scope="col" className="hidden sm:table-cell">
                  {t.nationCol}
                </th>
              ) : null}
              {COLS.map((col) => (
                <th key={col} scope="col" className="text-right">
                  {t.cols[col]}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr key={r.id}>
                <th scope="row" className="text-left font-medium">
                  <Link href={href(locale, `/${r.id}`)}>{r.name}</Link>
                </th>
                {!nation ? <td className="hidden text-ink-2 sm:table-cell">{r.nation}</td> : null}
                {COLS.map((col) => (
                  <td key={col} data-label={t.cols[col]} className="tabular-nums sm:text-right">
                    {(col === "meetings" || col === "attendance") && r.partial && r.values[col] == null ? (
                      <span className="text-small text-ink-3">{t.waiting}</span>
                    ) : (
                      show(col, r.values[col])
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="mt-4 text-small text-ink-2">
        <Rich text={t.others} values={{ n: formatNumber(locale, rows.length) }} links={{ all: href(locale, "/councils") }} />
      </p>
      <section aria-labelledby="notes" className="mt-10 measure-62">
        <h2 id="notes" className="text-h3">
          {t.notesTitle}
        </h2>
        <dl className="mt-4 space-y-3 text-small">
          {COLS.map((col) => (
            <div key={col}>
              <dt className="font-semibold">{t.cols[col]}</dt>
              <dd className="text-ink-2">{col === "bandD" ? t.notes.bandD.replace("{year}", taxYear) : t.notes[col]}</dd>
            </div>
          ))}
        </dl>
      </section>
    </>
  );
}
