import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { CouncillorsArt } from "@/components/illustrations";
import { NameForm } from "@/components/name-form";
import { NearLink } from "@/components/near-link";
import { NextElection } from "@/components/next-election";
import { PageHeader } from "@/components/page-header";
import { queryString } from "@/components/pagination";
import { PostcodeForm } from "@/components/postcode-form";
import { OtherServices } from "@/components/take-part";
import { BlockSkeleton } from "@/components/skeleton";
import { LastRead } from "@/components/last-read";
import { getWard } from "@/data/council";
import { electionDay } from "@/data/election-day";
import { findNamed } from "@/data/names";
import { lookupPostcodeUk, normalisePostcode, type PostcodeCouncil } from "@/data/postcode";
import { today } from "@/data/today";
import { href, type Locale } from "@/i18n/config";
import { formatDate, formatList, formatNumber } from "@/i18n/format";
import { common } from "@/i18n/messages/common";
import { councilMessages } from "@/i18n/messages/council";
import { electionDayMessages } from "@/i18n/messages/election-day";
import { ukMessages } from "@/i18n/messages/uk";
import { pickText } from "@/i18n/pick";
import { Rich } from "@/i18n/rich";
import { getLocale } from "@/i18n/server";
import { councilsNamed } from "@/lib/council-address";
import { inAreas, inText, liveCouncil } from "@/lib/councils";
import type { Unfiltered } from "@/lib/lists";
import { pageMetadata } from "@/lib/metadata";
import { param, searchText, type SearchParams } from "@/lib/params";
import { partyColour, partyName } from "@/lib/parties";
import { inNorthernIreland } from "@/lib/postcode-data";
import { councilPath, councilsIn, registerEntry } from "@/lib/register";
import { typedName } from "@/lib/typed-name";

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
  const sp = searchParams ? await searchParams : {};
  // Each box takes what was meant for the other: a postcode has a digit in it, and a name hardly ever does.
  const asPostcode = searchText(param(sp, "postcode"), 80);
  const asName = searchText(param(sp, "name"), 80);
  const isName = asPostcode ? !/\d/.test(asPostcode) : !normalisePostcode(asName);
  const raw = isName ? "" : asPostcode || asName;
  const name = isName ? asPostcode || asName : "";
  const form = (
    <div className="flex flex-wrap gap-x-12 gap-y-6 border-t border-rule pt-6">
      <PostcodeForm locale={locale} value={raw} placeholder={t.placeholder} />
      <NameForm locale={locale} value={name} />
    </div>
  );
  if (name)
    return (
      <>
        {form}
        <ByName locale={locale} name={name} council={liveCouncil(param(sp, "council") ?? "")?.id} />
      </>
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

/** How many councillors and wards of one name a page lists. */
const MOST_NAMED = 100;

/** The councillors and wards that go by a name, in one council or all of them. */
async function ByName({ locale, name, council }: { locale: Locale; name: string; council?: string }) {
  const t = ukMessages[locale].find;
  const found = typedName(name).length ? await findNamed(name, council) : null;
  const unread = typedName(name).length > 0 && !found;
  const councils = council ? [] : councilsNamed(name);
  const councillors = found?.councillors ?? [];
  const wards = found?.wards ?? [];
  const place = (id: string) => registerEntry(id)?.short ?? id;
  // What a reader typed never goes through Rich, which would make a link of "[words](https://address)".
  const said = (one: string, inCouncil: string) => (council ? inCouncil.replace("{council}", place(council)) : one).replace("{name}", () => `“${name}”`);
  const elsewhere = <Rich text={council ? t.everyCouncil : t.notEvery} links={{ councils: href(locale, "/councils"), all: `${href(locale, "/find")}${queryString({ name })}` }} />;
  if (!councils.length && !councillors.length && !wards.length)
    return (
      <p className="mt-6 measure-62 text-ink-2" role="status">
        {!typedName(name).length ? (
          t.notName
        ) : !found ? (
          t.noAnswer
        ) : (
          <>
            {said(t.noName, t.noNameIn)} {elsewhere}
          </>
        )}
      </p>
    );
  const count = (n: number, one: string, many: string) => (n ? [n === 1 ? one : many.replace("{n}", formatNumber(locale, n))] : []);
  const list = formatList(locale, [...count(councils.length, t.oneCouncil, t.manyCouncils), ...count(councillors.length, t.oneCouncillor, t.manyCouncillors), ...count(wards.length, t.oneWard, t.manyWards)]);
  const first = (n: number) => (n > MOST_NAMED ? <p className="mt-1 measure-62 text-small text-ink-2">{t.firstOf.replace("{n}", formatNumber(locale, MOST_NAMED))}</p> : null);
  return (
    <div className="mt-6 max-w-[48rem]">
      <p className="text-ink-2" role="status">
        {said(t.withName.replace("{found}", list), t.withNameIn.replace("{found}", list))} {council ? elsewhere : null}
      </p>
      {/* A council needs no reading: its name is found even when the councillors and wards can't be read. */}
      {unread ? <p className="mt-1 measure-62 text-ink-2">{t.namesUnread}</p> : null}
      {councils.length ? (
        <section className="mt-6">
          <h2 className="text-h4">
            {t.councils}
          </h2>
          <ul className="rows mt-2">
            {councils.map((c) => (
              <li key={c.id} className="py-3">
                <Link href={href(locale, councilPath(c.id))} className="font-semibold">
                  {c.name}
                </Link>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {councillors.length ? (
        <section className="mt-6">
          <h2 className="text-h4">
            {t.councillors}
          </h2>
          {first(councillors.length)}
          <ul className="rows mt-2">
            {councillors.slice(0, MOST_NAMED).map((p) => (
              <li key={`${p.councilId}-${p.id}`} className="flex items-start gap-3 py-3">
                <span aria-hidden="true" className="mt-2 inline-block h-3 w-3 shrink-0 rounded-full" style={{ background: partyColour(p.partyId, p.partyLabel) }} />
                <span>
                  <NearLink href={href(locale, `/${p.councilId}/councillors/${p.id}`)} className="font-semibold">
                    {p.name}
                  </NearLink>
                  <span className="block text-small text-ink-2">
                    {[partyName(locale, p.partyId, p.partyLabel), p.mayor ? councilMessages[locale].councillors.mayor : pickText(locale, p.wardEn, p.wardCy).text, place(p.councilId)]
                      .filter(Boolean)
                      .join(", ")}
                  </span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      {wards.length ? (
        <section className="mt-8">
          <h2 className="text-h4">
            {t.wards}
          </h2>
          {first(wards.length)}
          <ul className="rows mt-2">
            {wards.slice(0, MOST_NAMED).map((w) => (
              <li key={`${w.councilId}-${w.slug}`} className="py-3">
                <NearLink href={href(locale, `/${w.councilId}/wards/${w.slug}`)} className="font-semibold">
                  {pickText(locale, w.nameEn, w.nameCy).text}
                </NearLink>
                <span className="block text-small text-ink-2">{place(w.councilId)}</span>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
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
      {live ? <LastRead locale={locale} council={live} /> : null}
      <p className="mt-3">
        <Link href={href(locale, councilPath(c.councilId))} className="font-semibold">
          {t.councilPage.replace("{council}", inText(council))}
        </Link>
      </p>
    </section>
  );
}
