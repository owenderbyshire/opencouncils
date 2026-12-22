import { SplitBar } from "@/components/charts";
import { Section } from "@/components/page-header";
import { councilOmbudsman } from "@/data/ombudsman";
import type { Locale } from "@/i18n/config";
import { formatDate, formatNumber } from "@/i18n/format";
import { ombudsmanMessages } from "@/i18n/messages/ombudsman";

/** Under this many investigations, a share says little, and the page says so. */
const FEW = 10;

const fill = (s: string, v: Record<string, string>) => s.replace(/\{(\w+)\}/g, (_, k) => v[k] ?? "");

/**
 * Complaints about a council in England that reached the ombudsman in its latest year (pipeline/jobs/ombudsman.ts), as
 * the ombudsman gives them. Councils are never put in order here. Left out when nothing is held for the council.
 */
export async function Ombudsman({ locale, councilId, name }: { locale: Locale; councilId: string; /** "Camden Council". */ name: string }) {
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
