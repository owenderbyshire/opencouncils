"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { NearLink } from "@/components/near-link";
import { BlockSkeleton } from "@/components/skeleton";
import { formatDate } from "@/i18n/format";
import { planningFiguresMessages } from "@/i18n/messages/planning-figures";
import { Rich } from "@/i18n/rich";
import { fill } from "@/lib/fill";
import type { CouncilGuide } from "@/lib/planning-guide";
import type { PlaceGroup } from "@/lib/planning-pages";
import type { PlaceWords } from "@/lib/planning-places";
import { type askedFor, type Audience, guidePath, partOf, type ProjectId, projectsFor } from "@/lib/planning-projects";
import { spanOf, type FiguresNation } from "@/lib/planning-sums";
import { Approval, Time } from "./chances";
import { PermissionCheck } from "./check";
import { Field, FIELD } from "./field";
import { Elsewhere, Fee, PlanAndAppeal, Steps } from "./next-steps";
import { PartLink } from "./part-link";
import { HomeWhy, RecentDecisions, SchemesWhy, Search, Themes } from "./refusals";
import { counted, KIND, wordsFor, type FiguresProps, type Shown } from "./shown";
import { PlaceOptions } from "./start";
import { Unknowns } from "./unknowns";

const t = planningFiguresMessages.en;

const get = async <T,>(url: string): Promise<T | null> => fetch(url).then((r) => (r.ok ? (r.json() as Promise<T>) : null), () => null);

/** One council's decisions, asked for once and kept while its figures are open. */
function useDecisions(id: string, held: boolean) {
  const [decisions, setDecisions] = useState<CouncilGuide | null>(null);
  const [loading, setLoading] = useState(held);
  const [tries, setTries] = useState(1);
  useEffect(() => {
    if (!held || decisions) return;
    let gone = false;
    void get<CouncilGuide>(`/api/planning/${id}`).then((read) => {
      if (gone) return;
      setDecisions(read);
      setLoading(false);
    });
    return () => {
      gone = true;
    };
  }, [id, held, decisions, tries]);
  const again = () => {
    setLoading(true);
    setTries(tries + 1);
  };
  return { decisions, loading, again };
}

/** The council the figures are for, and a way to another's. The list is fetched here: on every page it would be most of its weight. */
function PlaceSelect({ id, name, part }: { id: string; name: string; part: string }) {
  const router = useRouter();
  const [groups, setGroups] = useState<PlaceGroup[] | null>(null);
  useEffect(() => {
    let gone = false;
    void get<PlaceGroup[]>("/api/planning/places").then((all) => {
      if (!gone && all) setGroups(all);
    });
    return () => {
      gone = true;
    };
  }, []);
  return (
    <Field label={t.place} className="max-w-[26rem]">
      <select className={FIELD} value={id} onChange={(e) => router.push(`${guidePath(e.target.value)}${part}`)}>
        {groups ? <PlaceOptions groups={groups} /> : <option value={id}>{name}</option>}
      </select>
    </Field>
  );
}

const AUDIENCES: { to: Audience; name: string; says: string }[] = [
  { to: "home", name: t.home, says: t.homeSays },
  { to: "devel", name: t.devel, says: t.develSays },
];

/** Who is asking, which council and what kind of project. `last` is what was chosen for each last time. */
function Choices({ id, name, nation, words, audience, project, last }: Pick<Shown, "id" | "name" | "nation" | "words" | "project"> & { audience: Audience; last: Record<Audience, ProjectId> }) {
  return (
    <>
      <nav aria-label={t.audience} className="mb-8 grid max-w-[40rem] grid-cols-2 gap-x-6">
        {AUDIENCES.map((a) => (
          <PartLink
            key={a.to}
            href={partOf(a.to === audience ? project : last[a.to])}
            replace
            aria-current={a.to === audience}
            className="group border-t-2 border-rule-strong pt-2 no-underline hover:border-ink-3 aria-[current=true]:border-accent"
          >
            <span className="block font-semibold text-ink-2 group-hover:text-ink group-aria-[current=true]:text-ink">{a.name}</span>
            <span className="block text-small text-ink-2">{a.says}</span>
          </PartLink>
        ))}
      </nav>
      <h1 className="max-w-[13.64em] text-h1 sm:text-display">{audience === "home" ? fill(t.homeTitle, words) : t.develTitle}</h1>
      <p className="mt-4 measure-62 text-body text-ink-2 sm:text-read">{audience === "home" ? t.homeLede : t.develLede}</p>
      <div className="mt-6 grid gap-x-14 gap-y-5 lg:grid-cols-2">
        <PlaceSelect id={id} name={name} part={partOf(project)} />
        <nav aria-label={t.project}>
          <p aria-hidden="true" className="mb-1.5 text-small font-semibold">
            {t.project}
          </p>
          <ul className="flex flex-wrap gap-2">
            {projectsFor(audience).map((p) => (
              <li key={p}>
                <PartLink href={partOf(p)} replace aria-current={p === project} className="chip min-h-[2.5rem]">
                  {wordsFor(nation, p).name}
                </PartLink>
              </li>
            ))}
          </ul>
        </nav>
      </div>
    </>
  );
}

