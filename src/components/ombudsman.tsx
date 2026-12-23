import { SplitBar } from "@/components/charts";
import { Section } from "@/components/page-header";
import { councilOmbudsman, councilWelshLetter } from "@/data/ombudsman";
import type { Locale } from "@/i18n/config";
import { formatDate, formatNumber } from "@/i18n/format";
import { ombudsmanMessages } from "@/i18n/messages/ombudsman";

/** Under this many investigations, a share says little, and the page says so. */
const FEW = 10;

const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");

/**
 * Complaints about a council in England or Wales that reached the ombudsman for that nation. The two nations count
 * different things, so their figures are never set side by side. Left out when nothing is held for the council.
 */
export async function Ombudsman(props: { locale: Locale; councilId: string; /** "Camden Council". */ name: string }) {
  return (await councilOmbudsman(props.councilId)) ? <EnglishOmbudsman {...props} /> : <WelshOmbudsman {...props} />;
}

/**
 * Complaints about a council in England that reached the ombudsman in its latest year (pipeline/jobs/ombudsman.ts), as
 * the ombudsman gives them. Councils are never put in order here. Left out when nothing is held for the council.
 */
async function EnglishOmbudsman({ locale, councilId, name }: { locale: Locale; councilId: string; name: string }) {
  const d = await councilOmbudsman(councilId);
  if (!d) return null;
  const t = ombudsmanMessages[locale];
  const n = (v: number) => formatNumber(locale, v);
  const v = { name, from: formatDate(locale, d.from), to: formatDate(locale, d.to) };
  const some = d.investigated > 0;
  const parts = [
    { key: "investigated", label: t.investigated, value: d.investigated, text: n(d.investigated) },
    { key: "closed", label: t.closed, value: d.closed, text: n(d.closed) },
    { key: "not-for-us", label: t.notForUs, value: d.notForUs, text: n(d.notForUs) },
  ];
  return (
    <Section id="ombudsman" title={t.title} className="border-t border-rule">
      <p className="mb-5 max-w-[64ch] text-small text-ink-2">{t.what}</p>
      <div className="grid gap-x-10 gap-y-6 md:grid-cols-2">
        <div>
          <p className="text-small text-ink-2">{fill(some ? t.label : t.noneLabel, v)}</p>
          <p className="mt-3 font-serif text-[2.25rem] leading-none tabular-nums">{some ? fill(t.of, { upheld: n(d.upheld), investigated: n(d.investigated) }) : t.none}</p>
          {some ? (
            <>
              <p className="mt-3 max-w-[48ch] text-small">
                {d.similarUpheld !== null ? fill(t.similar, { pct: `${n(d.similarUpheld)}%` }) : null}
                {d.investigated < FEW ? ` ${t.few}` : null}
              </p>
              <p className="mt-2 max-w-[48ch] text-small text-ink-2">{t.upheldHelp}</p>
            </>
          ) : null}
        </div>
        {d.dealtWith > 0 ? (
          <div>
            <p className="mb-2 text-small font-semibold">{d.dealtWith === 1 ? t.dealtOne : fill(t.dealt, { n: n(d.dealtWith) })}</p>
            <SplitBar parts={parts} />
            {d.followedUp ? (
              <p className="mt-4 max-w-[52ch] text-small">
                {d.followedUp.cases === 1 ? fill(t.followedUpOne, { done: d.followedUp.done ? t.satisfied : t.notSatisfied }) : fill(t.followedUp, { cases: n(d.followedUp.cases), done: d.followedUp.done === d.followedUp.cases ? t.all : n(d.followedUp.done) })}
              </p>
            ) : null}
          </div>
        ) : null}
      </div>
      <p className="mt-4 text-small">
        <a href={d.url} rel="noopener">
          {t.source}
        </a>
        <span className="text-ink-2"> {fill(t.sourceBy, { date: formatDate(locale, d.readAt.slice(0, 10)) })}</span>
      </p>
    </Section>
  );
}

