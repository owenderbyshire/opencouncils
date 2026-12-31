import type { Metadata } from "next";
import Link from "next/link";
import { Fragment } from "react";
import { Figures } from "@/components/figures";
import { FilterForm } from "@/components/filter-form";
import { PageHeader, Section } from "@/components/page-header";
import { FilterGroup, Pagination, queryString } from "@/components/pagination";
import { isSoon, PlannedRow } from "@/components/planned";
import { PAGE_SIZE } from "@/data/db";
import { forwardPlanCoverage, plannedDecisions, type ForwardPlanCoverage, type PlannedDecision } from "@/data/forward-plans";
import { FORWARD_PLAN_PAGES } from "@data/curated/forward-plan-pages";
import { EN_ORIGIN, href, type Locale } from "@/i18n/config";
import { formatDate, formatList, formatNumber } from "@/i18n/format";
import { forwardPlanMessages } from "@/i18n/messages/forward-plans";
import { Rich } from "@/i18n/rich";
import { getLocale } from "@/i18n/server";
import { ynPlace } from "@/i18n/welsh";
import { tidyTitle } from "@/lib/agenda";
import { councilConfig, councilShort, liveCouncil } from "@/lib/councils";
import { partsOnPage } from "@/lib/forward-plan";
import type { Unfiltered } from "@/lib/lists";
import { runByCommittees } from "@/lib/main-committees";
import { pageMetadata } from "@/lib/metadata";
import { oneOf, pageParam, param, type SearchParams } from "@/lib/params";
import { SITE } from "@/lib/site";
import { TOPIC_BY_SLUG } from "@/lib/topics";

/*
 * What is coming to Cabinet: decisions councils have said they plan to take,
 * soonest first, a page at a time. With no choice made it opens with the
 * figures. Council, topic and decision maker each have their own address, and
 * so do the decisions that have since been on an agenda and the councils
 * whose lists are shown.
 */

/** Welsh day names take a small letter inside a sentence: "yw dydd Llun". */
const inSentence = (locale: Locale, s: string) => (locale === "cy" ? s.replace(/^Dydd/, "dydd") : s);
const fill = (s: string, v: Record<string, string | number>) => s.replace(/\{(\w+)\}/g, (_, k) => String(v[k] ?? ""));

const PATH = "/forward-plans";
/** The part of the page that holds the list. */
const LIST = "decisions";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const t = forwardPlanMessages[locale];
  return pageMetadata({ locale, path: "/forward-plans", title: t.title, description: t.description });
}

// With a filter chosen, made when it is asked for (src/lib/lists.ts).
export const instant = false;

export default async function ForwardPlansPage({ searchParams, unfiltered }: PageProps<"/[lang]/forward-plans"> & Unfiltered) {
  const locale = await getLocale();
  const t = forwardPlanMessages[locale];
  return (
    <div className="container-page">
      <PageHeader title={t.title} lede={t.lede} />
      <Body locale={locale} filters={unfiltered ? {} : await searchParams} />
    </div>
  );
}

const name = (locale: Locale, id: string) => {
  const c = councilConfig(id);
  return c ? councilShort(locale, c) : id;
};

