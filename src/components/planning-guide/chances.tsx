import { formatNumber } from "@/i18n/format";
import { planningFiguresMessages } from "@/i18n/messages/planning-figures";
import { fill } from "@/lib/fill";
import { approvedShare, shareOf, sum } from "@/lib/planning-sums";
import type { Pair } from "../../../pipeline/sources/planning-figures";
import { Headline, Outcomes, Timing } from "./parts";
import { counted, FEW, noticesSay, principleSays, wordsFor, type Shown } from "./shown";

const t = planningFiguresMessages.en;
const n = (x: number) => formatNumber("en", x);
/** Sentences that apply, one after the other. */
const say = (...sentences: (string | false | null | undefined)[]) => sentences.filter(Boolean).join(" ");

/**
 * How often this kind of project is approved: the official count for the year where there is one, or what we hold
 * ourselves (`recent`).
 */
export function Approval({ recent, words, nation, project, kind, home, figures, decisions }: Shown & { recent: boolean }) {
  const x = t.approval;
  const own = figures?.own;
  const mine = counted({ project, decisions });
  const said = { ...words, ...wordsFor(nation, project) };
  const pair: Pair | undefined = recent ? [mine?.approved ?? 0, mine?.refused ?? 0] : own![kind];
  const all = pair ? sum(pair) : 0;
  const across = figures?.total[kind];
  const houses = project === "change-of-use" ? decisions?.themes["shared-house"] : undefined;
  const shared = houses && houses.approved + houses.refused > 0 && fill(x.shared, { yes: houses.approved, no: houses.refused });

  const figure = !pair || !all ? t.noFigure : recent && all > 1 && !pair[1] ? fill(x.all, { n: n(all) }) : recent && all > 1 && !pair[0] ? x.none : approvedShare(pair);
  const about = !pair
    ? fill(x.notCounted, words)
    : all
      ? say(fill(recent ? x.recent : x.official, said), all < FEW && (all === 1 ? x.fewOne : fill(x.few, { n: all })))
      : !recent
        ? fill(x.noneDecided, said)
        : own || mine
          ? fill(x.noDecisions, said)
          : project === "major"
            ? x.cantTell
            : fill(x.noneHeld, said);
  const apart = project === "extension" ? noticesSay(nation, decisions?.themes, words) : project === "new-homes" && principleSays(nation, decisions?.themes);
  const more = recent
    ? say(
        mine?.withdrawn ? (mine.withdrawn === 1 ? x.withdrawnOne : fill(x.withdrawn, { n: mine.withdrawn })) : "",
        shared,
        apart,
        own ? fill(x.notCountedNation, words) : nation === "scotland" ? say(!!pair?.[0] && x.later, x.noScotland) : fill(x.missing, words),
      )
    : all && across
      ? say(
          fill(x.across, { ...words, share: approvedShare(across) }),
          home && x.together,
          mine && mine.approved + mine.refused >= 10 && say(fill(x.since, { ...said, yes: mine.approved, no: mine.refused }), shared),
          apart,
        )
      : "";

  return (
    <div>
      <h2 className="mb-3 text-h3">{x.title}</h2>
      <Headline figure={figure}>{about}</Headline>
      {pair && all ? <Outcomes yes={pair[0]} no={pair[1]} waiting={recent ? mine?.waiting : 0} /> : null}
      {more ? <p className="mt-4 measure-62 text-pretty">{more}</p> : null}
    </div>
  );
}

/** How long it takes: half of recent decisions where enough have a date, or the limit set in law, and whether England's came on time. */
export function Time({ words, nation, project, kind, figures, decisions }: Shown) {
  const x = t.time;
  const mine = counted({ project, decisions });
  const said = { ...words, ...wordsFor(nation, project), n: n(mine?.speedBase ?? 0) };
  const enough = !!mine && mine.speedBase >= 10;
  const england = nation === "england";
  const none = fill(mine?.gaps ? x.gaps : england && !decisions ? x.notRead : x.tooFew, said);
  const [figure, about] = enough
    ? mine.median === null
      ? [x.over, fill(x.undecided, said)]
      : [fill(x.days, { n: mine.median }), fill(decisions?.why ? x.halfOwn : x.half, said)]
    : england
      ? [fill(x.weeks, { n: kind === "mj" ? 13 : 8 }), say(x.legal, none)]
      : [t.noFigure, none];
  const time = england ? figures?.own?.time : undefined;
  const all = time ? time[0] + time[1] + time[2] : 0;
  return (
    <div>
      <h2 className="mb-3 text-h3">{x.title}</h2>
      <Headline figure={figure}>{about}</Headline>
      {time && all ? (
        <>
          <Timing time={time} />
          <p className="mt-4 measure-62 text-pretty">{fill(x.bar, { ...words, n: n(all), share: shareOf(time[1], all) })}</p>
        </>
      ) : null}
    </div>
  );
}
