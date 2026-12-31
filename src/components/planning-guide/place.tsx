import type { AuthorityFigures, Pair } from "../../../pipeline/sources/planning-figures";
import { PageHeader, Section } from "@/components/page-header";
import { NearLink } from "@/components/near-link";
import { formatDate, formatNumber } from "@/i18n/format";
import { planningGuideMessages } from "@/i18n/messages/planning-guide";
import { planningFiguresMessages } from "@/i18n/messages/planning-figures";
import { Rich } from "@/i18n/rich";
import { liveCouncil } from "@/lib/councils";
import { fill } from "@/lib/fill";
import { GUIDE_FROM } from "@/lib/planning-guide";
import { kindsOf, placeSays, type GuideCounts, type PlaceFacts, type ReasonTally } from "@/lib/planning-pages";
import { nearby, PARKS, placeWords, type GuidePlace, type PlaceWords } from "@/lib/planning-places";
import { CHECK, guidePath, partOf, type ProjectId } from "@/lib/planning-projects";
import { approvedShare, FEE_TABLE, shareOf, spanOf, sum, type FiguresNation } from "@/lib/planning-sums";
import { councilPath, registerEntry } from "@/lib/register";
import { GENERAL, GUIDANCE, POLICIES } from "@/planning-guide/guidance";
import { LocalPlan } from "./local-plan";
import { PartLink } from "./part-link";
import { Bars, Headline, Outcomes, reasonBars, Timing } from "./parts";
import { Rely } from "./rely";
import { noticesSay, principleSays, type FiguresProps } from "./shown";

const t = planningGuideMessages.en;
const n = (x: number) => formatNumber("en", x);
const day = (iso: string) => formatDate("en", iso);

const COLUMNS = "grid grid-cols-1 gap-x-14 gap-y-10 lg:grid-cols-2";
const NOTE = "mt-6 measure-66 text-small text-ink-2";
const RULE = "border-t border-rule";
/** On the very smallest phones a table's columns stand closer together, and what is in them may take a second line. */
const TABLE = "data-table max-[22em]:[&_:is(th,td)]:pr-2 max-[22em]:[&_:is(th,td)]:whitespace-normal!";

/** Under this many decisions a share says little. */
const FEW = 30;

/** The advice given for a place: typed in from its own pages, or what holds for most councils. England's alone. */
const guidanceFor = (place: GuidePlace) => (place.nation === "england" ? (GUIDANCE[place.id] ?? GENERAL) : null);

/** The two ways into a council's figures. */
function Ways({ place, facts: { decisions: d } }: { place: GuidePlace; facts: PlaceFacts }) {
  const england = place.nation === "england";
  const told = !!d && place.reasons;
  const [h, v] = [t.place.homeList, t.place.develList];
  const ways = [
    { to: "home", title: t.home, start: t.homeStart, list: [h.rates, told && h.why, !!d && !told && h.recent, england && h.check, england && h.steps] },
    { to: "devel", title: t.devel, start: t.develStart, list: [v.rates, told && v.why, !!d?.searchable && !told && v.recent, england && v.fee, england && v.plan] },
  ];
  return (
    <div className="grid max-w-[52rem] gap-x-14 gap-y-8 pb-10 sm:grid-cols-2">
      {ways.map((w) => (
        <div key={w.to} className="flex flex-col items-start border-t-2 border-accent pt-3">
          <h2 className="text-h4">{w.title}</h2>
          <ul className="mt-2 mb-5 list-disc space-y-1 pl-5 text-small">
            {w.list.filter(Boolean).map((line) => (
              <li key={String(line)}>{line}</li>
            ))}
          </ul>
          <PartLink href={`#${w.to}`} className="button mt-auto">
            {w.start}
          </PartLink>
        </div>
      ))}
    </div>
  );
}