async function Body({ locale, filters: sp }: { locale: Locale; filters: SearchParams }) {
  const t = forwardPlanMessages[locale];
  const councilRaw = param(sp, "council");
  const council = councilRaw && liveCouncil(councilRaw) ? councilRaw : undefined;
  const topicRaw = param(sp, "topic");
  const topic = topicRaw && TOPIC_BY_SLUG.has(topicRaw) ? topicRaw : undefined;
  // A council run by committees has no Cabinet decisions to list first: everything it plans is shown, with no choice to make.
  const byCommittees = council !== undefined && runByCommittees(council);
  const chosen = oneOf(sp, "makers", ["all"] as const);
  const makers = byCommittees ? "all" : chosen;
  const filters = { council, topic, makers };
  const show = oneOf(sp, "show", ["taken", "councils"] as const);
  const page = pageParam(sp);
  const [lists, coverage] = await Promise.all([plannedDecisions(), forwardPlanCoverage()]);
  const keep = (d: PlannedDecision) => (!council || d.councilId === council) && (!topic || d.topics.includes(topic)) && (makers === "all" || d.executive);
  const ahead = lists.ahead.filter(keep);
  const planned = [
    { key: "soon" as const, rows: ahead.filter((d) => isSoon(d, lists.today)) },
    { key: "later" as const, rows: ahead.filter((d) => !isSoon(d, lists.today)) },
    { key: "period" as const, rows: lists.period.filter(keep) },
    { key: "undated" as const, rows: lists.undated.filter(keep) },
    { key: "overdue" as const, rows: lists.overdue.filter(keep) },
  ];
  const taken = [{ key: "taken" as const, rows: lists.taken.filter(keep) }];
  const count = (parts: Array<{ rows: unknown[] }>) => parts.reduce((n, p) => n + p.rows.length, 0);
  const chosenParts = show === "taken" ? taken : planned;
  const parts = partsOnPage<(typeof planned | typeof taken)[number]["key"], PlannedDecision>(chosenParts, page, PAGE_SIZE);
  const covered = coverage.filter((c) => c.shown);
  const missing = coverage.filter((c) => !c.shown);
  // A council chosen whose list is not shown: a line that says so takes the place of an empty list.
  const chosenMissing = missing.find((c) => c.councilId === council);
  const opening = !council && !topic && !makers && !show && page === 1;
  const link = (o: Record<string, string | undefined>) => href(locale, PATH) + queryString({ ...filters, ...o });

  // Before any list has been read there is nothing to choose between: say so.
  if (!covered.length)
    return (
      <>
        <p className="measure-62 pb-8 text-read">{t.leadNone}</p>
        <Councils locale={locale} covered={covered} missing={missing} />
      </>
    );
  return (
    <>
      {opening ? <Summary locale={locale} lists={lists} coverage={coverage} /> : null}
      <div className="border-t border-rule pt-6 pb-8">
        {show === "councils" ? null : <FilterForm locale={locale} path={PATH} council={council} topic={topic} hidden={{ makers: chosen }} />}
        {show === "councils" ? null : byCommittees ? (
          <p className="mt-4 measure-62 text-small text-ink-2">{t.noCabinet}</p>
        ) : (
          <nav aria-label={t.makers.label} className="mt-4 flex flex-wrap items-center gap-2">
            <span className="mr-1 text-small text-ink-2">{t.makers.label}</span>
            <Link href={link({ makers: undefined })} className="chip" aria-current={!makers ? "true" : undefined} scroll={false}>
              {t.makers.executive}
            </Link>
            <Link href={link({ makers: "all" })} className="chip" aria-current={makers ? "true" : undefined} scroll={false}>
              {t.makers.all}
            </Link>
          </nav>
        )}
        <div className={show === "councils" ? undefined : "mt-3"}>
          <FilterGroup
            label={t.show.label}
            locale={locale}
            path={PATH}
            param="show"
            current={show}
            params={{ council, topic, makers: chosen }}
            options={[
              { value: undefined, label: fill(t.show.planned, { n: formatNumber(locale, count(planned)) }) },
              ...(show === "taken" || count(taken) ? [{ value: "taken", label: fill(t.show.taken, { n: formatNumber(locale, count(taken)) }) }] : []),
              { value: "councils", label: t.show.councils },
            ]}
          />
        </div>
        {opening || council || show === "councils" ? null : (
          <p className="mt-4 measure-62 text-small text-ink-2">
            <OnlySome locale={locale} coverage={coverage} />
          </p>
        )}
      </div>

      {show === "councils" ? (
        <Councils locale={locale} covered={covered} missing={missing} />
      ) : chosenMissing ? (
        <NotShown locale={locale} c={chosenMissing} />
      ) : (
        <div id={LIST}>
          {show || page > 1 || planned[0].rows.length ? null : (
            <p className="measure-62 border-t border-rule py-8 text-ink-2">{count(planned) ? t.soonNone : t.none}</p>
          )}
          {parts.map((p) => (
            <Section
              key={p.key}
              id={p.key}
              title={
                <span>
                  {t.sections[p.key]} <span className="font-sans text-small font-normal text-ink-2 num">({p.total === 1 ? t.countOne : fill(t.count, { n: formatNumber(locale, p.total) })})</span>
                </span>
              }
              className="border-t border-rule"
            >
              {p.key in NOTES ? <p className="-mt-1 mb-2 measure-62 text-small text-ink-2">{t[NOTES[p.key as keyof typeof NOTES]]}</p> : null}
              <ul className="rows">
                {p.rows.map((d) => (
                  <PlannedRow key={`${d.councilId}-${d.issueId}`} locale={locale} d={d} showCouncil={!council} filters={filters} />
                ))}
              </ul>
            </Section>
          ))}
          <div className="pb-8 empty:hidden">
            <Pagination locale={locale} path={PATH} page={page} total={count(chosenParts)} pageSize={PAGE_SIZE} params={{ council, topic, makers: chosen, show }} anchor={LIST} />
          </div>
        </div>
      )}
      <Foot locale={locale} filters={filters} />
    </>
  );
}