/** How many subjects are listed. */
const SUBJECTS = 5;

/** The figures in the Public Services Ombudsman for Wales's yearly letter to a council (pipeline/jobs/ombudsman-wales.ts), as the letter prints them. */
async function WelshOmbudsman({ locale, councilId, name }: { locale: Locale; councilId: string; name: string }) {
  const d = await councilWelshLetter(councilId);
  if (!d) return null;
  const t = ombudsmanMessages[locale].wales;
  const n = (v: number) => formatNumber(locale, v);
  const { interventions, received, recommendations: rec } = d;
  const subjects = [...(d.subjects ?? [])].filter((s) => s.count > 0 && !/^various other$/i.test(s.label)).sort((a, b) => b.count - a.count).slice(0, SUBJECTS);
  const max = Math.max(...subjects.map((s) => s.count));
  return (
    <Section id="ombudsman" title={ombudsmanMessages[locale].title} className="border-t border-rule">
      <p className="mb-5 max-w-[64ch] text-small text-ink-2">{t.what}</p>
      <div className="grid gap-x-10 gap-y-6 md:grid-cols-2">
        {interventions ? (
          <div>
            <p className="text-small text-ink-2">{fill(t.label, { name, year: d.year })}</p>
            <p className="mt-3 font-serif text-[2.25rem] leading-none tabular-nums">{fill(t.of, { n: n(interventions.council.interventions), closed: n(interventions.council.closures) })}</p>
            <p className="mt-3 max-w-[48ch] text-small">{fill(t.average, { pct: `${n(interventions.wales.percent)}%` })}</p>
            <p className="mt-2 max-w-[48ch] text-small text-ink-2">{t.help}</p>
            {rec && rec.due > 0 && rec.compliedPercent !== null ? (
              <p className="mt-4 max-w-[52ch] text-small">{fill(rec.due === 1 ? t.recommendationsOne : t.recommendations, { due: n(rec.due), pct: `${n(rec.compliedPercent)}%` })}</p>
            ) : null}
          </div>
        ) : null}
        {received ? (
          <div>
            <p className="text-small font-semibold">{received.council.complaints === 1 ? t.receivedOne : fill(t.received, { n: n(received.council.complaints) })}</p>
            <p className="mt-1 max-w-[52ch] text-small">
              {fill(t.rate, { rate: received.council.per1000.toFixed(2) })}
              {received.walesRates === "agree" ? ` ${fill(t.rateWales, { rate: received.wales.per1000.toFixed(2) })}` : null}
            </p>
            {subjects.length ? (
              <figure className="mt-4">
                <figcaption className="mb-2 text-small text-ink-2">{t.subjects}</figcaption>
                <ul className="space-y-1.5">
                  {subjects.map((s) => (
                    <li key={s.label} className="grid grid-cols-[minmax(0,11rem)_minmax(0,1fr)_2.5rem] items-center gap-x-3 text-small">
                      <span className="leading-tight">{s.label}</span>
                      <div className="h-3.5 rounded-sm bg-surface" aria-hidden="true">
                        <div className="h-3.5 rounded-sm bg-accent" style={{ width: `${(s.count / max) * 100}%` }} />
                      </div>
                      <span className="text-right font-semibold num">{n(s.count)}</span>
                    </li>
                  ))}
                </ul>
              </figure>
            ) : null}
          </div>
        ) : null}
      </div>
      {d.marked ? <p className="mt-4 max-w-[64ch] text-small text-ink-2">{t.marked}</p> : null}
      <p className="mt-4 text-small">
        <a href={d.url} rel="noopener">
          {t.source}
        </a>
        <span className="text-ink-2"> {fill(t.sourceBy, { year: d.year, date: formatDate(locale, d.readAt.slice(0, 10)) })}</span>
      </p>
    </Section>
  );
}
