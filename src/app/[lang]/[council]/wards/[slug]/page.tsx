import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { NextElection } from "@/components/next-election";
import { PageHeader } from "@/components/page-header";
import { Phone } from "@/components/phone";
import { BlockSkeleton } from "@/components/skeleton";
import { WardFactsView } from "@/components/ward-facts";
import { getWard } from "@/data/council";
import { wardFacts } from "@/data/wards";
import { href, type Locale } from "@/i18n/config";
import { formatDate } from "@/i18n/format";
import { common } from "@/i18n/messages/common";
import { councilMessages } from "@/i18n/messages/council";
import { wardFactsMessages } from "@/i18n/messages/ward-facts";
import { pickText } from "@/i18n/pick";
import { getLocale } from "@/i18n/server";
import { softMutate } from "@/i18n/welsh";
import { councilInText, councilName, hasDivisions, inAreas, liveCouncil, type CouncilConfig } from "@/lib/councils";
import { pageMetadata } from "@/lib/metadata";
import { partyColour, partyName } from "@/lib/parties";
import { councilFrom } from "@/lib/route";
import type { WardFacts } from "@/lib/ward-facts";
import { officialLetters } from "@/lib/ward-names";

type Params = Promise<{ council: string; slug: string }>;

const isSlug = (s: string) => /^[a-z0-9-]{1,80}$/.test(s);

/** "Brownswood ward", and "Old Malden Ward" as it is: some councils write the word as part of the name. */
const wardTitle = (locale: Locale, councilId: string, ward: string) =>
  /\b(?:ward|division)\b/i.test(ward) ? ward : inAreas(councilId, councilMessages[locale].ward.title).replace("{ward}", ward);

// No generateStaticParams: with it, every ward page anyone opens is saved as its own copy, and Vercel
// bills each save (AGENTS.md, Conventions). tests/page-copies.test.ts holds this line.

export async function generateMetadata({ params }: PageProps<"/[lang]/[council]/wards/[slug]">): Promise<Metadata> {
  const locale = await getLocale();
  const { council, slug } = await params;
  const c = liveCouncil(council);
  const w = c && isSlug(slug) ? await getWard(c.id, slug) : null;
  if (!c || !w) notFound();
  const ward = pickText(locale, w.nameEn, w.nameCy).text;
  return pageMetadata({
    locale,
    path: `/${c.id}/wards/${w.slug}`,
    title: `${wardTitle(locale, c.id, ward)}, ${councilName(locale, c)}`,
    description: wardAbout(locale, c, ward, (await wardFacts(c.id))[officialLetters(c.id, w.nameEn)]),
  });
}

/** "The councillors who represent Hill on Made-up Council." */
function wardLede(locale: Locale, c: CouncilConfig, ward: string): string {
  // "ar Gyngor Caerdydd": the council's name takes a soft mutation after "ar".
  const council = locale === "cy" ? softMutate(councilName(locale, c)) : councilInText(locale, c);
  return councilMessages[locale].ward.lede.replace("{ward}", ward).replace("{name}", council);
}

/** What a search result says of the page: only what is on it. */
function wardAbout(locale: Locale, c: CouncilConfig, ward: string, facts: WardFacts | undefined): string {
  const t = wardFactsMessages[locale];
  const line = facts?.last ? (facts.census ? t.aboutVote : t.aboutVoteOnly) : facts?.census ? t.aboutCensus : null;
  if (!line) return wardLede(locale, c, ward);
  return line
    .replace("{date}", facts?.last ? formatDate(locale, facts.last.date, "long") : "")
    .replace("{name}", councilInText(locale, c))
    .replace("{ward}", ward);
}

export default async function WardPage({ params }: PageProps<"/[lang]/[council]/wards/[slug]">) {
  const locale = await getLocale();
  return (
    <div className="container-page">
      <Suspense fallback={<BlockSkeleton lines={6} label={common[locale].words.loading} />}>
        <Ward locale={locale} params={params} />
      </Suspense>
    </div>
  );
}

async function Ward({ locale, params }: { locale: Locale; params: Params }) {
  const c = await councilFrom(params);
  const { slug } = await params;
  if (!isSlug(slug)) notFound();
  const [w, facts] = await Promise.all([getWard(c.id, slug), wardFacts(c.id)]);
  if (!w) notFound();
  const here = facts[officialLetters(c.id, w.nameEn)];
  const t = councilMessages[locale].ward;
  const ward = pickText(locale, w.nameEn, w.nameCy);
  return (
    <>
      <PageHeader
        title={<span lang={ward.lang}>{wardTitle(locale, c.id, ward.text)}</span>}
        lede={wardLede(locale, c, ward.text)}
      >
        {w.councillors.length ? null : <p className="text-small text-ink-2">{inAreas(c.id, t.empty)}</p>}
        {hasDivisions(c.id) ? <p className="measure-62 text-small text-ink-2">{t.divisions}</p> : null}
        <NextElection locale={locale} councilId={c.id} ward={w.nameEn} />
      </PageHeader>
      {w.councillors.length ? (
        <ul className="rows max-w-[48rem] border-t border-rule">
          {w.councillors.map((p) => (
            <li key={p.id} className="flex items-start gap-3 py-4">
              <span aria-hidden="true" className="mt-2 inline-block h-3 w-3 shrink-0 rounded-full" style={{ background: partyColour(p.partyId, p.partyLabel) }} />
              <span className="min-w-0">
                <Link href={href(locale, `/${c.id}/councillors/${p.id}`)} className="font-semibold">
                  {p.name}
                </Link>
                <span className="block text-small text-ink-2">{partyName(locale, p.partyId, p.partyLabel)}</span>
                {p.keyPosts.length ? (
                  <span className="block text-small text-ink-2" lang={locale === "cy" ? "en" : undefined}>
                    {p.keyPosts.join("; ")}
                  </span>
                ) : null}
                {p.email ? (
                  <a href={`mailto:${p.email}`} className="mt-1 block text-small break-words">
                    {p.email}
                  </a>
                ) : null}
                {p.phone ? <Phone text={p.phone} className="mt-1 block text-small" /> : null}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      <p className="mt-5 text-small">
        <Link href={href(locale, `/${c.id}/councillors`)}>{t.all.replace("{name}", councilInText(locale, c))}</Link>
      </p>
      {here ? <WardFactsView locale={locale} c={c} facts={here} /> : null}
    </>
  );
}