/** The line under a part's heading that says what is in it. */
const NOTES = { period: "periodNote", undated: "undatedNote", overdue: "overdueNote", taken: "takenNote" } as const;

/** How many councils' lists we have, with a link to which ones. */
function OnlySome({ locale, coverage }: { locale: Locale; coverage: ForwardPlanCoverage[] }) {
  return (
    <Rich
      text={forwardPlanMessages[locale].onlySome}
      values={{ k: formatNumber(locale, coverage.filter((c) => c.shown).length), total: formatNumber(locale, coverage.length) }}
      links={{ all: `${href(locale, PATH)}?show=councils` }}
    />
  );
}

/**
 * The page's figures and its lead, all about decisions for a Cabinet, which is what the page lists first. The lead
 * names the soonest day on which a Cabinet is due to decide and how many decisions each council lists for that day,
 * then says how many councils' lists we have.
 */
function Summary({ locale, lists, coverage }: { locale: Locale; lists: Awaited<ReturnType<typeof plannedDecisions>>; coverage: ForwardPlanCoverage[] }) {
  const t = forwardPlanMessages[locale];
  const covered = coverage.filter((c) => c.shown);
  const ahead = lists.ahead.filter((d) => d.executive);
  const listed = [...ahead, ...lists.period.filter((d) => d.executive), ...lists.undated.filter((d) => d.executive), ...lists.overdue.filter((d) => d.executive)];
  const soon = ahead.filter((d) => isSoon(d, lists.today)).length;
  const read = covered.map((c) => c.readOn).filter((d): d is string => Boolean(d)).sort();
  const next = ahead.find((d) => !d.monthOnly && d.when);
  const perCouncil = new Map<string, number>();
  for (const d of ahead) if (next && !d.monthOnly && d.when === next.when) perCouncil.set(d.councilId, (perCouncil.get(d.councilId) ?? 0) + 1);
  const parts = [...perCouncil]
    .map(([id, n]) => ({ n, council: name(locale, id) }))
    .sort((a, b) => a.council.localeCompare(b.council, locale))
    // Welsh joins a number to a place with "yn" and a mutation: "12 yn Abertawe", "3 yng Nghonwy".
    .map((x) => fill(t.leadNextPart, { n: formatNumber(locale, x.n), council: x.council, yn: locale === "cy" ? ynPlace(x.council) : "" }));
  return (
    <div className="pb-8">
      <Figures
        items={[
          { value: formatNumber(locale, soon), label: t.figures.soon },
          { value: formatNumber(locale, listed.length), label: t.figures.all },
          { value: fill(t.figures.councilsValue, { n: formatNumber(locale, covered.length), total: formatNumber(locale, coverage.length) }), label: t.figures.councils },
          { value: formatNumber(locale, listed.filter((d) => d.isKey === true).length), label: t.figures.key },
        ]}
      />
      <p className="mt-6 measure-62 text-read">
        {next ? `${fill(t.leadNext, { date: inSentence(locale, formatDate(locale, next.when, "weekday")), list: formatList(locale, parts) })} ` : ""}
        <OnlySome locale={locale} coverage={coverage} />
      </p>
      {read.length ? (
        <p className="mt-2 text-meta text-ink-2">
          {read[0] === read.at(-1) ? fill(t.readOn, { date: formatDate(locale, read[0]) }) : fill(t.readBetween, { from: formatDate(locale, read[0]), to: formatDate(locale, read.at(-1)) })}
        </p>
      ) : null}
    </div>
  );
}

