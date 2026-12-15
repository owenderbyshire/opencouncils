import Link from "next/link";
import { fortnightOverview } from "@/data/search";
import { href, type Locale } from "@/i18n/config";
import { formatNumber } from "@/i18n/format";
import { ukMessages } from "@/i18n/messages/uk";
import { TOPICS } from "@data/curated/topics";

/**
 * The last fortnight at a glance: one sentence, then a bar for each topic.
 * Each bar's length is its number of decisions against the busiest topic, and
 * the number is written beside it.
 */
export async function Fortnight({ locale }: { locale: Locale }) {
  const t = ukMessages[locale].home;
  const o = await fortnightOverview();
  const by = new Map(o.topics.map((x) => [x.topic, x.n]));
  const list = TOPICS.map((topic) => ({ topic, n: by.get(topic.slug) ?? 0 })).sort((a, b) => b.n - a.n);
  const max = Math.max(1, ...list.map((x) => x.n));
  if (!o.decisions) return <p className="max-w-[52ch] text-ink-2">{t.recentNone}</p>;
  return (
    <>
      <p className="max-w-[40ch] font-serif text-h4">
        {t.fortnightLead
          .replace("{n}", formatNumber(locale, o.decisions))
          .replace("{councils}", formatNumber(locale, o.councils))
          .replace("{topic}", list[0].topic[locale])}
      </p>
      <figure className="mt-5">
        <figcaption className="visually-hidden">{t.fortnightBars}</figcaption>
        <ul className="space-y-1.5">
          {list.map(({ topic, n }, i) => (
            <li key={topic.slug} className="grid grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)_3rem] items-center gap-x-3 text-small sm:grid-cols-[minmax(0,14rem)_minmax(0,1fr)_3rem]">
              <Link href={href(locale, `/topics/${topic.slug}`)} className="link-quiet leading-tight">
                {topic[locale]}
              </Link>
              <div className="h-3.5 rounded-sm bg-surface" aria-hidden="true">
                <div className={`h-3.5 rounded-sm ${i < 3 ? "bg-accent" : "bg-[var(--map-2)]"}`} style={{ width: `${(n / max) * 100}%` }} />
              </div>
              <span className="text-right font-semibold num">{formatNumber(locale, n)}</span>
            </li>
          ))}
        </ul>
      </figure>
    </>
  );
}
