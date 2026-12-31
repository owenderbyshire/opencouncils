/**
 * England's 20 strategic authorities: the bodies that run transport, skills, housing and growth across several councils,
 * most of them led by a mayor. They aren't councils, so they are in no list or count of councils. Their records are in
 * tables of their own (the `authorities` part of the database), which no query about councils can reach.
 *
 * Every site was asked on 31 December 2026, directly and under our own name. Ask nothing of one that said no.
 */
import { councilConfig, type CouncilConfig } from "./councils";

/** A set of records: most authorities have one, London has two. Its id goes in the address of a meeting's page. */
export interface AuthoritySource {
  id: string;
  /** What this set is, where an authority has more than one. */
  label?: string;
  /** The body whose meetings take the authority's main decisions, by its committee's name. */
  main?: RegExp;
  /** It publishes its minutes as documents alone, so its page says that we link to them. */
  minutesAsDocuments?: boolean;
  /** The day its site turned our reader away, YYYY-MM-DD. Set it and nothing is asked of the site again: its pages stay, with what we hold, and say so. */
  saidNo?: string;
  /** `moderngov`: a data service of its own. `papers`: web pages and PDFs (pipeline/sources/authority-papers.ts). `council`: a council's site publishes its papers, and we copy what we already hold. */
  from:
    | { system: "moderngov"; base: string; /** Its reports are on its own site. Those on moderngov.co.uk sit behind a bot check, so they are linked to and never fetched. */ reports: boolean }
    | { system: "papers"; site: "tees-valley" | "hull-and-east-yorkshire"; page: string }
    | { system: "council"; council: string; committees: number[] };
}

export type WhyMissing = "bot-check" | "refused" | "council-refused";

export interface Authority {
  id: string;
  name: string;
  short: string;
  /** Its own website, for a reader to open, where we can't read its meetings. */
  site?: string;
  /** None where the site said no. */
  sources: AuthoritySource[];
  why?: WhyMissing;
}

const moderngov = (base: string, reports = false) => ({ system: "moderngov" as const, base, reports });

/** The day their sites were asked. */
export const AUTHORITIES_CHECKED = "2026-12-31";

