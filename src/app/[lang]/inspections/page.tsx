import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, Section } from "@/components/page-header";
import { regulatorsOverview, type Rating, type RegulatorsOverview } from "@/data/regulators";
import { href, type Locale } from "@/i18n/config";
import { formatDate, formatNumber } from "@/i18n/format";
import { regulatorsMessages } from "@/i18n/messages/regulators";
import { getLocale } from "@/i18n/server";
import { pageMetadata } from "@/lib/metadata";
import { councilPath, CURRENT_COUNCILS, registerEntry } from "@/lib/register";
import layout from "@data/curated/council-dots.json";

/*
 * What the Government and the care regulator have published about English
 * councils, all on one page: where ministers have stepped in, are inspecting
 * or have issued a notice, and the Care Quality Commission's ratings
 * (pipeline/jobs/regulators.ts). Their words and their pages; no judgement of
 * our own, and councils within a group are in alphabetical order.
 */

const DOTS = layout.dots as unknown as Record<string, [number, number]>;
const RATINGS: Rating[] = ["outstanding", "good", "requires improvement", "inadequate"];
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));
const short = (id: string) => registerEntry(id)?.short ?? id;
const byName = <T extends { id: string }>(xs: T[]) => [...xs].sort((a, b) => short(a.id).localeCompare(short(b.id)));

const count = (by: Record<Rating, string[]>) => RATINGS.reduce((n, r) => n + by[r].length, 0);

function lede(locale: Locale, o: RegulatorsOverview): string {
  const t = regulatorsMessages[locale].page;
  const gov = fill(t.lede, {
    interventions: o.interventions.filter((i) => i.kind === "intervention").length,
    inspections: o.interventions.filter((i) => i.kind === "inspection").length,
    notices: o.notices.length,
  });
  const care = count(o.cqc) ? ` ${fill(t.ledeCare, { rated: formatNumber(locale, count(o.cqc)) })}` : "";
  const children = count(o.ofsted) ? ` ${fill(t.ledeChildren, { children: formatNumber(locale, count(o.ofsted)) })}` : "";
  return `${gov}${care}${children}`;
}

