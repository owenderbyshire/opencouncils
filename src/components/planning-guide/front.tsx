import type { NationFigures } from "../../../pipeline/jobs/planning-figures";
import { NearLink } from "@/components/near-link";
import { Section } from "@/components/page-header";
import { formatDate, formatList, formatNumber } from "@/i18n/format";
import { planningGuideMessages } from "@/i18n/messages/planning-guide";
import { Rich } from "@/i18n/rich";
import { fill } from "@/lib/fill";
import { GUIDE_FROM } from "@/lib/planning-guide";
import { addReasons, placeGroups, type FrontFacts, type ReasonTally } from "@/lib/planning-pages";
import { byGroup, NATION_NAMES, type GuidePlace } from "@/lib/planning-places";
import { guidePath } from "@/lib/planning-projects";
import { approvedShare, spanOf, sum } from "@/lib/planning-sums";
import { Bars, Headline, Outcomes, reasonBars, Timing } from "./parts";
import { Rely } from "./rely";
import { Start } from "./start";
import { TypeBars } from "./type-bars";

const t = planningGuideMessages.en;
const f = t.front;
const n = (x: number) => formatNumber("en", x);

const COLUMNS = "grid grid-cols-1 gap-x-14 gap-y-10 lg:grid-cols-2";
const NOTE = "mt-6 measure-66 text-small text-ink-2";
const RULE = "border-t border-rule";

function England({ figures }: { figures: NationFigures }) {
  const x = f.england;
  const { total } = figures;
  return (
    <Section id="england" title={x.title}>
      <div className={COLUMNS}>
        <div>
          <Headline figure={approvedShare(total.all)}>{fill(x.approvals, { yes: n(total.all[0]), all: n(sum(total.all)) })}</Headline>
          <Outcomes yes={total.all[0]} no={total.all[1]} />
          <p className={NOTE}>
            <Rich text={x.note} values={{ span: spanOf(figures), limit: t.limit, withdrawn: t.withdrawn }} links={{ page: figures.page }} />
          </p>
        </div>
        <div>
          <h3 className="mb-3 text-h4">{x.byType}</h3>
          <TypeBars total={total} />
          {total.time ? (
            <>
              <h3 className="mt-8 text-h4">{x.onTime}</h3>
              <Timing time={total.time} shares />
            </>
          ) : null}
        </div>
      </div>
    </Section>
  );
}

function Nations({ figures, places }: { figures: FrontFacts["figures"]; places: GuidePlace[] }) {
  const x = f.nations;
  const held = (["wales", "ni"] as const).filter((k) => figures[k]);
  if (!held.length) return null;
  const scots = places.filter((p) => p.nation === "scotland").length;
  return (
    <Section id="nations" title={x.title} className={RULE}>
      <div className={COLUMNS}>
        {held.map((k) => {
          const { total, gaps, page, ...span } = figures[k]!;
          // The survey calls them "Conwy CBC" and "Eryri NPA".
          const names = formatList("en", gaps.map((g) => g.replace(/ (CC|CBC|NPA)$/, "")));
          return (
            <div key={k}>
              <h3 className="text-h4">{NATION_NAMES[k]}</h3>
              <p className="mt-2 measure-62">{fill(x.approvals, { share: approvedShare(total.all), yes: n(total.all[0]), all: n(sum(total.all)), homes: approvedShare(total.hh) })}</p>
              <p className="mt-3 measure-62 text-small text-ink-2">
                <Rich text={x[k]} values={{ span: spanOf(span) }} links={{ page }} />
                {gaps.length ? ` ${fill(gaps.length > 1 ? x.missing : x.missingOne, { names })}` : ""}
              </p>
            </div>
          );
        })}
      </div>
      <p className={NOTE}>
        {x.apart} {x.scotland}
        {scots ? ` ${fill(x.scotlandRecent, { n: n(scots) })}` : ""}
      </p>
    </Section>
  );
}

