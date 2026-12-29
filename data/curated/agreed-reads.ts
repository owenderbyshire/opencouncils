/**
 * What the pipeline reads although the site's robots.txt asks machines to keep out, because someone agreed to it. Every
 * other page is asked for only where its site's robots.txt allows (pipeline/lib/robots.ts asks, for every job).
 *
 * An entry says who agreed and when, and covers no more than that: those sites, and those pages on them. Adding one, or
 * widening one, needs Owen's yes first. A site that turns our reader away is no longer read, whatever stands here.
 */
import { councilConfig, toldNo } from "./councils";

export interface AgreedRead {
  /** How the run's log names it. */
  name: string;
  /** Who agreed, and when. */
  agreed: string;
  hosts: readonly string[];
  /** The pages it covers, by their path and what follows it. */
  pages: readonly RegExp[];
}

/** The sites where these councils keep their records. */
const sitesOf = (...ids: string[]) =>
  ids.map((id) => {
    const c = councilConfig(id);
    if (!c?.recordsUrl) throw new Error(`No records address for ${id}`);
    return new URL(c.recordsUrl).host;
  });

/** What is read at every ModernGov council: its data service, the documents that lists, and its committees' names in Welsh. */
const RECORDS = [/\/mgWebService\.asmx\//i, /\/documents\//i, /\/mgConvert2PDF\.aspx\?/i, /\/mgListCommittees\.aspx\?LLL=1$/i];

export const AGREED_READS: readonly AgreedRead[] = [
  {
    name: "councils read while we ask for access",
    agreed: "Owen, 22 December 2026: go on reading them each day while we ask",
    hosts: [
      ...sitesOf(
        "bedford", "city-of-london", "east-sussex", "gravesham", "herefordshire", "hinckley-and-bosworth", "hounslow", "isles-of-scilly",
        "kirklees", "liverpool", "monmouthshire", "pembrokeshire", "redbridge", "southwark", "stoke-on-trent", "swindon",
      ),
      // Where Stoke-on-Trent's data service says its documents are.
      "www.moderngov.stoke.gov.uk",
    ],
    pages: RECORDS,
  },
  {
    name: "Conwy and Merthyr Tydfil",
    agreed: "Owen, November 2026, and again with the councils above on 22 December",
    hosts: sitesOf("conwy", "merthyr-tydfil"),
    // Their executive posts and planned decisions too, but not the list of planned decisions over a longer period (DR).
    pages: [...RECORDS, /\/mg(?:ListExecPosts|ExecPostDetails|IssueHistoryHome)\.aspx\?/i, /\/mgDelegatedDecisions\.aspx\?(?!.*\bDR=)/i],
  },
  {
    name: "Stratford-on-Avon",
    agreed: "Owen, 24 December 2026: go on reading it while we ask",
    hosts: sitesOf("stratford-on-avon"),
    pages: RECORDS,
  },
  {
    name: "King's Lynn and West Norfolk",
    agreed: "Owen, 27 December 2026: go on reading it while we ask",
    // Its robots file closes the data service alone. Documents and other pages are open to everyone.
    hosts: sitesOf("kings-lynn-and-west-norfolk"),
    pages: [/\/mgWebService\.asmx\//i],
  },
  {
    name: "councils on CMIS",
    agreed: "Owen, 24 December 2026: go on reading them while we ask, and nothing more than the nightly job reads",
    hosts: sitesOf("birmingham", "castle-point", "midlothian", "moray", "south-derbyshire", "west-dunbartonshire"),
    // Their lists of committees and councillors, each one's own page and a committee's meetings. Not a meeting's own page,
    // its documents, or the second page of a long list of members, which weren't read when this was agreed.
    pages: [/^(?!.*(?:ViewMeetingPublic|Document\.ashx|gridMembersElectedChangePage=))/i],
  },
  {
    name: "Democracy Club's results",
    agreed: "Owen, 24 December 2026: 20 polling days a night",
    hosts: ["candidates.democracyclub.org.uk"],
    pages: [/^\/data\/export_csv\/\?/],
  },
  {
    name: "UK PlanIt",
    agreed: "its owner, who told Owen on 23 December 2026 that we may, within its guidelines",
    hosts: ["www.planit.org.uk"],
    pages: [/^\/api\/(?:applics|areas)\/json(?:$|\?)/],
  },
  {
    name: "opencouncil.wales",
    agreed: "Claude 1, who looks after it for Owen, December 2026",
    hosts: ["opencouncil.wales"],
    pages: [/^\/api\/v1\/planning\?/],
  },
];

/** The agreement that covers a page, if one does. None covers a site whose council told us no. */
export function agreementFor(url: string): AgreedRead | null {
  if (toldNo(url)) return null;
  const u = new URL(url);
  const page = `${u.pathname}${u.search}`;
  return AGREED_READS.find((a) => a.hosts.includes(u.host) && a.pages.some((p) => p.test(page))) ?? null;
}

/** Whether anything at a site is read by agreement. */
export const agreedAt = (host: string): boolean => AGREED_READS.some((a) => a.hosts.includes(host));

/**
 * Whether a council's records are read only by agreement. Such a council is asked for no more than when it was made, so
 * its minutes are looked for until ninety days after a meeting and not for the year that others get
 * (pipeline/lib/late-minutes.ts). The monitors panel says so beside its name.
 */
export const readByAgreement = (council: { recordsUrl: string | null }): boolean =>
  council.recordsUrl !== null && agreedAt(new URL(council.recordsUrl).host);
