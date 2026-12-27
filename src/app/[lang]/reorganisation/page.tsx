import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import { NearLink } from "@/components/near-link";
import { PageHeader, Section } from "@/components/page-header";
import { today } from "@/data/today";
import { href, type Locale } from "@/i18n/config";
import { formatDate, formatList, formatNumber } from "@/i18n/format";
import { ukMessages } from "@/i18n/messages/uk";
import { Rich } from "@/i18n/rich";
import { getLocale } from "@/i18n/server";
import { pageMetadata } from "@/lib/metadata";
import { councilPath, registerEntry } from "@/lib/register";
import { areasAt, going, REORG, REORG_AREAS, tally, type Covered, type ReorgArea, type ReorgStage } from "@/lib/reorganisation";
import layout from "@data/curated/england-dots.json";
import { ELECTION_DAY } from "@data/curated/elections";

/*
 * Which English councils are being replaced by single councils, by what and when. The areas are written by hand from the
 * government's own letters (data/curated/reorganisation.json); a daily check opens an issue when it announces more.
 */

const STAGES: ReorgStage[] = ["confirmed", "proposed", "review"];
const DOTS = layout.dots as unknown as Record<string, [number, number]>;
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const t = ukMessages[locale].reorg;
  return pageMetadata({ locale, path: "/reorganisation", title: t.title, description: fill(t.description, { n: REORG_AREAS.length }) });
}

/** How a council's dot is drawn at each stage: solid ink, yellow, or a ring. */
const LOOKS: Record<ReorgStage, { fill: string; stroke: string }> = {
  confirmed: { fill: "var(--ink)", stroke: "var(--ink)" },
  proposed: { fill: "var(--accent)", stroke: "var(--accent-strong)" },
  review: { fill: "var(--bg)", stroke: "var(--ink-3)" },
};

function Key({ stage }: { stage: ReorgStage | null }) {
  return (
    <svg viewBox="0 0 12 12" width="13" height="13" aria-hidden="true" className="shrink-0">
      {stage ? <circle cx="6" cy="6" r="5" strokeWidth="1.5" {...LOOKS[stage]} /> : <circle cx="6" cy="6" r="3" fill="var(--rule-strong)" />}
    </svg>
  );
}

