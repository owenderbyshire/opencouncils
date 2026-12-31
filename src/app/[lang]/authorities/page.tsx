import type { Metadata } from "next";
import Link from "next/link";
import { PageHeader, Section } from "@/components/page-header";
import { authoritiesHeld } from "@/data/authorities";
import { href } from "@/i18n/config";
import { formatDate, formatNumber } from "@/i18n/format";
import { authorityMessages } from "@/i18n/messages/authorities";
import { getLocale } from "@/i18n/server";
import { pageMetadata } from "@/lib/metadata";
import { AUTHORITIES } from "@data/curated/authorities";

/*
 * England's strategic authorities, by name: those whose meetings we read, and those whose records we don't have yet.
 * The page gives no reason (Owen, 31 December 2026): that is in data/curated/authorities.ts. They are never ranked,
 * and never listed among councils.
 */

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const t = authorityMessages[locale];
  return pageMetadata({ locale, path: "/authorities", title: t.metaTitle, description: t.description });
}

export default async function AuthoritiesPage() {
  const locale = await getLocale();
  const t = authorityMessages[locale];
  const held = await authoritiesHeld();
  const byName = [...AUTHORITIES].sort((a, b) => a.name.localeCompare(b.name));
  const read = byName.filter((a) => a.sources.length);
  const missing = byName.filter((a) => !a.sources.length);
  const n = (x: number) => formatNumber(locale, x);
  return (
    <div className="container-page">
      <PageHeader title={t.title} lede={t.lede.replace("{all}", n(AUTHORITIES.length)).replace("{read}", n(read.length))}>
        <p className="measure-62 text-small text-ink-2">{t.notCouncils}</p>
      </PageHeader>
      <Section id="read" title={t.readTitle.replace("{n}", n(read.length))} className="border-t border-rule">
        <table className="data-table data-table-stack data-table-stack-across" style={{ "--across": 3 } as React.CSSProperties}>
          <thead>
            <tr>
              <th scope="col">{t.columns.name}</th>
              <th scope="col">{t.columns.next}</th>
              <th scope="col">{t.columns.last}</th>
              <th scope="col" className="num">
                {t.columns.meetings}
              </th>
            </tr>
          </thead>
          <tbody>
            {read.map((a) => {
              const h = held?.[a.id];
              const none = held ? t.none : t.unknown;
              return (
                <tr key={a.id}>
                  <th scope="row">
                    <Link href={href(locale, `/authorities/${a.id}`)}>{a.name}</Link>
                  </th>
                  <td data-label={t.columns.next}>{h?.next ? formatDate(locale, h.next) : held ? t.noNext : t.unknown}</td>
                  <td data-label={t.columns.last}>{h?.last ? formatDate(locale, h.last) : none}</td>
                  <td data-label={t.columns.meetings} className="num">
                    {h?.meetings ? n(h.meetings) : none}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </Section>
      {missing.length ? (
        <details id="missing" className="border-t border-rule">
          <summary className="cursor-pointer py-4 font-semibold">{t.missingTitle.replace("{n}", n(missing.length))}</summary>
          <p className="mb-4 measure-62 text-ink-2">{t.missingLede}</p>
          <ul className="rows measure-72">
            {missing.map((a) => (
              <li key={a.id} className="py-3">
                <p className="font-semibold">{a.site ? <a href={a.site}>{a.name}</a> : a.name}</p>
              </li>
            ))}
          </ul>
        </details>
      ) : null}
    </div>
  );
}