export const AUTHORITIES: readonly Authority[] = [
  { id: "cambridgeshire-and-peterborough", name: "Cambridgeshire and Peterborough Combined Authority", short: "Cambridgeshire and Peterborough", site: "https://democracy.cambridgeshirepeterborough-ca.gov.uk", sources: [], why: "bot-check" },
  { id: "cheshire-and-warrington", name: "Cheshire and Warrington Combined Authority", short: "Cheshire and Warrington", site: "https://cheshireandwarrington-ca.gov.uk", sources: [], why: "council-refused" },
  { id: "cumbria", name: "Cumbria Combined Authority", short: "Cumbria", site: "https://www.cumbria-ca.gov.uk", sources: [], why: "refused" },
  { id: "devon-and-torbay", name: "Devon and Torbay Combined County Authority", short: "Devon and Torbay", site: "https://www.devonandtorbay-cca.gov.uk", sources: [], why: "refused" },
  { id: "east-midlands", name: "East Midlands Combined County Authority", short: "East Midlands", site: "https://www.eastmidlands-cca.gov.uk", sources: [], why: "bot-check" },
  {
    id: "greater-lincolnshire",
    name: "Greater Lincolnshire Combined County Authority",
    short: "Greater Lincolnshire",
    sources: [{ id: "greater-lincolnshire", main: /^Greater Lincolnshire Combined County Authority$/, from: moderngov("https://greaterlincolnshire.moderngov.co.uk") }],
  },
  {
    id: "greater-london",
    name: "Greater London Authority",
    short: "London",
    sources: [
      { id: "greater-london", label: "London Assembly", main: /^London Assembly \(/, from: moderngov("https://www.london.gov.uk/about-us/londonassembly/meetings") },
      { id: "greater-london-mayor", label: "The Mayor's boards", from: moderngov("https://www.london.gov.uk/moderngovmb") },
    ],
  },
  {
    id: "greater-manchester",
    name: "Greater Manchester Combined Authority",
    short: "Greater Manchester",
    sources: [{ id: "greater-manchester", minutesAsDocuments: true, main: /^Greater Manchester Combined Authority$/, from: moderngov("https://democracy.greatermanchester-ca.gov.uk", true) }],
  },
  {
    id: "hampshire-and-the-solent",
    name: "Hampshire and the Solent Combined County Authority",
    short: "Hampshire and the Solent",
    sources: [{ id: "hampshire-and-the-solent", main: /Authority Board$/, from: { system: "council", council: "southampton", committees: [850, 851, 852, 857] } }],
  },
  {
    id: "hull-and-east-yorkshire",
    name: "Hull and East Yorkshire Combined Authority",
    short: "Hull and East Yorkshire",
    sources: [{ id: "hull-and-east-yorkshire", main: /^Executive Board$/, from: { system: "papers", site: "hull-and-east-yorkshire", page: "https://www.hullandeastyorkshire.gov.uk/directory/1/meetings" } }],
  },
  {
    id: "lancashire",
    name: "Lancashire Combined County Authority",
    short: "Lancashire",
    // Not 1997, which the council calls a test.
    sources: [{ id: "lancashire", main: /^Lancashire Combined County Authority$/, from: { system: "council", council: "lancashire", committees: [1984, 1988, 1989, 1990, 1991, 1992, 1993, 2011, 2118, 2122] } }],
  },
  {
    id: "liverpool-city-region",
    name: "Liverpool City Region Combined Authority",
    short: "Liverpool City Region",
    sources: [{ id: "liverpool-city-region", main: /^Liverpool City Region Combined Authority$/, from: moderngov("https://liverpoolcityregion-ca.moderngov.co.uk") }],
  },
  {
    id: "north-east",
    name: "North East Combined Authority",
    short: "North East",
    sources: [{ id: "north-east", from: moderngov("https://northeast-ca.moderngov.co.uk") }],
  },
  { id: "south-yorkshire", name: "South Yorkshire Mayoral Combined Authority", short: "South Yorkshire", site: "https://governance.southyorkshire-ca.gov.uk", sources: [], why: "bot-check" },
  {
    id: "sussex-and-brighton",
    name: "Sussex and Brighton Combined County Authority",
    short: "Sussex and Brighton",
    sources: [{ id: "sussex-and-brighton", main: /Authority Board$/, from: { system: "council", council: "east-sussex", committees: [649] } }],
  },
  // Its pages opened by hand on 31 December 2026, then its site met the first run with a bot check, so nothing of its was ever stored. Its reader stays for the day it agrees.
  { id: "tees-valley", name: "Tees Valley Combined Authority", short: "Tees Valley", site: "https://teesvalley-ca.gov.uk/about/leadership/cabinet-boards-committees/meetings/", sources: [], why: "bot-check" },
  { id: "west-midlands", name: "West Midlands Combined Authority", short: "West Midlands", site: "https://governance.wmca.org.uk", sources: [], why: "bot-check" },
  {
    id: "west-of-england",
    name: "West of England Combined Authority",
    short: "West of England",
    sources: [{ id: "west-of-england", main: /^West of England Combined Authority Committee$|^Joint meeting - /, from: moderngov("https://westofengland-ca.moderngov.co.uk") }],
  },
  {
    id: "west-yorkshire",
    name: "West Yorkshire Combined Authority",
    short: "West Yorkshire",
    sources: [{ id: "west-yorkshire", main: /^Combined Authority Board$/, from: moderngov("https://westyorkshire.moderngov.co.uk") }],
  },
  {
    id: "york-and-north-yorkshire",
    name: "York and North Yorkshire Combined Authority",
    short: "York and North Yorkshire",
    sources: [{ id: "york-and-north-yorkshire", from: moderngov("https://yorknorthyorks-ca.moderngov.co.uk") }],
  },
];

export const authorityById = (id: string): Authority | undefined => AUTHORITIES.find((a) => a.id === id);

/** The authority and the set of records that a source's id names. */
export function authoritySource(id: string): { authority: Authority; source: AuthoritySource } | undefined {
  for (const authority of AUTHORITIES) for (const source of authority.sources) if (source.id === id) return { authority, source };
}

/** What suppliers leave on a live site to try it out: "zzTestCommittee", "ZZZ Dummy Meeting", "TEST - LP". */
export const isTestCommittee = (name: string) => /^(zz|test\b)|\(test\)$/i.test(name.trim());

/** Where a reader finds a source's meetings on the publisher's own site. */
export const siteOf = (source: AuthoritySource): string | null =>
  source.from.system === "moderngov" ? source.from.base : source.from.system === "papers" ? source.from.page : (councilConfig(source.from.council)?.recordsUrl ?? null);

/** A source in the form the council readers take. It is never added to a list of councils. */
export function asReader(authority: Authority, source: AuthoritySource): CouncilConfig {
  const base = source.from.system === "moderngov" ? source.from.base : null;
  return {
    id: source.id,
    nameEn: authority.name,
    nameCy: authority.name,
    shortEn: authority.short,
    shortCy: authority.short,
    website: authority.site ?? "",
    moderngovBase: base,
    recordsUrl: base,
    welshQuery: null,
    phase: 2,
    active: true,
    system: base ? "moderngov" : "none",
    nation: "England",
    kind: "combined",
    typeName: "Strategic authority",
    gss: null,
    population: null,
  };
}