/** England's councils, one dot each (scripts/build-council-dots.mjs), by how far their area has got; small and grey where nothing is planned. */
function ReorgDots({ locale }: { locale: Locale }) {
  const t = ukMessages[locale].reorg;
  const moving = new Set(REORG_AREAS.flatMap(going));
  const [london, below] = layout.gap;
  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${layout.width} ${layout.height}`} role="img" aria-label={t.mapLabel} className="block h-auto w-full max-w-[30rem]">
        {/* The rest are one line of points, to keep the page light. */}
        <path
          d={Object.entries(DOTS).filter(([id]) => !moving.has(id)).map(([, [x, y]]) => `M${x} ${y}h0`).join("")}
          stroke="var(--rule-strong)"
          strokeWidth={layout.radius}
          strokeLinecap="round"
        />
        {STAGES.map((s) => (
          <g key={s} strokeWidth="1.5" {...LOOKS[s]}>
            {areasAt(s)
              .flatMap(going)
              .map((id) => (
                <circle key={id} cx={DOTS[id][0]} cy={DOTS[id][1]} r={layout.radius - 0.75}>
                  <title>{`${registerEntry(id)?.short}: ${t.key[s].toLowerCase()}`}</title>
                </circle>
              ))}
          </g>
        ))}
        <text x={london} y={below + 3.5} textAnchor="middle" fontSize="11" fill="var(--ink-3)">
          {t.london}
        </text>
      </svg>
      <figcaption className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-meta text-ink-2">
        {[...STAGES, null].map((s) => (
          <span key={s} className="inline-flex items-center gap-1.5">
            <Key stage={s} />
            {t.key[s ?? "none"]}
          </span>
        ))}
      </figcaption>
    </figure>
  );
}

/** Things in a sentence: "Eastbourne, Hastings and most of Lewes". */
function Listed({ items }: { items: Array<{ key: string; node: React.ReactNode }> }) {
  return items.map((x, i) => (
    <Fragment key={x.key}>
      {i === 0 ? "" : i === items.length - 1 ? " and " : ", "}
      {x.node}
    </Fragment>
  ));
}

/** The page has some 200 of these, so each council's page is fetched only once a reader is on its link. */
function CouncilLink({ locale, id, full }: { locale: Locale; id: string; full?: boolean }) {
  const c = registerEntry(id);
  return (
    <NearLink href={href(locale, councilPath(id))}>{(full ? c?.name : c?.short) ?? id}</NearLink>
  );
}

function Councils({ locale, covers }: { locale: Locale; covers: Covered[] }) {
  return (
    <Listed
      items={covers.map((c) => ({
        key: c.id,
        node: (
          <>
            {c.part ? `${c.part} ` : ""}
            <CouncilLink locale={locale} id={c.id} />
            {c.places ? ` (${c.places})` : ""}
          </>
        ),
      }))}
    />
  );
}

/** An area with new councils to show: what it would become, which councils each would take in, and where that comes from. */
function Area({ locale, area: a, now }: { locale: Locale; area: ReorgArea; now: string }) {
  const t = ukMessages[locale].reorg;
  const n = tally([a]);
  const open = a.views && a.views.by >= now;
  const sources = [...a.sources, ...(a.views && !open ? [{ title: fill(t.viewsClosed, { date: formatDate(locale, a.views.by) }), url: a.views.url }] : [])];
  const row = "grid gap-x-8 border-t border-rule py-2 leading-[1.7] sm:grid-cols-[17rem_1fr]";
  return (
    <section id={a.id} aria-labelledby={`${a.id}-name`} className="scroll-mt-4 pt-7">
      <h3 id={`${a.id}-name`} className="text-h4">
        {a.area}
      </h3>
      <p className="mt-1 mb-3 measure-80 text-small text-pretty text-ink-2">
        {a.stage === "confirmed"
          ? fill(t.become, { now: n.now, then: n.then, date: formatDate(locale, a.start), elected: a.shadowElection ? formatDate(locale, a.shadowElection) : "" })
          : fill(t.wouldBecome, { now: n.now, then: n.then })}
        {a.unchanged.map((id) => ` ${fill(t.unchanged, { council: registerEntry(id)?.name ?? id })}`)}
        {a.workingNames ? ` ${t.workingNames}` : ""}
        {a.views && open ? (
          <>
            {" "}
            <Rich text={t.viewsOpen} values={{ date: formatDate(locale, a.views.by) }} links={{ views: a.views.url }} />
          </>
        ) : null}
      </p>
      <dl className="text-small">
        {a.new.map((c) => (
          <div key={c.name} className={row}>
            <dt className="font-semibold">{c.id ? <Link href={href(locale, councilPath(c.id))}>{c.name}</Link> : c.name}</dt>
            <dd>
              <Councils locale={locale} covers={c.covers} />
            </dd>
          </div>
        ))}
        <div className={row}>
          <dt className="text-ink-2">{t.alsoGoing}</dt>
          <dd>
            <CouncilLink locale={locale} id={a.county} full />
          </dd>
        </div>
      </dl>
      <p className="border-t border-rule pt-2 text-meta text-ink-3">
        {t.sources}:{" "}
        {sources.map((s, i) => (
          <Fragment key={s.url}>
            {i ? "; " : ""}
            <a href={s.url} rel="noopener">
              {s.title}
            </a>
          </Fragment>
        ))}
      </p>
    </section>
  );
}

/** The areas under review, together where the same thing happened to them, each with its councils behind a tap. */
function Reviewed({ locale }: { locale: Locale }) {
  const t = ukMessages[locale].reorg;
  const groups = new Map<string, ReorgArea[]>();
  for (const a of areasAt("review")) {
    const key = a.earlier ? `${a.earlier.decided} ${a.earlier.withdrawn}` : "";
    groups.set(key, [...(groups.get(key) ?? []), a]);
  }
  return [...groups]
    .sort(([a, x], [b, y]) => Number(!a) - Number(!b) || y.length - x.length)
    .map(([key, areas]) => {
      const [{ earlier, sources }] = areas;
      const n = formatNumber(locale, areas.length);
      return (
        <Fragment key={key}>
          <h3 className="mt-6 mb-2 font-sans text-small font-normal text-pretty text-ink-2">
            {earlier ? fill(t.earlier, { n, decided: formatDate(locale, earlier.decided, "month"), withdrawn: formatDate(locale, earlier.withdrawn, "monthName") }) : fill(t.undecided, { n })}{" "}
            <a href={sources[0].url} rel="noopener">
              {t.letter}
            </a>
          </h3>
          <ul className="grid items-start gap-x-14 text-small md:grid-cols-2">
            {areas.map((a) => (
              <li key={a.id} className="border-t border-rule">
                <details id={a.id} className="scroll-mt-4">
                  <summary className="cursor-pointer py-2.5">
                    <span className="font-semibold">{a.area}</span>, {fill(t.councils, { n: formatNumber(locale, a.councils.length) })}
                  </summary>
                  <p className="pb-3 leading-[1.9]">
                    <Listed items={a.councils.map((id) => ({ key: id, node: <CouncilLink locale={locale} id={id} /> }))} />
                  </p>
                </details>
              </li>
            ))}
          </ul>
        </Fragment>
      );
    });
}

/** What is still to come, in order; a date that has passed drops off. */
function upcoming(locale: Locale, now: string): Array<{ on: string; when: string; what: string }> {
  const t = ukMessages[locale].reorg.next;
  const list = (xs: string[]) => formatList(locale, xs);
  const open = areasAt("proposed").filter((a) => a.views && a.views.by >= now);
  return [
    ...[...new Set(open.map((a) => a.views!.by))].map((on) => ({
      on,
      when: formatDate(locale, on),
      what: fill(t.views, { areas: list(open.filter((a) => a.views!.by === on).map((a) => a.short)) }),
    })),
    // The government gives no day for this one, so it stays until the last of these areas has its outcome.
    ...(areasAt("review").length ? [{ on: "early", when: t.outcomeWhen, what: t.outcome }] : []),
    ...areasAt("confirmed").map((a) => ({ on: a.start, when: formatDate(locale, a.start), what: fill(t.start, { councils: list(a.new.map((c) => c.name)), area: a.area }) })),
    { on: ELECTION_DAY, when: formatDate(locale, ELECTION_DAY), what: t.existing },
    { on: REORG.electionsMonth, when: formatDate(locale, REORG.electionsMonth, "month"), what: t.elections },
    { on: REORG.start, when: formatDate(locale, REORG.start), what: t.vesting },
  ].filter((x) => x.on >= now);
}

export default async function ReorganisationPage() {
  const locale = await getLocale();
  const t = ukMessages[locale].reorg;
  const now = await today();
  return (
    <div className="container-page">
      <PageHeader title={t.title} lede={fill(t.lede, { n: REORG_AREAS.length })}>
        <p className="text-small text-ink-2">
          {fill(t.upTo, { date: formatDate(locale, REORG.lastAnnouncement) })}{" "}
          <a href={REORG.announcements} rel="noopener">
            {t.announcements}
          </a>
        </p>
      </PageHeader>

      <div className="grid gap-x-14 border-t border-rule lg:grid-cols-[minmax(0,1.2fr)_minmax(0,1fr)] lg:grid-rows-[auto_1fr]">
        <Section id="stages" title={t.stages}>
          <ul className="space-y-5">
            {STAGES.map((s) => {
              const areas = areasAt(s);
              const { now: before, then } = tally(areas);
              return (
                <li key={s} className="grid grid-cols-[3.25rem_1fr] items-start gap-x-3">
                  <span className="text-right font-serif text-[2.5rem] font-semibold leading-none">{formatNumber(locale, areas.length)}</span>
                  <div className="pt-1.5">
                    <p className="flex items-center gap-2 font-semibold">
                      <Key stage={s} />
                      <a href={`#${s}`}>{areas.length === 1 ? t.stage[s].one : t.stage[s].other}</a>
                    </p>
                    <p className="mt-1.5 leading-[1.7] text-small">
                      <Listed items={areas.map((a) => ({ key: a.id, node: <a href={`#${a.id}`}>{a.short}</a> }))} />
                    </p>
                    <p className="mt-1 text-small text-ink-2">
                      {fill(t.stageText[s], { now: formatNumber(locale, before), then: formatNumber(locale, then), date: areas[0] ? formatDate(locale, areas[0].start) : "" })}
                    </p>
                  </div>
                </li>
              );
            })}
          </ul>
        </Section>
        <Section id="map" title={t.mapTitle} className="lg:row-span-2">
          <ReorgDots locale={locale} />
        </Section>
        <Section id="next" title={t.nextTitle}>
          <dl className="text-small">
            {upcoming(locale, now).map((x) => (
              <div key={x.when} className="grid gap-x-6 border-t border-rule py-2.5 sm:grid-cols-[8.5rem_1fr]">
                <dt className="font-semibold">{x.when}</dt>
                <dd>{x.what}</dd>
              </div>
            ))}
          </dl>
        </Section>
      </div>

      <Section id="confirmed" title={t.confirmedTitle} className="scroll-mt-4 border-t border-rule">
        <div className="-mt-3">
          {areasAt("confirmed").map((a) => (
            <Area key={a.id} locale={locale} area={a} now={now} />
          ))}
        </div>
      </Section>
      <Section id="proposed" title={t.proposedTitle} className="scroll-mt-4 border-t border-rule">
        <p className="measure-70 text-ink-2">{t.proposedNote}</p>
        {areasAt("proposed").map((a) => (
          <Area key={a.id} locale={locale} area={a} now={now} />
        ))}
      </Section>
      <Section id="review" title={t.reviewTitle} className="scroll-mt-4 border-t border-rule">
        <p className="measure-70 text-ink-2">{t.reviewNote}</p>
        <Reviewed locale={locale} />
      </Section>
    </div>
  );
}
