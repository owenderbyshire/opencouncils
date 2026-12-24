import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader } from "@/components/page-header";
import { BlockSkeleton } from "@/components/skeleton";
import { councilActivity } from "@/data/council";
import { bandDBills } from "@/data/council-tax";
import { href, type Locale } from "@/i18n/config";
import { formatMoney, formatNumber, formatPercent } from "@/i18n/format";
import { common } from "@/i18n/messages/common";
import { walesMessages } from "@/i18n/messages/wales";
import { getLocale } from "@/i18n/server";
import { Rich } from "@/i18n/rich";
import { LIVE_COUNCILS, councilShort } from "@/lib/councils";
import { pageMetadata } from "@/lib/metadata";
import { oneOf, param, type SearchParams } from "@/lib/params";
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

export default async function ComparePage({ searchParams }: PageProps<"/[lang]/compare">) {
  const locale = await getLocale();
  const t = walesMessages[locale].compare;
  return (
    <div className="container-page">
      <PageHeader title={t.title} lede={t.lede} />
      <Suspense fallback={<BlockSkeleton lines={12} label={common[locale].words.loading} />}>
        <Table locale={locale} searchParams={searchParams as Promise<SearchParams>} />
      </Suspense>
    </div>
  );
}

async function Table({ locale, searchParams }: { locale: Locale; searchParams: Promise<SearchParams> }) {
  const t = walesMessages[locale].compare;
  const sp = await searchParams;
  const raw = param(sp, "sort");
  const sort: Col | null = COLS.includes(raw as Col) ? (raw as Col) : null;
  const nationKey = oneOf(sp, "nation", Object.keys(NATION_SLUGS));
  const nation = nationKey ? NATION_SLUGS[nationKey] : undefined;
  const [activity, tax] = await Promise.all([councilActivity().catch(() => []), bandDBills().catch(() => ({ year: null, bills: {} as Record<string, number> }))]);
  const act = new Map(activity.map((a) => [a.councilId, a]));

  const link = (next: { nation?: string; sort?: Col | null }) => {
    const q = new URLSearchParams();
    const n = "nation" in next ? next.nation : nationKey;
    const so = "sort" in next ? next.sort : sort;
    if (n) q.set("nation", n);
    if (so) q.set("sort", so);
    const qs = q.toString();
    return href(locale, `/compare${qs ? `?${qs}` : ""}`);
  };

  // Councils we read in full. The rest of the register is on /councils, where each has its own page.
  const rows = LIVE_COUNCILS.filter((c) => !nation || c.nation === nation).map((c) => {
    const a = act.get(c.id);
    const values: Record<Col, number | null> = {
      councillors: a?.councillors || null,
      // Only where OpenCouncils holds a full year of the council's meetings.
      meetings: a?.fullYear ? a.meetings : null,
      // The Vale's minutes don't record absences, so its rate isn't comparable.
      attendance: a?.fullYear && c.id !== "vale-of-glamorgan" ? a.attendance : null,
      // The whole bill, where the council sends the bills: a gap for counties, Scotland and Northern Ireland.
      bandD: tax.bills[c.id] ?? null,
    };
    return { id: c.id, name: councilShort(locale, c), nation: c.nation, values, partial: !a?.fullYear };
  });
  // Missing values sort last whichever way the column runs.
  if (sort)
    rows.sort(
      (x, y) =>
        (x.values[sort] == null ? 1 : 0) - (y.values[sort] == null ? 1 : 0) ||
        (y.values[sort] ?? 0) - (x.values[sort] ?? 0) ||
        x.name.localeCompare(y.name, locale),
    );
  else rows.sort((x, y) => x.name.localeCompare(y.name, locale));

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
        <Link href={link({ nation: undefined })} className="chip" aria-current={!nation ? "page" : undefined} scroll={false}>
          {t.all}
        </Link>
        {NATIONS.map((n) => (
          <Link key={n} href={link({ nation: nationSlug(n) })} className="chip" aria-current={nation === n ? "page" : undefined} scroll={false}>
            {n}
          </Link>
        ))}
      </div>
      {/* On a phone the table stacks and its headings go, so the same sort links sit here. */}
      <div className="mb-4 flex flex-wrap items-center gap-2 sm:hidden">
        <span className="mr-1 text-small font-semibold">{t.sortBy}</span>
        <Link href={link({ sort: null })} className="chip" aria-current={sort ? undefined : "true"} scroll={false}>
          {t.byName}
        </Link>
        {COLS.map((col) => (
          <Link key={col} href={link({ sort: col })} className="chip" aria-current={sort === col ? "true" : undefined} scroll={false}>
            {t.cols[col]}
          </Link>
        ))}
      </div>
      <p className="mb-3 measure-62 text-small text-ink-2">{t.dash}</p>
      <div className="overflow-x-auto border-t border-rule">
        <table className="data-table data-table-stack data-table-stack-across w-full">
          <thead>
            <tr>
              <th scope="col">
                <Link href={link({ sort: null })} aria-current={sort ? undefined : "true"} scroll={false}>
                  {t.council}
                </Link>
              </th>
              {!nation ? (
                <th scope="col" className="hidden sm:table-cell">
                  {t.nationCol}
                </th>
              ) : null}
              {COLS.map((col) => (
                <th key={col} scope="col" className="text-right" aria-sort={sort === col ? "descending" : undefined}>
                  <Link href={link({ sort: col })} className={sort === col ? "font-semibold" : ""} scroll={false}>
                    {t.cols[col]}
                  </Link>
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
