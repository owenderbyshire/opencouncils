import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, Section } from "@/components/page-header";
import { ApplicationItem, Stages } from "@/components/planning";
import { BlockSkeleton } from "@/components/skeleton";
import { applicationsNear, authorityStats, NEAR_DISTANCES, NEAR_PERIODS, NEAR_SHOW, NEAR_TYPES } from "@/data/planning";
import { lookupPostcode, normalisePostcode } from "@/data/postcode";
import { COVERED_REGISTERS, coveredRegister } from "@data/curated/planning-coverage";
import { href, type Locale } from "@/i18n/config";
import { formatDate, formatNumber } from "@/i18n/format";
import { common } from "@/i18n/messages/common";
import { planningMessages } from "@/i18n/messages/planning";
import { getLocale } from "@/i18n/server";
import { pageMetadata } from "@/lib/metadata";
import { oneOf, param, type SearchParams } from "@/lib/params";
import { authorityInfo } from "@/lib/planning-coverage";

/*
 * Planning applications from the councils whose registers OpenCouncils reads (data/curated/planning-coverage.ts):
 * near a postcode, and what each council has received. The Welsh site's map, tables and plans stay unrouted here.
 */

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const t = planningMessages[locale];
  return pageMetadata({ locale, path: "/planning", title: t.title, description: t.lede });
}

export default async function PlanningPage({ searchParams }: PageProps<"/[lang]/planning">) {
  const locale = await getLocale();
  const t = planningMessages[locale];
  return (
    <div className="container-page">
      <PageHeader title={t.title} lede={t.lede}>
        <p className="mt-3 max-w-[62ch] text-small text-ink-2">{t.coverage.replace("{n}", formatNumber(locale, COVERED_REGISTERS.length))}</p>
      </PageHeader>
      <Section id="near" title={t.nearTitle} className="border-t border-rule">
        <Suspense fallback={<BlockSkeleton lines={4} label={common[locale].words.loading} />}>
          <Near locale={locale} searchParams={searchParams as Promise<SearchParams>} />
        </Suspense>
      </Section>
      <Suspense fallback={<BlockSkeleton lines={8} label={common[locale].words.loading} />}>
        <Covered locale={locale} />
      </Suspense>
      <Section id="how" title={t.howTitle} className="border-t border-rule">
        <Stages locale={locale} nation="england" />
        <p className="mt-4 max-w-[62ch] text-small text-ink-2">{t.whatCountsEngland}</p>
      </Section>
    </div>
  );
}

