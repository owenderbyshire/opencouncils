import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { CouncilTax } from "@/components/council-tax";
import { NextElection } from "@/components/next-election";
import { Ombudsman } from "@/components/ombudsman";
import { PlanningPermission } from "@/components/planning-permission";
import { Regulators } from "@/components/regulators";
import { PageHeader, Section } from "@/components/page-header";
import { ClimateAndFoi, PartyBalance } from "@/components/outside";
import { ReorgLine } from "@/components/reorg-line";
import { href, type Locale } from "@/i18n/config";
import { formatDate, formatList, formatNumber } from "@/i18n/format";
import { ukMessages } from "@/i18n/messages/uk";
import { Rich } from "@/i18n/rich";
import { getLocale } from "@/i18n/server";
import { inText, liveCouncil } from "@/lib/councils";
import { edauUkArea } from "@/lib/edau-uk";
import { pageMetadata } from "@/lib/metadata";
import { atLeastOne } from "@/lib/params";
import { atStart } from "@/lib/parties";
import { REGISTER, combinedAuthorityOf, councilPath, kindLines, registerEntry, standingOf, ownRecords, type RegisterEntry } from "@/lib/register";
import { platformOf } from "@data/curated/councils";

/** Register pages for councils without full pages, current and past. */
function shown(c: RegisterEntry | undefined): c is RegisterEntry {
  return Boolean(c && c.kind !== "combined");
}

/** "District council in England.", or "Former district council in England." for one that has gone. */
function kindOf(locale: Locale, c: RegisterEntry): string {
  const t = ukMessages[locale];
  const s = standingOf(c);
  const kind = t.kindOne[c.kind];
  const lede = s.is === "coming" ? t.council.registerLedeComing.replace("{date}", formatDate(locale, s.from)) : s.is === "gone" ? t.council.registerLedeGone : t.council.registerLede;
  return lede.replace("{type}", s.is === "current" ? kind : kind.charAt(0).toLowerCase() + kind.slice(1)).replace("{nation}", c.nation);
}

/** What the page has to say first: that the council has gone or is still to take over, or that we don't read its records. */
function standingLine(locale: Locale, c: RegisterEntry): string {
  const t = ukMessages[locale].council;
  const s = standingOf(c);
  if (s.is === "coming") return [t.coming.replace("{date}", formatDate(locale, s.from)), s.elected ? t.comingElected.replace("{date}", formatDate(locale, s.elected)) : ""].filter(Boolean).join(" ");
  if (s.is === "gone") {
    const names = formatList(locale, s.to.map((x) => inText(x.name)));
    return (names ? t.gone.replace("{names}", atStart(names)) : t.goneNorthernIreland).replace("{date}", formatDate(locale, s.on));
  }
  return t.notYet;
}

export async function generateStaticParams() {
  return atLeastOne(
    REGISTER.filter((c) => shown(c) && (c.current || c.shadow) && !liveCouncil(c.id)).slice(0, 20).map((c) => ({ id: c.id })),
    { id: "woking" },
  );
}

export async function generateMetadata({ params }: PageProps<"/[lang]/councils/[id]">): Promise<Metadata> {
  const locale = await getLocale();
  const { id } = await params;
  const c = registerEntry(id);
  if (!shown(c)) notFound();
  return pageMetadata({ locale, path: `/councils/${id}`, title: c.name, description: `${kindOf(locale, c)} ${c.current ? ukMessages[locale].council.registerAbout : standingLine(locale, c)}` });
}

export default async function RegisterPage({ params }: PageProps<"/[lang]/councils/[id]">) {
  const locale = await getLocale();
  return (
    <div className="container-page">
      <Body locale={locale} params={params} />
    </div>
  );
}

