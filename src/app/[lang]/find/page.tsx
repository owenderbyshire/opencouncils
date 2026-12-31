import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CouncillorsArt } from "@/components/illustrations";
import { NextElection } from "@/components/next-election";
import { PageHeader } from "@/components/page-header";
import { PostcodeForm } from "@/components/postcode-form";
import { OtherServices } from "@/components/take-part";
import { BlockSkeleton } from "@/components/skeleton";
import { NoLongerRead } from "@/components/no-longer-read";
import { getWard } from "@/data/council";
import { electionDay } from "@/data/election-day";
import { lookupPostcodeUk, normalisePostcode, type PostcodeCouncil } from "@/data/postcode";
import { today } from "@/data/today";
import { href, type Locale } from "@/i18n/config";
import { formatDate } from "@/i18n/format";
import { common } from "@/i18n/messages/common";
import { councilMessages } from "@/i18n/messages/council";
import { electionDayMessages } from "@/i18n/messages/election-day";
import { ukMessages } from "@/i18n/messages/uk";
import { pickText } from "@/i18n/pick";
import { Rich } from "@/i18n/rich";
import { getLocale } from "@/i18n/server";
import { inAreas, inText, liveCouncil } from "@/lib/councils";
import type { Unfiltered } from "@/lib/lists";
import { pageMetadata } from "@/lib/metadata";
import { param, type SearchParams } from "@/lib/params";
import { partyColour, partyName } from "@/lib/parties";
import { inNorthernIreland } from "@/lib/postcode-data";
import { councilPath, councilsIn, registerEntry } from "@/lib/register";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const t = ukMessages[locale].find;
  return pageMetadata({ locale, path: "/find", title: t.title, description: t.lede });
}

export default async function FindPage({ searchParams, unfiltered }: PageProps<"/[lang]/find"> & Unfiltered) {
  const locale = await getLocale();
  const t = ukMessages[locale].find;
  return (
    <div className="container-page">
      <PageHeader title={t.title} lede={t.lede} kicker={<CouncillorsArt size={48} className="text-ink" />} />
      {unfiltered ? (
        <Result locale={locale} />
      ) : (
        <Suspense fallback={<BlockSkeleton lines={6} label={common[locale].words.loading} />}>
          <Result locale={locale} searchParams={searchParams} />
        </Suspense>
      )}
    </div>
  );
}

async function Result({ locale, searchParams }: { locale: Locale; searchParams?: Promise<SearchParams> }) {
  const t = ukMessages[locale].find;
  const raw = searchParams ? (param(await searchParams, "postcode") ?? "") : "";
  const form = (
    <div className="border-t border-rule pt-6">
      <PostcodeForm locale={locale} value={raw} placeholder={t.placeholder} />
    </div>
  );
  if (!raw) return form;
  const postcode = normalisePostcode(raw);
  const status = (text: string) => (
    <>
      {form}
      <p className="mt-4 text-ink-2" role="status">
        {text}
      </p>
    </>
  );
  const chosen = (
    <>
      {form}
      <NorthernIreland locale={locale} />
      <OtherServices locale={locale} postcode={postcode ?? undefined} />
    </>
  );
  if (!postcode) return inNorthernIreland(raw) ? chosen : status(t.notFound);
  const r = await lookupPostcodeUk(postcode);
  if (!r.ok && r.reason === "northernIreland") return chosen;
  if (!r.ok) return status(r.reason === "unavailable" ? t.unavailable : r.reason === "noCouncil" ? t.noCouncil : t.notFound);

  return (
    <>
      {form}
      <div className="mt-8 max-w-[48rem]" role="status">
        {r.councils.length > 1 && <p className="mb-6 text-read">{t.twoTier.replace("{postcode}", postcode)}</p>}
        {r.councils.map((c) => (
          <CouncilBlock key={c.councilId} locale={locale} postcode={postcode} c={c} />
        ))}
        <p className="mt-6 measure-62 text-meta text-ink-2">
          <Rich text={t.source} links={{ pcio: "https://postcodes.io", ogl: common[locale].footer.licenceUrl }} />
        </p>
      </div>
      <OtherServices locale={locale} postcode={postcode} />
    </>
  );
}

