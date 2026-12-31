import Link from "next/link";
import type { ReactNode } from "react";
import { Section } from "@/components/page-header";
import type { Locale } from "@/i18n/config";
import { formatDate } from "@/i18n/format";
import { inReadingOrder } from "@/lib/cites";
import { siteOf, sourceName } from "@/lib/source-name";

/** One point of a written overview, ready to draw. */
export interface BriefLine {
  text: string;
  /** The numbers of the sources it rests on, as listed under the overview. */
  cites: number[];
  /** The day it happened or is due, where its sources give one: drawn as a small calendar leaf. */
  date: string | null;
  /** Places to go from this point: the councils it names. */
  links: { text: string; href: string }[];
}

/** A page or a document an overview rests on, and whose site it is on. */
export function WebSource({ source, before }: { source: { title: string; url: string | null }; before: string }) {
  const name = <span lang="en">{sourceName(source)}</span>;
  if (!source.url) return name;
  return (
    <>
      <a href={source.url} rel="noopener">
        {before}
        {name}
      </a>{" "}
      <span className="text-ink-2">{siteOf(source.url)}</span>
    </>
  );
}

/**
 * A written overview (a council's or a topic's "At a glance"): the
 * opening sentences large, then its sections side by side, each point with its
 * date where it has one. The sources sit behind one tap.
 */
export function Brief({
  locale,
  id,
  title,
  lead,
  sections,
  note,
  sourcesLabel,
  sources,
}: {
  locale: Locale;
  id: string;
  title: string;
  lead: BriefLine | null;
  sections: { title: string; lines: BriefLine[] }[];
  /** One line: who wrote it, when, and from what. */
  note: string;
  sourcesLabel: string;
  sources: { n: number; node: ReactNode }[];
}) {
  /** The last word and the numbers after it stay on one line, so that no line holds "[3]" alone. */
  const withSources = (p: BriefLine) => {
    const at = p.cites.length <= 6 ? p.text.lastIndexOf(" ") + 1 : p.text.length;
    return (
      <>
        {p.text.slice(0, at)}
        <span className={at < p.text.length ? "whitespace-nowrap" : undefined}>
          {p.text.slice(at)}
          {cite(p.cites)}
        </span>
      </>
    );
  };
  const shown = sections.filter((s) => s.lines.length);
  const order = inReadingOrder([lead?.cites ?? [], ...shown.flatMap((s) => s.lines.map((l) => l.cites))], sources.map((s) => s.n));
  const listed = sources.map((s) => ({ n: order.get(s.n)!, node: s.node })).sort((a, b) => a.n - b.n);
  const numbers = (ns: number[]) => ns.map((n) => order.get(n)!).sort((a, b) => a - b);
  const cite = (ns: number[]) =>
    numbers(ns).map((n) => (
      <a key={n} href={`#${id}-source-${n}`} className="ml-1 text-meta text-ink-2 no-underline" aria-label={`${sourcesLabel} ${n}`}>
        [{n}]
      </a>
    ));
  return (
    <Section id={id} title={title} className="border-t border-rule">
      {lead ? (
        <p className="max-w-[25.6em] border-l-4 border-accent pl-4 font-serif text-[1.375rem] leading-snug sm:text-[1.625rem]">
          {withSources(lead)}
        </p>
      ) : null}
      {shown.length ? (
        <div className={`mt-7 grid gap-x-8 gap-y-6 ${shown.length >= 3 ? "lg:grid-cols-3" : shown.length === 2 ? "lg:grid-cols-2" : ""}`}>
          {shown.map((s) => (
            <div key={s.title} className="border-t-2 border-ink pt-3">
              <h3 className="font-semibold">{s.title}</h3>
              <ul className="mt-1">
                {s.lines.map((p, i) => (
                  <li key={i} className="flex gap-3 border-t border-rule py-3 first:border-t-0">
                    {p.date ? (
                      <time dateTime={p.date} className="mt-0.5 flex h-11 w-11 shrink-0 flex-col items-center justify-center rounded-sm bg-accent-soft leading-none" title={formatDate(locale, p.date)}>
                        <span className="text-[1.0625rem] font-semibold">{Number(p.date.slice(8, 10))}</span>
                        <span className="mt-0.5 text-meta">{formatDate(locale, p.date, "monthAbbr")}</span>
                      </time>
                    ) : null}
                    <div className="min-w-0">
                      <p>
                        {withSources(p)}
                      </p>
                      {p.links.length ? (
                        <p className="mt-1 text-small">
                          {p.links.map((l, j) => (
                            <span key={l.href}>
                              {j ? ", " : ""}
                              <Link href={l.href}>{l.text}</Link>
                            </span>
                          ))}
                        </p>
                      ) : null}
                    </div>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      ) : null}
      <details className="mt-5 text-small">
        <summary className="cursor-pointer text-ink-2">
          {note} <span className="underline">{sourcesLabel}</span>
        </summary>
        <ol className="mt-2 measure-62 space-y-1">
          {listed.map((s) => (
            <li key={s.n} id={`${id}-source-${s.n}`}>
              {s.n}. {s.node}
            </li>
          ))}
        </ol>
      </details>
    </Section>
  );
}
