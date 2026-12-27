import { Section } from "@/components/page-header";
import type { Locale } from "@/i18n/config";
import { formatDate, formatNumber, formatPercent } from "@/i18n/format";
import { wardFactsMessages } from "@/i18n/messages/ward-facts";
import { councilShort, inAreas, type CouncilConfig } from "@/lib/councils";
import { partyColour, partyName } from "@/lib/parties";
import { UNAVAILABLE } from "@/lib/held-back";
import type { WardFacts, WardVote } from "@/lib/ward-facts";

function Vote({ locale, council, v }: { locale: Locale; council: string; v: WardVote }) {
  const t = wardFactsMessages[locale];
  const counted = !v.uncontested && v.parties.some((p) => p.votes !== null);
  return (
    <>
      <p className="mb-3 measure-62 text-ink-2">
        {t.lede[v.seats === 1 ? "one" : "other"].replace("{date}", formatDate(locale, v.date, "long")).replace("{n}", formatNumber(locale, v.seats))}{" "}
        {v.uncontested ? t.uncontested : counted ? null : t.votesMissing}{" "}
        {v.turnout !== null ? t.turnout.replace("{share}", formatPercent(locale, v.turnout / 100)) : null}
      </p>
      <table className="data-table max-w-[40rem]">
        <thead>
          <tr>
            <th scope="col">{t.cols.party}</th>
            <th scope="col" className="text-right">{t.cols.stood}</th>
            {counted ? <th scope="col" className="text-right">{v.stv ? t.cols.votesStv : t.cols.votes}</th> : null}
            <th scope="col" className="text-right">{t.cols.won}</th>
          </tr>
        </thead>
        <tbody>
          {v.parties.map((p) => (
            <tr key={p.partyId ?? p.party}>
              <th scope="row" className="font-normal">
                <span className="inline-flex items-baseline gap-2">
                  <span aria-hidden="true" className="inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: partyColour(p.partyId, p.party) }} />
                  {partyName(locale, p.partyId, p.party)}
                </span>
              </th>
              <td className="num text-right">{formatNumber(locale, p.stood)}</td>
              {counted ? <td className="num text-right">{p.votes === null ? t.noCount : formatNumber(locale, p.votes)}</td> : null}
              <td className="num text-right">{formatNumber(locale, p.won)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <div className="mt-3 grid gap-1 measure-62 text-meta text-ink-2">
        {counted && v.stv ? <p>{t.stv}</p> : null}
        {counted && !v.stv && v.seats > 1 ? <p>{t.several.replace("{n}", formatNumber(locale, v.seats))}</p> : null}
        <p>
          {v.votesFrom === "indylive" ? t.creditIndy : t.credit} {inAreas(council, t.names)}
          {v.source ? (
            <>
              {" "}
              <a href={v.source} rel="noopener">
                {t.source}
              </a>
            </>
          ) : null}
        </p>
      </div>
    </>
  );
}

/** How a ward last voted, its by-elections since, and what the census says about the people who live there. */
export function WardFactsView({ locale, c, facts }: { locale: Locale; c: CouncilConfig; facts: WardFacts }) {
  const t = wardFactsMessages[locale];
  const { last, since, census } = facts;
  const scotland = c.nation === "Scotland";
  const beside = census && Object.keys(census.council).length > 0;
  return (
    <>
      {last || facts.unavailable ? (
        <Section id="last-vote" title={inAreas(c.id, t.voteTitle)} className="mt-8 border-t border-rule">
          {last ? <Vote locale={locale} council={c.id} v={last} /> : <p className="measure-62">{facts.unavailable}</p>}
          {facts.newMap ? <p className="mt-3 measure-62 text-small text-ink-2">{inAreas(c.id, t.newMap).replace("{date}", formatDate(locale, facts.newMap, "long"))}</p> : null}
        </Section>
      ) : null}
      {since.length || facts.sinceUnavailable.length ? (
        <Section id="by-elections" title={last ? t.sinceTitle : t.byTitle} className="border-t border-rule">
          <p className="mb-4 measure-62 text-ink-2">{t.byLede}</p>
          <div className="grid gap-8">
            {since.map((v) => (
              <div key={v.date}>
                <h3 className="mb-1 font-sans text-small font-semibold">{t.onDay.replace("{date}", formatDate(locale, v.date, "long"))}</h3>
                <Vote locale={locale} council={c.id} v={v} />
              </div>
            ))}
            {facts.sinceUnavailable.map((d) => (
              <p key={d}>{t.takenDown.replace("{date}", formatDate(locale, d, "long")).replace("{text}", UNAVAILABLE)}</p>
            ))}
          </div>
        </Section>
      ) : null}
      {census ? (
        <Section id="census" title={t.censusTitle} className="border-t border-rule">
          <p className="mb-3 measure-62 text-ink-2">
            {inAreas(c.id, beside ? t.censusLede : t.censusLedeAlone).replace("{year}", scotland ? "2022" : "2021").replace("{name}", councilShort(locale, c))}
          </p>
          <table className="data-table max-w-[48rem]">
            <thead>
              <tr>
                <th scope="col">{t.censusCols.what}</th>
                <th scope="col" className="text-right">{inAreas(c.id, t.censusCols.ward)}</th>
                {beside ? <th scope="col" className="text-right whitespace-normal">{t.censusCols.council}</th> : null}
              </tr>
            </thead>
            <tbody>
              {(Object.keys(t.measures) as (keyof typeof t.measures)[]).flatMap((k) =>
                census.ward[k] === undefined ? [] : [
                  <tr key={k}>
                    <th scope="row" className="font-normal">{t.measures[k]}</th>
                    <td className="num text-right">{formatPercent(locale, census.ward[k] / 100, 1)}</td>
                    {beside ? <td className="num text-right">{census.council[k] === undefined ? t.noCount : formatPercent(locale, census.council[k] / 100, 1)}</td> : null}
                  </tr>,
                ],
              )}
            </tbody>
          </table>
          <p className="mt-3 measure-62 text-meta text-ink-2">
            {census.bestFit ? `${inAreas(c.id, t.bestFit)} ` : ""}
            {scotland ? t.censusCreditScotland : t.censusCredit}
          </p>
        </Section>
      ) : null}
    </>
  );
}