async function Body({ locale, params }: { locale: Locale; params: Promise<{ id: string }> }) {
  const { id } = await params;
  const c = registerEntry(id);
  if (!shown(c)) notFound();
  // Councils with full pages live at /<id>.
  if (liveCouncil(id)) redirect(href(locale, `/${id}`));
  const t = ukMessages[locale].council;
  const p = platformOf(id);
  const own = c.current ? ownRecords(id) : null;
  const name = (cid: string) => registerEntry(cid)?.short ?? cid;
  const links = (ids: string[]) =>
    ids.map((x, i) => (
      <span key={x}>
        {i ? ", " : ""}
        <Link href={href(locale, councilPath(x))}>{name(x)}</Link>
      </span>
    ));
  const facts: Array<[string, React.ReactNode]> = [
    ...(c.gss ? [[t.gss, c.gss] as [string, React.ReactNode]] : []),
    ...(c.population ? [[t.population, formatNumber(locale, c.population)] as [string, React.ReactNode]] : []),
    ...(c.county ? [[t.county, links([c.county])] as [string, React.ReactNode]] : []),
    ...(c.current && combinedAuthorityOf(id) ? [[t.combined, combinedAuthorityOf(id)] as [string, React.ReactNode]] : []),
    // The day a council takes over, or its work passed to others, is in the line at the top.
    ...(c.current && c.startDate ? [[t.since, formatDate(locale, c.startDate)] as [string, React.ReactNode]] : []),
    ...(c.current && c.endDate ? [[t.ends, formatDate(locale, c.endDate)] as [string, React.ReactNode]] : []),
    ...(c.replacedBy.length ? [[t.replacedBy, links(c.replacedBy)] as [string, React.ReactNode]] : []),
    ...(c.replaces?.length ? [[t.replaces, links(c.replaces)] as [string, React.ReactNode]] : []),
    ...(p?.website ? [[t.website, <a key="w" href={p.website} rel="noopener">{new URL(p.website).hostname}</a>] as [string, React.ReactNode]] : []),
    ...(c.current && edauUkArea(id, c.kind) ? [[t.edauUk, <a key="e" href={edauUkArea(id, c.kind)!} rel="noopener">{t.edauUkLink}</a>] as [string, React.ReactNode]] : []),
    ...(p?.base ? [[t.records, <a key="r" href={p.base} rel="noopener">{new URL(p.base).hostname}</a>] as [string, React.ReactNode]] : []),
  ];
  return (
    <>
      <PageHeader title={c.name} lede={kindOf(locale, c)} />
      {c.current || c.shadow ? <p className="mb-3 measure-62 text-body text-ink-2">{kindLines(ukMessages[locale], c.kind, c.nation)}</p> : null}
      <p className="measure-62 text-body text-ink-2">
        {standingLine(locale, c)} {own ? <Rich text={t.readThem[own.on]} links={{ site: own.site }} /> : null}
      </p>
      <NextElection locale={locale} councilId={id} />
      <ReorgLine locale={locale} councilId={id} />
      {/* The register gives nothing more on Northern Ireland's old councils. */}
      {facts.length ? (
        <Section title={t.facts}>
          <dl className="grid max-w-[44rem] gap-x-8 gap-y-3 text-small sm:grid-cols-[14rem_1fr] sm:gap-y-2">
            {facts.map(([k, v]) => (
              <div key={k} className="sm:contents">
                <dt className="text-ink-2">{k}</dt>
                <dd>{v}</dd>
              </div>
            ))}
          </dl>
        </Section>
      ) : null}
      {c.current && (
        <>
          <PartyBalance locale={locale} councilId={id} name={c.name} />
          <CouncilTax locale={locale} councilId={id} name={atStart(inText(c.name))} short={c.short} />
          <PlanningPermission locale={locale} councilId={id} />
          <Regulators locale={locale} councilId={id} />
          <Ombudsman locale={locale} councilId={id} name={inText(c.name)} />
          <ClimateAndFoi locale={locale} councilId={id} name={c.name} />
        </>
      )}
    </>
  );
}