async function Near({ locale, searchParams }: { locale: Locale; searchParams: Promise<SearchParams> }) {
  const t = planningMessages[locale];
  const sp = await searchParams;
  const raw = param(sp, "postcode") ?? "";
  const kmRaw = Number(param(sp, "km"));
  const km = (NEAR_DISTANCES as readonly number[]).includes(kmRaw) ? (kmRaw as (typeof NEAR_DISTANCES)[number]) : 1;
  const show = oneOf(sp, "show", NEAR_SHOW) ?? "all";
  const monthsRaw = Number(param(sp, "months"));
  const months = (NEAR_PERIODS as readonly number[]).includes(monthsRaw) ? (monthsRaw as (typeof NEAR_PERIODS)[number]) : 6;
  const type = oneOf(sp, "type", NEAR_TYPES) ?? "all";
  const sort = oneOf(sp, "sort", ["nearest"] as const) ?? "newest";
  const select = (id: string, name: string, label: string, value: string, options: Array<[string, string]>) => (
    <div>
      <label htmlFor={id} className="block text-small font-semibold">
        {label}
      </label>
      <select id={id} name={name} defaultValue={value} className="mt-1 rounded border border-rule-strong bg-bg px-2 py-2">
        {options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </div>
  );
  const form = (
    <form method="get" action={href(locale, "/planning")} className="flex flex-wrap items-end gap-3">
      <div>
        <label htmlFor="pc" className="block text-small font-semibold">
          {t.postcode}
        </label>
        <input
          id="pc"
          name="postcode"
          defaultValue={raw}
          autoComplete="postal-code"
          className="mt-1 w-44 rounded border border-rule-strong bg-bg px-3 py-2 uppercase"
        />
      </div>
      {select("near-km", "km", t.near.distance, String(km), NEAR_DISTANCES.map((d) => [String(d), t.near.km.replace("{n}", formatNumber(locale, d))]))}
      {select("near-show", "show", t.near.show, show, NEAR_SHOW.map((v) => [v, t.near.shows[v]]))}
      {select("near-months", "months", t.near.period, String(months), NEAR_PERIODS.map((m) => [String(m), t.near.months.replace("{n}", String(m))]))}
      {select("near-type", "type", t.near.type, type, NEAR_TYPES.map((v) => [v, t.near.types[v]]))}
      {select("near-sort", "sort", t.near.sort, sort, [["newest", t.near.sorts.newest], ["nearest", t.near.sorts.nearest]])}
      <button type="submit" className="button">
        {t.find}
      </button>
    </form>
  );
  if (!raw) return form;
  const postcode = normalisePostcode(raw);
  const r = postcode ? await lookupPostcode(postcode) : null;
  if (!postcode || !r || !r.ok || r.lat === null || r.lng === null)
    return (
      <>
        {form}
        <p role="status" className="mt-4 text-ink-2">
          {t.nearBad}
        </p>
      </>
    );
  const [list, stats] = await Promise.all([
    applicationsNear(r.lat, r.lng, { km, show, months, type, sort: sort === "nearest" ? "nearest" : "newest" }),
    authorityStats(),
  ]);
  const open = list.filter((a) => a.status === "waiting").length;
  // The council's register may be missing or out of date: say so, so "none near you" isn't misread.
  const ownStats = stats.find((x) => x.authority === r.councilId);
  const gap = !coveredRegister(r.councilId) ? t.notCovered : !ownStats ? t.noDataAuthority : ownStats.stale && ownStats.latest ? t.staleAuthority.replace("{date}", formatDate(locale, ownStats.latest)) : null;
  const within = t.near.km.replace("{n}", formatNumber(locale, km));
  const when = show === "waiting" ? t.near.anyTime : t.near.inLast.replace("{n}", String(months));
  return (
    <>
      {form}
      <p role="status" className="mt-6 max-w-[62ch] text-read">
        {list.length
          ? (show === "all" ? t.near.resultAll : t.near.result)
              .replace("{n}", formatNumber(locale, list.length))
              .replace("{what}", t.near.whats[show])
              .replace("{within}", within)
              .replace("{postcode}", postcode)
              .replace("{when}", when)
              .replace("{open}", formatNumber(locale, open))
          : t.near.none.replace("{what}", t.near.whats[show]).replace("{within}", within).replace("{postcode}", postcode).replace("{when}", when)}
      </p>
      {list.length >= 500 ? <p className="mt-2 max-w-[62ch] text-small text-ink-2">{t.near.capped}</p> : null}
      {show === "waiting" ? <p className="mt-2 max-w-[62ch] text-small text-ink-2">{t.near.waitingNote}</p> : null}
      {gap ? <p className="mt-2 max-w-[62ch] text-small text-ink-2">{gap}</p> : null}
      {list.length ? (
        <ul className="rows mt-4">
          {list.map((a) => (
            <ApplicationItem
              key={a.id}
              locale={locale}
              a={a}
              extra={<span className="text-small text-ink-2 num">{formatNumber(locale, a.metres)} m</span>}
            />
          ))}
        </ul>
      ) : null}
    </>
  );
}

/** One bar for each council covered: what it received in six months, with the part still waiting marked. */
async function Covered({ locale }: { locale: Locale }) {
  const t = planningMessages[locale];
  const stats = new Map((await authorityStats()).map((s) => [s.authority, s]));
  const list = COVERED_REGISTERS.flatMap((r) => {
    const a = authorityInfo(locale, r.id);
    return a ? [{ a, s: stats.get(r.id) }] : [];
  }).sort((x, y) => x.a.name.localeCompare(y.a.name, locale));
  const max = Math.max(1, ...list.map((x) => x.s?.recent ?? 0));
  const pct = (n: number) => `${Math.min(100, (n / max) * 100)}%`;
  return (
    <Section id="covered" title={t.covered.title} className="border-t border-rule">
      <p className="-mt-1 mb-4 max-w-[62ch] text-small text-ink-2">{t.covered.lede}</p>
      <ul className="rows">
        {list.map(({ a, s }) => (
          <li key={a.id} className="grid gap-x-6 gap-y-1 py-3 sm:grid-cols-[16rem_minmax(0,1fr)]">
            <p className="font-semibold">
              <Link href={href(locale, a.path)}>{a.name}</Link>
            </p>
            <div className="self-center">
              {s ? (
                <div className="relative h-5 rounded-sm bg-surface" aria-hidden="true">
                  <div className="absolute inset-y-0 left-0 rounded-sm bg-accent" style={{ width: pct(s.recent) }} />
                  {!s.stale ? <div className="absolute inset-y-0 left-0 rounded-sm bg-[var(--accent-strong)]" style={{ width: pct(Math.min(s.waiting, s.recent)) }} /> : null}
                </div>
              ) : null}
              <p className={`mt-1 text-small ${s && !s.stale ? "" : "text-ink-2"}`}>
                {!s
                  ? t.covered.none
                  : s.stale && s.latest
                    ? t.covered.figuresStale.replace("{recent}", formatNumber(locale, s.recent)).replace("{date}", formatDate(locale, s.latest))
                    : t.covered.figures.replace("{recent}", formatNumber(locale, s.recent)).replace("{waiting}", formatNumber(locale, s.waiting))}
              </p>
            </div>
          </li>
        ))}
      </ul>
    </Section>
  );
}