/** What the council approved in its nation's official year, by type, beside the nation. */
function Approval({ place, facts: { figures: f }, words }: { place: GuidePlace; facts: PlaceFacts; words: PlaceWords }) {
  const own = f?.own;
  if (!f || !own || sum(own.all) === 0) return null;
  const a = t.place.approval;
  const nation = place.nation as FiguresNation;
  const kinds = kindsOf(nation).filter(([k]) => own[k]);
  const few = kinds.some(([k]) => sum(own[k]!) > 0 && sum(own[k]!) < FEW);
  const row = (label: string, x: Pair, all: Pair) => (
    <tr key={label}>
      <th scope="row" className="font-normal! text-ink!">
        {label}
      </th>
      {sum(x) ? (
        <>
          <td className="text-right whitespace-nowrap">{fill(a.of, { yes: n(x[0]), all: n(sum(x)) })}</td>
          <td className="text-right font-semibold whitespace-nowrap">{approvedShare(x)}</td>
        </>
      ) : (
        <td colSpan={2} className="text-right">
          {a.none}
        </td>
      )}
      <td className="pr-0! text-right whitespace-nowrap">{approvedShare(all)}</td>
    </tr>
  );
  return (
    <Section id="approved" title={fill(a.title, words)} className={RULE}>
      <div className={COLUMNS}>
        <div>
          <Headline figure={approvedShare(own.all)}>{fill(a.share, { ...words, yes: n(own.all[0]), all: n(sum(own.all)), average: approvedShare(f.total.all) })}</Headline>
          <Outcomes yes={own.all[0]} no={own.all[1]} />
        </div>
        <table className={`${TABLE} self-start`}>
          <thead>
            <tr className="align-bottom">
              <th scope="col">{a.type}</th>
              <th scope="col" className="text-right!">
                {a.approved}
              </th>
              <th scope="col" className="text-right!">
                {a.shareHead}
              </th>
              <th scope="col" className="pr-0! text-right! whitespace-normal!">
                {fill(a.across, words)}
              </th>
            </tr>
          </thead>
          <tbody>{kinds.map(([k, label]) => row(label, own[k]!, f.total[k]!))}</tbody>
        </table>
      </div>
      <p className={NOTE}>
        <Rich text={a.note} values={{ span: spanOf(f), source: planningFiguresMessages.en.publishers[nation], withdrawn: t.withdrawn }} links={{ page: f.page }} />
        {few ? ` ${a.few}` : ""}
      </p>
    </Section>
  );
}

/** Whether decisions came on time, as the Government counts it. */
function OfficialTime({ own, facts: { figures, decisions }, words }: { own: AuthorityFigures; facts: PlaceFacts; words: PlaceWords }) {
  const time = own.time!;
  const all = time[0] + time[1] + time[2];
  const average = figures!.total.time!;
  const x = t.place.time;
  return (
    <>
      <div>
        <h2 className="text-h3">{x.title}</h2>
        <p className="mt-3 measure-62">{fill(x.lede, { ...words, n: n(all), limit: t.limit })}</p>
        <Timing time={time} shares />
      </div>
      {decisions ? null : (
        <div>
          <h3 className="text-h4">{x.longerTitle}</h3>
          <p className="mt-2 measure-62">{fill(x.longer, { ...words, share: shareOf(time[1], all), average: shareOf(average[1], average[0] + average[1] + average[2]) })}</p>
          <p className="mt-3 measure-62">{fill(x.notRead, words)}</p>
        </div>
      )}
    </>
  );
}

const PROJECTS: ProjectId[] = ["extension", "loft", "outbuilding", "new-homes", "change-of-use"];

