import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader } from "@/components/page-header";
import { papersHeld } from "@/data/council";
import { href, type Locale } from "@/i18n/config";
import { formatDate, formatNumber } from "@/i18n/format";
import { ukMessages } from "@/i18n/messages/uk";
import { Rich } from "@/i18n/rich";
import { getLocale } from "@/i18n/server";
import type { Unfiltered } from "@/lib/lists";
import { pageMetadata } from "@/lib/metadata";
import { oneOf, type SearchParams } from "@/lib/params";
import { countHeld, heldWords, type RecordsHeld } from "@/lib/records-held";
import { KINDS, NATION_SLUGS, NATIONS, councilPath, councilsIn, kindLines, nationSlug, type CouncilKind, type RegisterEntry } from "@/lib/register";

const REGISTER_SOURCE = "https://github.com/mysociety/uk_local_authority_names_and_codes";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const t = ukMessages[locale].index;
  return pageMetadata({ locale, path: "/councils", title: t.title, description: t.lede });
}

// With a filter chosen, made when it is asked for (src/lib/lists.ts).
export const instant = false;

export default async function CouncilsPage({ searchParams, unfiltered }: PageProps<"/[lang]/councils"> & Unfiltered) {
  const locale = await getLocale();
  const t = ukMessages[locale].index;
  return (
    <div className="container-page">
      <PageHeader title={t.title} lede={t.lede} />
      <List locale={locale} filters={unfiltered ? {} : await searchParams} />
      <p className="mt-8 measure-62 text-meta text-ink-3">
        <Rich text={t.source} links={{ source: REGISTER_SOURCE }} />
      </p>
    </div>
  );
}

async function List({ locale, filters: sp }: { locale: Locale; filters: SearchParams }) {
  const t = ukMessages[locale];
  const nationKey = oneOf(sp, "nation", Object.keys(NATION_SLUGS));
  const nation = nationKey ? NATION_SLUGS[nationKey] : undefined;
  const kind = oneOf(sp, "type", KINDS) as CouncilKind | undefined;
  const rows = councilsIn(nation, kind);
  const papers = await papersHeld();
  const held = (id: string): RecordsHeld => (!papers[id] ? "none" : papers[id].minutes ? "decisions" : "meetings");
  const link = (next: { nation?: string; type?: string }) => {
    const q = new URLSearchParams();
    const n = "nation" in next ? next.nation : nationKey;
    const k = "type" in next ? next.type : kind;
    if (n) q.set("nation", n);
    if (k) q.set("type", k);
    const s = q.toString();
    return href(locale, `/councils${s ? `?${s}` : ""}`);
  };
  const kindsHere = KINDS.filter((k) => councilsIn(nation, k).length);
  const without = rows.filter((c) => held(c.id) === "none");
  // Those whose records we have come first and the others are folded away (Owen, 31 December 2026), unless the list has no others.
  const first = without.length < rows.length ? rows.filter((c) => held(c.id) !== "none") : rows;
  // Scotland, Wales and Northern Ireland have one kind of council each, so there is nothing to choose but still something to explain.
  const explained = kind ?? (kindsHere.length === 1 ? kindsHere[0] : undefined);
  const table = (list: RegisterEntry[]) => (
    <table className="data-table w-full">
      <thead>
        <tr>
          <th scope="col">{t.index.colCouncil}</th>
          <th scope="col" className="max-sm:hidden">
            {t.index.colType}
          </th>
          {!nation ? (
            <th scope="col" className="max-sm:hidden">
              {t.index.colNation}
            </th>
          ) : null}
          <th scope="col" className="text-right">
            {t.index.colPopulation}
          </th>
          <th scope="col" className="max-sm:hidden">
            {t.index.colRecords}
          </th>
        </tr>
      </thead>
      <tbody>
        {list.map((c) => (
          <tr key={c.id}>
            <th scope="row" className="font-normal">
              <Link href={href(locale, councilPath(c.id))}>{c.short}</Link>
              {/* On a phone the columns don't fit side by side, so they stand under the name. */}
              <span className="block text-meta text-ink-3 sm:hidden">
                {nation ? t.kindOne[c.kind] : `${t.kindOne[c.kind]}, ${c.nation}`}. {t.index.records[held(c.id)]}.
              </span>
              {c.endDate ? <span className="block text-meta text-ink-3">{t.index.ending.replace("{date}", formatDate(locale, c.endDate))}</span> : null}
            </th>
            <td className="text-ink-2 max-sm:hidden">{t.kindOne[c.kind]}</td>
            {!nation ? <td className="text-ink-2 max-sm:hidden">{c.nation}</td> : null}
            <td className="text-right tabular-nums">{formatNumber(locale, c.population)}</td>
            <td className="text-ink-2 max-sm:hidden">{t.index.records[held(c.id)]}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
  return (
    <>
      <div className="space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-small font-semibold">{t.index.nation}</span>
          <Link href={link({ nation: undefined })} className="chip" aria-current={!nation ? "page" : undefined} scroll={false}>
            {t.index.all}
          </Link>
          {NATIONS.map((n) => (
            <Link key={n} href={link({ nation: nationSlug(n), type: undefined })} className="chip" aria-current={nation === n ? "page" : undefined} scroll={false}>
              {n}
            </Link>
          ))}
        </div>
        {kindsHere.length > 1 ? (
          <div className="flex flex-wrap items-center gap-2">
            <span className="mr-1 text-small font-semibold">{t.index.kind}</span>
            <Link href={link({ type: undefined })} className="chip" aria-current={!kind ? "page" : undefined} scroll={false}>
              {t.index.all}
            </Link>
            {kindsHere.map((k) => (
              <Link key={k} href={link({ type: k })} className="chip" aria-current={kind === k ? "page" : undefined} scroll={false}>
                {t.kinds[k]}
              </Link>
            ))}
          </div>
        ) : null}
      </div>
      {explained ? <p className="mt-4 measure-62 text-small text-ink-2">{kindLines(t, explained, nation)}</p> : null}
      <p className="mt-4 measure-62 text-small text-ink-2">
        {rows.length === 1 ? t.index.countOne : t.index.count.replace("{n}", formatNumber(locale, rows.length))}.{" "}
        {heldWords(t.index.held, countHeld(rows.map((c) => held(c.id))), (n) => formatNumber(locale, n))}
      </p>
      <div className="mt-2 overflow-x-auto">{table(first)}</div>
      {first === rows || !without.length ? null : (
        <details className="mt-6 border-t border-rule">
          <summary className="cursor-pointer py-3 font-semibold">{without.length === 1 ? t.index.withoutOne : t.index.without.replace("{n}", formatNumber(locale, without.length))}</summary>
          <div className="overflow-x-auto">{table(without)}</div>
        </details>
      )}
    </>
  );
}