/** Says that one council's planned decisions aren't here, and where its plan is when we know. */
function NotShown({ locale, c }: { locale: Locale; c: ForwardPlanCoverage }) {
  const t = forwardPlanMessages[locale];
  const own = FORWARD_PLAN_PAGES[c.councilId];
  return (
    <div className="space-y-2 border-t border-rule py-8 measure-62">
      <p>{fill(t.one[lackOf(c)], { name: name(locale, c.councilId) })}</p>
      {c.paper ? (
        <p>
          {fill(t.paper, { date: formatDate(locale, c.paper.date) })} <Paper locale={locale} c={c} />
        </p>
      ) : null}
      {own ? (
        <p>
          <a href={own} rel="noopener">
            {t.ownPage}
          </a>
        </p>
      ) : null}
    </div>
  );
}

/** The council's plan as an item on its Cabinet's agenda. */
const Paper = ({ locale, c }: { locale: Locale; c: ForwardPlanCoverage }) =>
  c.paper ? (
    <Link href={href(locale, `/${c.councilId}/meetings/${c.paper.meetingId}#item-${c.paper.itemId}`)} lang={locale === "cy" ? "en" : undefined}>
      {tidyTitle(c.paper.title)}
    </Link>
  ) : null;

/** Whether we have a council's list, with nothing on it to show, or don't have it. No page says why we don't (Owen, 31 December 2026). */
const lackOf = (c: ForwardPlanCoverage) => (c.gap === "empty" ? ("empty" as const) : ("lacking" as const));

