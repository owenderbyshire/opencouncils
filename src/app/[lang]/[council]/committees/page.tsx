import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { committeeName } from "@/lib/committees";
import { KindGuideLink, kindNote } from "@/components/take-part";
import Link from "next/link";
import { Suspense } from "react";
import { PageHeader, Section } from "@/components/page-header";
import { BlockSkeleton, ListSkeleton } from "@/components/skeleton";
import { listCommittees } from "@/data/council";
import { href, type Locale } from "@/i18n/config";
import { formatDate, formatNumber } from "@/i18n/format";
import { common } from "@/i18n/messages/common";
import { councilMessages } from "@/i18n/messages/council";
import { getLocale } from "@/i18n/server";
import { councilName, liveCouncil } from "@/lib/councils";
import { shownKind, shownKinds } from "@/lib/main-committees";
import { pageMetadata } from "@/lib/metadata";
import { councilFrom } from "@/lib/route";

type Params = Promise<{ council: string }>;

export async function generateMetadata({ params }: PageProps<"/[lang]/[council]/committees">): Promise<Metadata> {
  const locale = await getLocale();
  const c = liveCouncil((await params).council);
  if (!c) notFound();
  const t = councilMessages[locale].committees;
  const name = councilName(locale, c);
  return pageMetadata({ locale, path: `/${c.id}/committees`, title: `${t.title}: ${name}`, description: t.lede.replace("{name}", name) });
}

export default async function CommitteesPage({ params }: PageProps<"/[lang]/[council]/committees">) {
  const locale = await getLocale();
  const loading = common[locale].words.loading;
  return (
    <div className="container-page">
      <Suspense fallback={<BlockSkeleton lines={2} label={loading} />}>
        <Header locale={locale} params={params} />
      </Suspense>
      <Suspense fallback={<ListSkeleton label={loading} />}>
        <Groups locale={locale} params={params} />
      </Suspense>
    </div>
  );
}

async function Header({ locale, params }: { locale: Locale; params: Params }) {
  const c = await councilFrom(params);
  const t = councilMessages[locale].committees;
  return <PageHeader title={t.title} lede={t.lede.replace("{name}", councilName(locale, c))} />;
}

async function Groups({ locale, params }: { locale: Locale; params: Params }) {
  const c = await councilFrom(params);
  const t = councilMessages[locale];
  const all = await listCommittees(c.id);
  return (
    <>
      {shownKinds(c.id).map((kind) => {
        const list = all.filter((x) => shownKind(c.id, x.kind, x.nameEn) === kind);
        if (!list.length) return null;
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
                    ? t.committees.next.replace("{date}", formatDate(locale, x.nextMeeting, "short"))
                    : x.lastMeeting
                      ? t.committees.last.replace("{date}", formatDate(locale, x.lastMeeting, "short"))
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