function Reasons({ facts: { reasons, appeals }, reading }: { facts: FrontFacts; reading: number }) {
  if (!reading) return null;
  const x = f.reasons;
  const homes = addReasons(reasons.map((r) => r.homes));
  const others = addReasons(reasons.map((r) => r.others));
  const bars = (r: ReasonTally) => reasonBars(r.kinds.slice(0, 6), r.read);
  return (
    <Section id="reasons" title={x.title} className={RULE}>
      <p className="measure-66">
        {fill(x.lede, { reading: n(reading), from: formatDate("en", GUIDE_FROM), homes: n(homes.refused), homesRead: n(homes.read), others: n(others.refused), othersRead: n(others.read) })}
      </p>
      <div className={`mt-6 ${COLUMNS}`}>
        <div>
          <h3 className="mb-3 text-h4">{t.homes}</h3>
          <Bars bars={bars(homes)} />
        </div>
        <div>
          <h3 className="mb-3 text-h4">{t.others}</h3>
          <Bars bars={bars(others)} />
        </div>
      </div>
      <p className={NOTE}>{t.sorted}</p>
      {appeals ? (
        <>
          <h3 className="mt-8 text-h4">{x.appealTitle}</h3>
          <p className="mt-2 measure-66">
            <Rich
              text={x.appeal}
              values={{
                span: spanOf(appeals),
                homes: approvedShare(appeals.england.homes),
                homesAll: n(sum(appeals.england.homes)),
                others: approvedShare(appeals.england.others),
                othersAll: n(sum(appeals.england.others)),
              }}
              links={{ page: appeals.page }}
            />
          </p>
        </>
      ) : null}
    </Section>
  );
}

/** A link to every page of the guide, by part of the country. */
function Places({ places }: { places: GuidePlace[] }) {
  return (
    <Section id="all" title={f.places.title} className={RULE}>
      <p className="mb-5 measure-66">{f.places.lede}</p>
      {byGroup(places).map(([group, list]) => (
        <details key={group} className="border-t border-rule">
          <summary className="cursor-pointer py-2.5 font-semibold">
            {group} <span className="font-normal text-ink-2 num">({n(list.length)})</span>
          </summary>
          <ul className="columns-[13rem] gap-x-10 pb-5">
            {list.map((p) => (
              <li key={p.id} className="break-inside-avoid py-1">
                <NearLink href={guidePath(p.id)}>{p.name}</NearLink>
              </li>
            ))}
          </ul>
        </details>
      ))}
    </Section>
  );
}

/** The guide's front page: what it is for and the way in, then national figures and a link to every council's own page. */
export function GuideFront({ facts, places }: { facts: FrontFacts; places: GuidePlace[] }) {
  const reading = places.filter((p) => p.reasons);
  const said = { reading: n(reading.length), official: n(places.filter((p) => p.official).length), decisions: n(places.filter((p) => p.decisions).length), names: formatList("en", reading.map((p) => p.name)) };
  const list = (lines: string[]) => lines.map((line) => fill(line, said));
  return (
    <>
      <div className="border-b border-rule bg-surface">
        <div className="container-page pt-10 pb-10 lg:pt-14 lg:pb-12">
          <h1 className="max-w-[13.64em] text-h1 sm:text-display">{f.title}</h1>
          <p className="mt-5 measure-62 text-body text-ink-2 sm:text-read">{f.lede}</p>
          <Start
            groups={placeGroups(places)}
            words={{ choose: f.choose, first: f.chooseFirst, asked: f.chooseAsked }}
            ways={[
              { to: "home", title: t.home, start: t.homeStart, list: list(f.homeList) },
              { to: "devel", title: t.devel, start: t.develStart, list: list(f.develList) },
            ]}
          />
          <p className="mt-8 measure-66 text-small text-ink-2">
            {fill(f.coverage, said)}
            {reading.length ? ` ${fill(f.coverageReasons, said)}` : ""}
          </p>
        </div>
      </div>
      <div className="container-page">
        <England figures={facts.figures.england!} />
        <Nations figures={facts.figures} places={places} />
        <Reasons facts={facts} reading={reading.length} />
        <Places places={places} />
        <Rely words={{ council: "council" }} />
      </div>
    </>
  );
}
