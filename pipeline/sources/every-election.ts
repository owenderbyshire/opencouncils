/**
 * Which councils hold an election on a given day, from Democracy Club's Every
 * Election (elections.democracyclub.org.uk), the list returning officers'
 * notices are checked against. One entry per council, with the wards or
 * divisions that have a ballot. Councils are matched on the three-letter code
 * the register shares with it.
 */
import { fetchJson } from "../lib/http";

export const EVERY_ELECTION = "https://elections.democracyclub.org.uk";

export interface RawElection {
  election_id: string;
  poll_open_date: string;
  children: string[];
  voting_system: { slug: string | null } | null;
  cancelled: boolean;
  deleted: boolean;
  organisation: { official_identifier: string; organisation_type: string } | null;
}

export interface CouncilElection {
  /** Every Election's id, "local.cardiff.2027-05-06". */
  id: string;
  /** Wards or divisions with a ballot listed so far; 0 until the list has them. */
  wards: number;
  /** How votes are counted: first past the post, or the single transferable vote. Null when the list does not say. */
  system: "fptp" | "stv" | null;
  /** The wards or divisions with a ballot, by the id in Every Election's ballot ids ("adamsdown"). Missing in lists read before 20 December 2026. */
  ballots?: string[];
}

/** One entry per council from a page of results: by the register's code. Cancelled and deleted elections are left out. */
export function parseElections(results: RawElection[], date: string): Map<string, CouncilElection> {
  const out = new Map<string, CouncilElection>();
  for (const r of results) {
    if (r.poll_open_date !== date || r.cancelled || r.deleted || r.organisation?.organisation_type !== "local-authority") continue;
    const slug = r.voting_system?.slug?.toLowerCase() ?? null;
    out.set(r.organisation.official_identifier, {
      id: r.election_id,
      wards: Array.isArray(r.children) ? r.children.length : 0,
      ballots: Array.isArray(r.children) ? r.children.map((c) => c.split(".")[2]).filter((w): w is string => !!w) : [],
      system: slug === "fptp" ? "fptp" : slug === "stv" ? "stv" : null,
    });
  }
  return out;
}

/** Every council election on a day, read page by page. */
export async function readElections(date: string): Promise<{ ok: true; data: Map<string, CouncilElection> } | { ok: false; error: string }> {
  const all: RawElection[] = [];
  let url: string | null = `${EVERY_ELECTION}/api/elections/?poll_open_date=${date}&election_id_regex=%5Elocal&group_type=organisation&limit=100`;
  for (let page = 0; url && page < 10; page += 1) {
    const r: Awaited<ReturnType<typeof fetchJson<{ next: string | null; results: RawElection[] }>>> = await fetchJson(url, { fresh: true });
    if (!r.ok) return { ok: false, error: r.error };
    if (!Array.isArray(r.data.results)) return { ok: false, error: "no results in the reply" };
    all.push(...r.data.results);
    url = r.data.next ? r.data.next.replace(/^http:/, "https:") : null;
  }
  return { ok: true, data: parseElections(all, date) };
}
