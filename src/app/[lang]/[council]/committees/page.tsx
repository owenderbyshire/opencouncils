import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { committeeName } from "@/lib/committees";
import { KindGuideLink, kindNote } from "@/components/take-part";
import Link from "next/link";
import { NoRecords, noRecordsLede } from "@/components/no-records";
import { PageHeader, Section } from "@/components/page-header";
import { listCommittees } from "@/data/council";
import { href, type Locale } from "@/i18n/config";
import { formatDate, formatNumber } from "@/i18n/format";
import { councilMessages } from "@/i18n/messages/council";
import { getLocale } from "@/i18n/server";
import { councilInText, councilName, liveCouncil, type CouncilConfig } from "@/lib/councils";
import { shownKind, shownKinds } from "@/lib/main-committees";
import { pageMetadata } from "@/lib/metadata";
import { councilFrom } from "@/lib/route";

type Params = Promise<{ council: string }>;

export async function generateMetadata({ params }: PageProps<"/[lang]/[council]/committees">): Promise<Metadata> {
  const locale = await getLocale();
  const c = liveCouncil((await params).council);
  if (!c) notFound();
  const t = councilMessages[locale].committees;
  return pageMetadata({ locale, path: `/${c.id}/committees`, title: `${t.title}: ${councilName(locale, c)}`, description: await committeesLede(locale, c) });
}

async function committeesLede(locale: Locale, c: CouncilConfig): Promise<string> {
  if (!(await listCommittees(c.id)).length) return noRecordsLede(locale, c, "committees");
  return councilMessages[locale].committees.lede.replace("{name}", councilInText(locale, c));
}

export default async function CommitteesPage({ params }: PageProps<"/[lang]/[council]/committees">) {
  const locale = await getLocale();
  return (
    <div className="container-page">
      <Header locale={locale} params={params} />
      <Groups locale={locale} params={params} />
    </div>
  );
}

async function Header({ locale, params }: { locale: Locale; params: Params }) {
  const c = await councilFrom(params);
  return <PageHeader title={councilMessages[locale].committees.title} lede={await committeesLede(locale, c)} />;
}

async function Groups({ locale, params }: { locale: Locale; params: Params }) {
  const c = await councilFrom(params);
  const t = councilMessages[locale];
  const all = await listCommittees(c.id);
  if (!all.length) return <NoRecords locale={locale} council={c} page="committees" />;
  return (
    <>
      {shownKinds(c.id, true).map((kind) => {
        const list = all.filter((x) => shownKind(c.id, x.kind, x.nameEn) === kind);
        if (!list.length) return null;
        const when = kind === "papers" ? t.committees.outside : t.committees;
        return (
          <Section key={kind} id={kind} title={t.kinds[kind]} className="border-t border-rule">
            <p className="-mt-1 mb-4 measure-62 text-small text-ink-2">
              {kindNote(locale, c.id, kind)} <KindGuideLink locale={locale} kind={kind} />
            </p>
            <ul className="rows">
              {list.map((x) => {
                const name = committeeName(locale, x.nameEn, x.nameCy);
                const about = [
                  x.members ? (x.members === 1 ? t.committees.membersOne : t.committees.members.replace("{n}", formatNumber(locale, x.members))) : "",
                  x.nextMeeting
                    ? when.next.replace("{date}", formatDate(locale, x.nextMeeting, "short"))
                    : x.lastMeeting
                      ? when.last.replace("{date}", formatDate(locale, x.lastMeeting, "short"))
                      : "",
                ]
                  .filter(Boolean)
                  .join(", ");
                return (
                  <li key={x.id} className="grid gap-x-6 py-3 sm:grid-cols-[1fr_auto]">
                    <Link href={href(locale, `/${c.id}/committees/${x.id}`)} lang={name.lang}>
                      {name.text}
                    </Link>
                    <span className="text-small text-ink-2">{about.charAt(0).toUpperCase() + about.slice(1)}</span>
                  </li>
                );
              })}
            </ul>
          </Section>
        );
      })}
    </>
  );
}