/** Which councils' lists are shown, those with nothing on theirs, and those whose plan is somewhere else we can point to. The ones we don't have are folded away. */
function Councils({ locale, covered, missing }: { locale: Locale; covered: ForwardPlanCoverage[]; missing: ForwardPlanCoverage[] }) {
  const t = forwardPlanMessages[locale];
  const byName = (list: ForwardPlanCoverage[]) => [...list].sort((a, b) => name(locale, a.councilId).localeCompare(name(locale, b.councilId), locale));
  const elsewhere = byName(missing.filter((c) => c.paper || FORWARD_PLAN_PAGES[c.councilId]));
  const groups = [
    { key: "shown", title: t.shown, list: byName(covered), to: (id: string) => `${PATH}?council=${id}` },
    { key: "empty", title: t.groups.empty, list: byName(missing.filter((c) => lackOf(c) === "empty")), to: (id: string) => `/${id}` },
  ].filter((g) => g.list.length);
  const lacking = byName(missing.filter((c) => lackOf(c) === "lacking"));
  const names = (list: ForwardPlanCoverage[], to: (id: string) => string) =>
    list.map((c, i) => (
      <Fragment key={c.councilId}>
        {i ? ", " : ""}
        <Link href={href(locale, to(c.councilId))}>{name(locale, c.councilId)}</Link>
      </Fragment>
    ));
  return (
    <Section id="councils" title={t.sections.councils} className="border-t border-rule">
      <div className="space-y-6">
        {groups.map((g) => (
          <div key={g.key}>
            <h3 className="measure-72 font-sans text-body font-semibold">
              {g.title} <span className="font-normal text-ink-2 num">({formatNumber(locale, g.list.length)})</span>
            </h3>
            <p className="mt-1 measure-72 text-small text-ink-2">{names(g.list, g.to)}</p>
          </div>
        ))}
        {elsewhere.length ? (
          <div>
            <h3 className="font-sans text-body font-semibold">
              {t.withPlan} <span className="font-normal text-ink-2 num">({formatNumber(locale, elsewhere.length)})</span>
            </h3>
            <p className="mt-1 mb-1 measure-62 text-small text-ink-2">{t.withPlanNote}</p>
            <ul className="rows max-w-[52rem] text-small">
              {elsewhere.map((c) => (
                <li key={c.councilId} className="grid gap-x-6 py-2 sm:grid-cols-[11rem_minmax(0,1fr)]">
                  <span>{name(locale, c.councilId)}</span>
                  <span>
                    {c.paper ? (
                      <>
                        <Paper locale={locale} c={c} />, <span className="whitespace-nowrap text-ink-2">{formatDate(locale, c.paper.date)}</span>
                      </>
                    ) : (
                      <a href={FORWARD_PLAN_PAGES[c.councilId]} rel="noopener">
                        {t.withPlanOwn}
                      </a>
                    )}
                  </span>
                </li>
              ))}
            </ul>
          </div>
        ) : null}
        {lacking.length ? (
          <details className="border-t border-rule">
            <summary className="cursor-pointer py-3 font-semibold">
              {t.groups.lacking} <span className="font-normal text-ink-2 num">({formatNumber(locale, lacking.length)})</span>
            </summary>
            <p className="measure-72 text-small text-ink-2">{names(lacking, (id) => `/${id}`)}</p>
          </details>
        ) : null}
      </div>
    </Section>
  );
}

/** The calendar feed, the download and how the list is put together. */
function Foot({ locale, filters }: { locale: Locale; filters: { council?: string; topic?: string; makers?: string } }) {
  const t = forwardPlanMessages[locale];
  const file = filters.council ? `${filters.council}-planned-decisions` : "planned-decisions";
  const feed = `/feeds/${file}.ics${queryString({ topic: filters.topic, makers: filters.makers, lang: locale === "cy" ? "cy" : undefined })}`;
  const csv = `/api/v1/planned-decisions${queryString({ council: filters.council, topic: filters.topic, executive: filters.makers ? undefined : "1", format: "csv" })}`;
  return (
    <section className="mt-2 border-t border-rule py-8">
      <div className="space-y-3 text-small">
        <div>
          <a href={`${EN_ORIGIN.replace(/^https?:/, "webcal:")}${feed}`} className="font-semibold">
            {t.calendar}
          </a>
          <p className="measure-62 text-meta text-ink-2">{t.calendarNote}</p>
        </div>
        <div>
          <a href={csv} className="font-semibold">
            {t.download}
          </a>
          <p className="measure-62 text-meta text-ink-2">
            <Rich text={t.downloadNote} links={{ api: href(locale, "/data") }} />
          </p>
        </div>
      </div>
      <details className="mt-5 measure-68">
        <summary className="cursor-pointer text-small font-semibold">{t.methodTitle}</summary>
        <div className="mt-3 space-y-3 text-small">
          {t.method.map((p, i) => (
            <p key={i}>{p}</p>
          ))}
          <p>
            <Rich text={t.problem} values={{ email: SITE.contactEmail }} links={{ email: `mailto:${SITE.contactEmail}` }} />
          </p>
        </div>
      </details>
    </section>
  );
}