/** What became of the applications received since June, for each kind of project whose figures can be opened. */
function Recent({ place, decisions: d, words, timed }: { place: GuidePlace; decisions: GuideCounts; words: PlaceWords; /** The official times stand beside these. */ timed: boolean }) {
  const x = t.place.recent;
  const counts = (project: ProjectId) => (project === "change-of-use" ? d.uses : project === "major" ? undefined : d.themes[project]);
  const apart = [noticesSay(place.nation, d.themes, words), principleSays(place.nation, d.themes)].filter(Boolean);
  const time = (c: ReturnType<typeof counts>) => (c?.gaps ? x.gaps : !c || c.speedBase < 10 ? x.few : c.median === null ? x.over : fill(x.days, { n: c.median }));
  return (
    <div>
      <h2 className="text-h3">{x.title}</h2>
      <table className={`${TABLE} mt-3`}>
        <thead>
          <tr className="align-bottom">
            <th scope="col">{x.project}</th>
            <th scope="col" className="text-right!">
              {x.approved}
            </th>
            <th scope="col" className="text-right!">
              {x.refused}
            </th>
            <th scope="col" className="pr-0! text-right! whitespace-normal!">
              {x.half}
            </th>
          </tr>
        </thead>
        <tbody>
          {PROJECTS.map((p) => (
            <tr key={p}>
              <th scope="row" className="text-ink!">
                <PartLink href={partOf(p)}>{x.projects[p as keyof typeof x.projects]}</PartLink>
              </th>
              <td className="text-right">{n(counts(p)?.approved ?? 0)}</td>
              <td className="text-right">{n(counts(p)?.refused ?? 0)}</td>
              <td className="pr-0! text-right whitespace-nowrap">{time(counts(p))}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {apart.map((said) => (
        <p key={said} className="mt-4 measure-66">
          {said}
        </p>
      ))}
      <p className="mt-4 measure-66 text-small text-ink-2">
        <Rich text={x.note} values={{ from: day(GUIDE_FROM), register: d.why ? fill(x.ownRegister, words) : x.planit, read: day(d.read) }} />
        {timed && !d.why ? ` ${x.clock}` : ""}
        {place.nation === "scotland" ? ` ${x.scotland}` : ""}
      </p>
    </div>
  );
}

function Time({ place, facts, words }: { place: GuidePlace; facts: PlaceFacts; words: PlaceWords }) {
  const own = facts.figures?.own;
  const official = own?.time && own.time.some(Boolean) ? own : null;
  if (!official && !facts.decisions) return null;
  return (
    <section className={`py-8 ${RULE}`}>
      <div className={COLUMNS}>
        {official ? <OfficialTime own={official} facts={facts} words={words} /> : null}
        {facts.decisions ? <Recent place={place} decisions={facts.decisions} words={words} timed={!!official} /> : null}
      </div>
    </section>
  );
}

/** Why the council refuses, from its own decision notices. Only counts: the notices themselves are opened with the figures. */
function Why({ place, facts: { decisions: d }, words }: { place: GuidePlace; facts: PlaceFacts; words: PlaceWords }) {
  if (!d?.why) return null;
  const x = t.place.why;
  const title = fill(x.title, words);
  if (!place.reasons) {
    const refused = d.homes.refused + d.others.refused;
    if (!refused) return null;
    return (
      <Section id="refused" title={title} className={RULE}>
        <p className="measure-66">{fill(x.noNotices, { ...words, n: n(refused), from: day(GUIDE_FROM) })}</p>
      </Section>
    );
  }
  const tell = (r: ReasonTally, one: string, many: string) =>
    r.refused === 0 ? (
      <p className="mt-2">{x.none}</p>
    ) : (
      <>
        <p className="mt-2 mb-4 measure-62">
          {fill(r.refused === 1 ? one : many, { n: n(r.refused) })} {r.read === 0 ? x.unread : r.read < r.refused ? fill(x.read, { n: n(r.read) }) : r.refused === 1 ? x.readIt : x.readAll}
        </p>
        <Bars bars={reasonBars(r.kinds.slice(0, 6), r.read)} />
      </>
    );
  return (
    <Section id="refused" title={title} className={RULE}>
      <p className="measure-66">{fill(x.lede, { ...words, from: day(GUIDE_FROM) })}</p>
      <div className={`mt-6 ${COLUMNS}`}>
        <div>
          <h3 className="text-h4">{t.homes}</h3>
          {tell(d.homes, x.homesOne, x.homes)}
        </div>
        <div>
          <h3 className="text-h4">{t.others}</h3>
          {tell(d.others, x.othersOne, x.others)}
        </div>
      </div>
      <p className={NOTE}>
        {t.sorted} {x.treeWork}
      </p>
    </Section>
  );
}

function BeforeYouApply({ place, words }: { place: GuidePlace; words: PlaceWords }) {
  const x = t.place.start;
  const g = guidanceFor(place);
  if (!g)
    return (
      <Section id="apply" title={x.title} className={RULE}>
        <p className="measure-66">
          <Rich text={x.elsewhere} values={{ ...words, rules: x.rules[place.nation as keyof typeof x.rules] }} />
        </p>
      </Section>
    );
  return (
    <Section id="apply" title={x.title} className={RULE}>
      <div className={COLUMNS}>
        <div>
          <h3 className="text-h4">{x.need}</h3>
          <p className="mt-2 measure-62">
            {x.small} {place.group === PARKS ? `${place.name === "The Broads" ? x.broads : x.park} ` : ""}
            <PartLink href={`#${CHECK}`}>{x.check}</PartLink>.
          </p>
          <h3 className="mt-6 text-h4">{x.cost}</h3>
          <p className="mt-2 measure-62">
            <Rich text={x.fee} links={{ fees: FEE_TABLE }} />
          </p>
        </div>
        <div>
          <h3 className="text-h4">{fill(x.ask, words)}</h3>
          <p className="mt-2 measure-62">
            <Rich text={`${g.advice.home} [${g.advice.link}](${g.advice.url}).`} values={words} />
          </p>
          <p className="mt-3 measure-62">
            {g.advice.small === g.advice.home ? "" : `${g.advice.small} `}
            {fill(x.binds, words)}
          </p>
        </div>
      </div>
    </Section>
  );
}

function PlanAndAppeals({ place, facts: { plans, appeals: ap }, words }: { place: GuidePlace; facts: PlaceFacts; words: PlaceWords }) {
  if (place.nation !== "england") return null;
  const a = t.place.appeals;
  const said = (x: Pair, what: string) => fill(sum(x) === 0 ? a.noneOf : sum(x) > 1 ? a.some : x[0] ? a.oneAllowed : a.oneDismissed, { what, yes: n(x[0]), all: n(sum(x)) });
  return (
    <section className={`py-8 ${RULE}`}>
      <div className={COLUMNS}>
        <div>
          <LocalPlan typed={guidanceFor(place)!.plan} plans={plans} words={words} />
        </div>
        {ap ? (
          <div>
            <h2 className="text-h3">{a.title}</h2>
            <p className="mt-3 measure-62">
              {fill(a.lede, words)} {ap.own ? fill(a.own, { ...words, homes: said(ap.own.homes, a.homes), others: said(ap.own.others, a.others) }) : fill(a.none, words)}{" "}
              {fill(a.england, { homes: approvedShare(ap.england.homes), others: approvedShare(ap.england.others) })}
            </p>
            <p className="mt-3 measure-62 text-small text-ink-2">
              <Rich text={a.note} values={{ span: spanOf(ap) }} links={{ page: ap.page }} />
            </p>
          </div>
        ) : null}
      </div>
    </section>
  );
}

function Near({ place, places, words }: { place: GuidePlace; places: GuidePlace[]; words: PlaceWords }) {
  const x = t.place.near;
  const near = nearby(place, places);
  const council = registerEntry(place.id);
  return (
    <Section id="nearby" title={near.length ? x.title : x.titleNone} className={RULE}>
      {near.length ? (
        <ul className="mb-4 columns-[13rem] gap-x-10">
          {near.map((p) => (
            <li key={p.id} className="break-inside-avoid py-1">
              <NearLink href={guidePath(p.id)}>{p.name}</NearLink>
            </li>
          ))}
        </ul>
      ) : null}
      <p>
        <NearLink href={`${guidePath()}#all`}>{x.all}</NearLink>.
        {council ? (
          <>
            {" "}
            <Rich text={liveCouncil(place.id) ? x.council : x.register} values={words} links={{ council: councilPath(place.id) }} />
          </>
        ) : null}
      </p>
    </Section>
  );
}

/** What the page hands on to the figures a reader can open on it. */
export function figuresFor(place: GuidePlace, facts: PlaceFacts, places: GuidePlace[]): FiguresProps {
  const { id, name, nation, group, decisions: held, register, reasons } = place;
  const guidance = guidanceFor(place);
  const words = placeWords(place);
  return {
    id,
    name,
    words,
    nation,
    park: group === PARKS,
    held,
    register,
    reasons,
    figures: facts.figures,
    appeals: guidance && facts.appeals,
    guidance,
    typed: id in GUIDANCE,
    plan: guidance ? <LocalPlan typed={guidance.plan} plans={facts.plans} words={words} /> : null,
    plans: guidance && (facts.plans?.page ?? null),
    policies: POLICIES[id] ?? null,
    reading: places.filter((p) => p.reasons).length,
  };
}

/** One council's or park's page. */
export function PlaceGuide({ place, facts, places }: { place: GuidePlace; facts: PlaceFacts; places: GuidePlace[] }) {
  const words = placeWords(place);
  const { title, lead } = placeSays(place, facts);
  return (
    <div className="container-page">
      <PageHeader kicker={<NearLink href={guidePath()}>{t.name}</NearLink>} title={title} lede={lead} />
      <Ways place={place} facts={facts} />
      <Approval place={place} facts={facts} words={words} />
      <Time place={place} facts={facts} words={words} />
      <Why place={place} facts={facts} words={words} />
      <BeforeYouApply place={place} words={words} />
      <PlanAndAppeals place={place} facts={facts} words={words} />
      <Near place={place} places={places} words={words} />
      <Rely words={words} />
    </div>
  );
}