/** What we hold of the council where that isn't everything. */
function Coverage({ words, held, decisions, official, again }: { words: PlaceWords; held: boolean; decisions: CouncilGuide | null; official: boolean; again: () => void }) {
  if (decisions?.why) return null;
  const x = t.held;
  const says = decisions ? (official ? x.both : x.recent) : held ? (official ? x.failedOfficial : x.failed) : x.official;
  return (
    <p className="mt-5 measure-66 text-small text-ink-2">
      {fill(says, words)}
      {held && !decisions ? (
        <>
          {" "}
          <button type="button" className="cursor-pointer underline decoration-rule-strong underline-offset-[3px] hover:decoration-current" onClick={again}>
            {x.again}
          </button>
        </>
      ) : null}
    </p>
  );
}

/** Where the figures above come from. */
function From({ words, nation, figures: f, decisions: d, recent }: Shown & { recent: boolean }) {
  return (
    <p className="mt-6 measure-66 text-small text-ink-2">
      {!recent && f ? <Rich text={t.from} values={{ span: spanOf(f), source: t.publishers[nation as FiguresNation] }} links={{ page: f.page }} /> : null}
      {d ? (
        <>
          {!recent && f ? " " : ""}
          <Rich text={t.recentFrom} values={{ register: d.why ? fill(t.ownRegister, words) : t.planit, read: formatDate("en", d.read) }} />
        </>
      ) : null}
    </p>
  );
}

/** The figures for one kind of project in one council's area: what its page turns to when a reader asks for them. */
export default function Figures({ asked, ...place }: FiguresProps & { asked: NonNullable<ReturnType<typeof askedFor>> }) {
  const { audience } = asked;
  // "home" or "check" alone keeps the kind of project last chosen.
  const [last, setLast] = useState<Record<Audience, ProjectId>>({ home: projectsFor("home")[0], devel: projectsFor("devel")[0] });
  const project = asked.project ?? last[audience];
  if (last[audience] !== project) setLast({ ...last, [audience]: project });

  const { decisions, loading, again } = useDecisions(place.id, place.held);
  const england = place.nation === "england";
  const shown: Shown = { ...place, project, home: audience === "home", kind: KIND[project], decisions };
  // Without an official count of this kind, what we hold ourselves is counted.
  const recent = !place.figures?.own || (!place.figures.own[shown.kind] && !!counted(shown));

  return (
    <>
      <div className="border-b border-rule bg-surface">
        <div className="container-page pt-8 pb-8 sm:pt-12">
          <nav aria-label={t.crumbs} className="mb-6 text-small text-ink-2">
            <NearLink href={guidePath()}>{t.guide}</NearLink> <span aria-hidden="true">/</span> <PartLink href={guidePath(place.id)}>{place.name}</PartLink>
          </nav>
          <Choices id={place.id} name={place.name} nation={place.nation} words={place.words} audience={audience} project={project} last={last} />
          {loading ? null : <Coverage words={place.words} held={place.held} decisions={decisions} official={!!place.figures?.own} again={again} />}
        </div>
      </div>
      <div className="container-page">
        {loading ? (
          <BlockSkeleton label={fill(t.loading, place.words)} />
        ) : (
          <>
            <section aria-live="polite" className="py-8">
              <div className="grid gap-x-14 gap-y-10 lg:grid-cols-2">
                <Approval {...shown} recent={recent} />
                {england || decisions ? <Time {...shown} /> : null}
              </div>
              <From {...shown} recent={recent} />
            </section>
            {shown.home ? <HomeWhy {...shown} /> : <SchemesWhy {...shown} />}
            {shown.home ? null : <Search {...shown} />}
            {england && !shown.home ? <Fee /> : null}
            {england && shown.home ? <PermissionCheck council={place.words.council} park={place.park} /> : null}
            {england ? <Steps {...shown} /> : <Elsewhere {...shown} />}
            {england ? <PlanAndAppeal {...shown} /> : null}
            {shown.home ? null : <Themes {...shown} />}
            {shown.home ? <RecentDecisions {...shown} /> : null}
            <Unknowns {...shown} />
          </>
        )}
      </div>
    </>
  );
}