/** Northern Ireland's councils to choose from, since its postcodes can't be looked up. */
async function NorthernIreland({ locale }: { locale: Locale }) {
  const t = ukMessages[locale].find;
  const councils = councilsIn("Northern Ireland");
  const [day, now] = await Promise.all([electionDay(), today()]);
  const votes = day && day.date > now && councils.every((c) => day.councils[c.id]);
  return (
    <div className="mt-8 max-w-[48rem]">
      <p className="text-read" role="status">
        {t.northernIreland}
      </p>
      <ul className="mt-4 grid gap-x-8 gap-y-2 sm:grid-cols-2">
        {councils.map((c) => (
          <li key={c.id}>
            <Link href={href(locale, councilPath(c.id))} className="font-semibold">
              {c.name}
            </Link>
          </li>
        ))}
      </ul>
      {votes ? (
        <p className="mt-4 text-small text-ink-2">
          {t.northernIrelandVotes.replace("{n}", String(councils.length)).replace("{day}", formatDate(locale, day.date, "weekday"))}{" "}
          <Link href={href(locale, "/elections")}>{electionDayMessages[locale].councilLink}</Link>
        </p>
      ) : null}
      <p className="mt-2 text-small text-ink-2">
        <Rich text={t.northernIrelandUnsure} links={{ nisra: "https://explore.nisra.gov.uk/postcode-search/" }} />
      </p>
    </div>
  );
}

async function CouncilBlock({ locale, postcode, c }: { locale: Locale; postcode: string; c: PostcodeCouncil }) {
  const t = ukMessages[locale].find;
  const entry = registerEntry(c.councilId);
  const council = entry?.name ?? c.councilId;
  const live = liveCouncil(c.councilId);
  const ward = live && c.wardSlug ? await getWard(c.councilId, c.wardSlug) : null;
  const wardName = ward ? pickText(locale, ward.nameEn, ward.nameCy).text : null;
  const [before, after] = t.inWard.replace("{postcode}", postcode).replace("{council}", council).split("{ward}");
  return (
    <section className="border-t border-rule py-6" aria-label={council}>
      <p className="text-read">
        {ward ? (
          <>
            {before}
            <Link href={href(locale, `/${c.councilId}/wards/${ward.slug}`)}>{wardName}</Link>
            {after}
          </>
        ) : (
          t.inCouncil.replace("{postcode}", postcode).replace("{council}", inText(council))
        )}
      </p>
      <NextElection locale={locale} councilId={c.councilId} ward={ward?.nameEn ?? c.onsWard ?? undefined} nameIt={!ward} evenIfNot />
      {ward && ward.councillors.length > 0 ? (
        <>
          <h2 className="mt-5 text-h4">{t.yourCouncillors.replace("{council}", inText(council))}</h2>
          <ul className="rows mt-2">
            {ward.councillors.map((p) => (
              <li key={p.id} className="flex items-start gap-3 py-3">
                <span aria-hidden="true" className="mt-2 inline-block h-3 w-3 shrink-0 rounded-full" style={{ background: partyColour(p.partyId, p.partyLabel) }} />
                <span>
                  <Link href={href(locale, `/${c.councilId}/councillors/${p.id}`)} className="font-semibold">
                    {p.name}
                  </Link>
                  <span className="block text-small text-ink-2">{partyName(locale, p.partyId, p.partyLabel)}</span>
                </span>
              </li>
            ))}
          </ul>
        </>
      ) : live && c.held ? (
        <p className="mt-3 text-ink-2">
          {ward ? `${inAreas(c.councilId, councilMessages[locale].ward.empty)} ` : c.onsWard ? `${t.wardUnmatched.replace("{ward}", c.onsWard)} ` : ""}
          <Link href={href(locale, `/${c.councilId}/councillors`)}>{councilMessages[locale].ward.all.replace("{name}", inText(council))}</Link>
        </p>
      ) : (
        <p className="mt-3 text-ink-2">{t.notLive.replace("{council}", inText(council))}</p>
      )}
      {live ? <NoLongerRead locale={locale} council={live} /> : null}
      <p className="mt-3">
        <Link href={href(locale, councilPath(c.councilId))} className="font-semibold">
          {t.councilPage.replace("{council}", inText(council))}
        </Link>
      </p>
    </section>
  );
}