/** How many councils hold each of a regulator's four ratings, as bars, with the councils behind a tap in alphabetical order. */
function RatingBars({ locale, by, words }: { locale: Locale; by: Record<Rating, string[]>; words: Record<string, string> }) {
  const p = regulatorsMessages[locale].page;
  const most = Math.max(1, ...RATINGS.map((r) => by[r].length));
  return (
    <ul className="mt-5 max-w-[52rem] space-y-4">
      {RATINGS.map((r) => {
        const ids = [...by[r]].sort((a, b) => short(a).localeCompare(short(b)));
        return (
          <li key={r}>
            <div className="flex items-baseline justify-between gap-4">
              <span className="font-serif text-[1.25rem]">{words[r]}</span>
              <span className="text-small tabular-nums">{fill(p.councils, { n: formatNumber(locale, ids.length) })}</span>
            </div>
            <div className="mt-1 h-3 rounded-sm bg-surface" aria-hidden="true">
              <div className="h-3 rounded-sm bg-accent" style={{ width: `${(ids.length / most) * 100}%` }} />
            </div>
            {ids.length ? (
              <details className="mt-1 text-small">
                <summary className="cursor-pointer text-ink-2">{fill(p.showCouncils, { n: formatNumber(locale, ids.length) })}</summary>
                <p className="mt-2 leading-relaxed">
                  {ids.map((id, i) => (
                    <span key={id}>
                      {i ? ", " : ""}
                      <Link href={href(locale, councilPath(id))}>{short(id)}</Link>
                    </span>
                  ))}
                </p>
              </details>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const t = regulatorsMessages[locale].page;
  const o = await regulatorsOverview();
  return pageMetadata({ locale, path: "/inspections", title: t.title, description: o ? lede(locale, o) : t.title });
}

export default async function InspectionsPage() {
  const locale = await getLocale();
  return (
    <div className="container-page">
      <Body locale={locale} />
    </div>
  );
}

/** Every council as a dot, with the councils the Government has acted on marked. The names are in the lists beside it. */
function ActedDots({ label, acted, noticed }: { label: string; acted: Set<string>; noticed: Set<string> }) {
  const r = layout.radius;
  return (
    <svg viewBox={`0 0 ${layout.width} ${layout.height}`} role="img" aria-label={label} className="control-dots block h-auto w-full max-w-[22rem]">
      {CURRENT_COUNCILS.map((c) => {
        const at = DOTS[c.id];
        if (!at) return null;
        if (acted.has(c.id)) return <circle key={c.id} cx={at[0]} cy={at[1]} r={r + 1} fill="var(--accent-strong)" />;
        if (noticed.has(c.id)) return <circle key={c.id} cx={at[0]} cy={at[1]} r={r} fill="var(--bg)" stroke="var(--accent-strong)" strokeWidth={2.5} />;
        return <circle key={c.id} cx={at[0]} cy={at[1]} r={r - 2.6} fill="var(--rule-strong)" opacity={0.7} />;
      })}
    </svg>
  );
}

/** A council's name, which opens its page. The Government's lists have combined authorities too: they have no page among the councils, so the whole name stands alone. */
function Name({ locale, id }: { locale: Locale; id: string }) {
  const c = registerEntry(id);
  if (c?.kind === "combined") return <span className="font-semibold">{c.name}</span>;
  return (
    <Link href={href(locale, councilPath(id))} className="font-semibold">
      {short(id)}
    </Link>
  );
}

function CouncilRows({ locale, rows }: { locale: Locale; rows: { id: string; url: string; updated: string }[] }) {
  const t = regulatorsMessages[locale].page;
  return (
    <ul className="mt-2">
      {byName(rows).map((x) => (
        <li key={x.id} className="flex flex-wrap items-baseline justify-between gap-x-4 border-t border-rule py-2 first:border-t-0">
          <Name locale={locale} id={x.id} />
          <span className="text-small text-ink-2">
            <a href={x.url} rel="noopener">
              {t.govPage}
            </a>
            , {fill(t.changed, { date: formatDate(locale, x.updated) })}
          </span>
        </li>
      ))}
    </ul>
  );
}

async function Body({ locale }: { locale: Locale }) {
  const t = regulatorsMessages[locale];
  const p = t.page;
  const o = await regulatorsOverview();
  if (!o) return <PageHeader title={p.title} lede={p.notYet} />;
  const stepped = o.interventions.filter((i) => i.kind === "intervention");
  const inspecting = o.interventions.filter((i) => i.kind === "inspection");
  const rated = count(o.cqc);
  // Councils with social care duties: every English council that is neither a district nor a combined authority.
  const duties = CURRENT_COUNCILS.filter((c) => c.nation === "England" && c.kind !== "district" && c.kind !== "combined").length;
  const key = (kind: "acted" | "noticed" | "rest") => (
    <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
      {kind === "acted" ? <circle cx="6" cy="6" r="5.5" fill="var(--accent-strong)" /> : kind === "noticed" ? <circle cx="6" cy="6" r="4.5" fill="none" stroke="var(--accent-strong)" strokeWidth="2" /> : <circle cx="6" cy="6" r="3" fill="var(--rule-strong)" />}
    </svg>
  );
  return (
    <>
      <PageHeader title={p.title} lede={lede(locale, o)} />
      <div className="grid gap-x-12 gap-y-2 lg:grid-cols-[22rem_1fr]">
        <Section id="map" title={p.mapTitle}>
          <figure className="m-0">
            <ActedDots label={p.mapLabel} acted={new Set(o.interventions.map((i) => i.id))} noticed={new Set(o.notices.map((n) => n.id))} />
            <figcaption className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-meta text-ink-2">
              <span className="inline-flex items-center gap-1.5">
                {key("acted")}
                {p.keyIntervention}
              </span>
              <span className="inline-flex items-center gap-1.5">
                {key("noticed")}
                {p.keyNotice}
              </span>
              <span className="inline-flex items-center gap-1.5">
                {key("rest")}
                {p.keyRest}
              </span>
            </figcaption>
          </figure>
        </Section>
        <div>
          {stepped.length ? (
            <Section id="stepped-in" title={`${p.interventionsTitle} (${stepped.length})`}>
              <p className="measure-62 text-small text-ink-2">{p.interventionsHelp}</p>
              <CouncilRows locale={locale} rows={stepped} />
            </Section>
          ) : null}
          {inspecting.length ? (
            <Section id="inspecting" title={`${p.inspectionsTitle} (${inspecting.length})`}>
              <p className="measure-62 text-small text-ink-2">{p.inspectionsHelp}</p>
              <CouncilRows locale={locale} rows={inspecting} />
            </Section>
          ) : null}
          {o.notices.length ? (
            <Section id="notices" title={`${p.noticesTitle} (${o.notices.length})`}>
              <p className="measure-62 text-small text-ink-2">{p.noticesHelp}</p>
              <CouncilRows locale={locale} rows={o.notices} />
            </Section>
          ) : null}
        </div>
      </div>
      {rated ? (
        <Section id="care" title={p.cqcTitle} className="border-t border-rule">
          <p className="measure-62 text-body text-ink-2">{fill(p.cqcLede, { rated: formatNumber(locale, rated), total: formatNumber(locale, duties) })}</p>
          <RatingBars locale={locale} by={o.cqc} words={t.ratings} />
        </Section>
      ) : null}
      {count(o.ofsted) ? (
        <Section id="children" title={p.ofstedTitle} className="border-t border-rule">
          <p className="measure-62 text-body text-ink-2">{fill(p.ofstedLede, { date: o.ofstedAsAt ? formatDate(locale, o.ofstedAsAt) : "" })}</p>
          <RatingBars locale={locale} by={o.ofsted} words={t.ofstedRatings} />
        </Section>
      ) : null}
      {o.readAt ? <p className="mt-8 measure-70 text-small text-ink-2">{fill(p.scope, { date: formatDate(locale, o.readAt.slice(0, 10)) })}</p> : null}
    </>
  );
}
