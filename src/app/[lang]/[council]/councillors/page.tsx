import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Link from "next/link";
import { sharesSiteWith } from "@data/curated/shared-sites";
import { NoRecords, noRecordsLede } from "@/components/no-records";
import { PageHeader, Section } from "@/components/page-header";
import { listCouncillors, type CouncillorRow } from "@/data/council";
import { href, type Locale } from "@/i18n/config";
import { formatNumber } from "@/i18n/format";
import { councilMessages } from "@/i18n/messages/council";
import { pickText } from "@/i18n/pick";
import { getLocale } from "@/i18n/server";
import { councilConfig, councilInText, councilName, inAreas, liveCouncil } from "@/lib/councils";
import { pageMetadata } from "@/lib/metadata";
import { partyColour, partyName } from "@/lib/parties";
import { councilFrom } from "@/lib/route";

type Params = Promise<{ council: string }>;

/** A councillor now. An elected mayor is listed apart: the whole area chose them, and they hold no ward's seat. */
const serving = (p: CouncillorRow) => p.current && !p.mayor;

export async function generateMetadata({ params }: PageProps<"/[lang]/[council]/councillors">): Promise<Metadata> {
  const locale = await getLocale();
  const c = liveCouncil((await params).council);
  if (!c) notFound();
  const t = councilMessages[locale].councillors;
  const about = (await listCouncillors(c.id)).some(serving) ? inAreas(c.id, t.about).replace("{name}", councilInText(locale, c)) : noRecordsLede(locale, c, "councillors");
  return pageMetadata({ locale, path: `/${c.id}/councillors`, title: `${t.title}: ${councilName(locale, c)}`, description: about });
}

export default async function CouncillorsPage({ params }: PageProps<"/[lang]/[council]/councillors">) {
  const locale = await getLocale();
  return (
    <div className="container-page">
      <Body locale={locale} params={params} />
    </div>
  );
}

async function Body({ locale, params }: { locale: Locale; params: Params }) {
  const c = await councilFrom(params);
  const t = councilMessages[locale].councillors;
  const all = await listCouncillors(c.id);
  const mayors = all.filter((p) => p.current && p.mayor);
  const current = all.filter(serving);
  const former = all.filter((p) => !p.current && !p.electedTo);
  const neighbours = sharesSiteWith(c.id)
    .map((id) => ({ id, name: councilInText(locale, councilConfig(id)!), people: all.filter((p) => p.electedTo === id) }))
    .filter((n) => n.people.length);
  const wards = new Map<string, { name: { text: string; lang?: Locale }; people: CouncillorRow[] }>();
  for (const p of current) {
    const key = p.wardSlug ?? "";
    const w = wards.get(key) ?? { name: key ? pickText(locale, p.wardEn, p.wardCy) : { text: inAreas(c.id, t.noWard) }, people: [] };
    w.people.push(p);
    wards.set(key, w);
  }
  return (
    <>
      <PageHeader
        title={t.title}
        lede={
          current.length
            ? inAreas(c.id, t.lede).replace("{count}", formatNumber(locale, current.length)).replace("{name}", councilInText(locale, c))
            : noRecordsLede(locale, c, "councillors")
        }
      />
      {mayors.length ? (
        <Section id="mayor" title={t.mayor} className="border-t border-rule">
          <p className="-mt-1 mb-3 measure-62 text-small text-ink-2">{t.mayorNote}</p>
          <People locale={locale} councilId={c.id} people={mayors} />
        </Section>
      ) : null}
      {current.length ? (
        <Section id="wards" title={inAreas(c.id, t.byWard)} className="border-t border-rule">
          <div className="grid gap-x-10 gap-y-6 sm:grid-cols-2 lg:grid-cols-3">
            {[...wards].map(([slug, w]) => (
              <div key={slug}>
                <h3 className="font-sans text-small font-semibold">
                  {slug ? (
                    <Link href={href(locale, `/${c.id}/wards/${slug}`)} lang={w.name.lang}>
                      {w.name.text}
                    </Link>
                  ) : (
                    w.name.text
                  )}
                </h3>
                <People locale={locale} councilId={c.id} people={w.people} />
              </div>
            ))}
          </div>
        </Section>
      ) : (
        <NoRecords locale={locale} council={c} page="councillors" />
      )}
      {former.length ? (
        <Section id="former" title={t.former} className="border-t border-rule">
          <People locale={locale} councilId={c.id} people={former} columns />
        </Section>
      ) : null}
      {neighbours.map((n) => (
        <Section key={n.id} id={n.id} title={t.neighbour.replace("{name}", n.name)} className="border-t border-rule">
          <p className="-mt-1 mb-3 measure-62 text-small text-ink-2">
            {t.neighbourNote.replace("{theirs}", n.name).replace("{name}", councilInText(locale, c))}
          </p>
          <People locale={locale} councilId={n.id} people={n.people} columns />
        </Section>
      ))}
    </>
  );
}

function People({ locale, councilId, people, columns = false }: { locale: Locale; councilId: string; people: CouncillorRow[]; columns?: boolean }) {
  return (
    <ul className={`mt-1 space-y-1 text-small ${columns ? "grid gap-x-10 sm:grid-cols-2 lg:grid-cols-3" : ""}`}>
      {people.map((p) => (
        <li key={p.id} className="flex items-start gap-2">
          <span aria-hidden="true" className="mt-1.5 inline-block h-2.5 w-2.5 shrink-0 rounded-full" style={{ background: partyColour(p.partyId, p.partyLabel) }} />
          <span>
            <Link href={href(locale, `/${councilId}/councillors/${p.id}`)}>{p.name}</Link>
            <span className="text-ink-2">, {partyName(locale, p.partyId, p.partyLabel)}</span>
          </span>
        </li>
      ))}
    </ul>
  );
}
