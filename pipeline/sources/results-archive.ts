/**
 * Council election results from 2006 to 2021, ward by ward, from an academic
 * archive: DCLEAPIL v1.0 (Jason Leman, 2025), which merges Andrew Teale's
 * Local Elections Archive Project with Democracy Club's results and checks
 * one against the other. CC BY-SA 4.0: credit it, and share what is made from
 * it on the same terms. England, Scotland and Wales only.
 *
 * It is one file of 133 MB at an address of its own (a later version would
 * have another), so what was found in it on 24 December 2026 stays true:
 *
 * - By-elections are marked only from 2016. Before that a day counts as a
 *   council's ordinary election day when at least a quarter of its wards voted
 *   (`ordinaryDays`). No by-election day comes near that.
 * - A ward's vote put off when a candidate died has its own, later day, and
 *   goes with the election day it was put off from. There are 11 up to 2021 in
 *   the councils voting on 6 May 2027.
 * - A ward's seats are counted from the winners it names. A party never puts
 *   up more people than there are seats, so where one did, a winner is missing
 *   (`winnersMissing`), unless we looked it up (`SEATS`).
 * - A vote of 0 means that there is no figure.
 * - The election of 6 May 2010 is dated the day before.
 * - Some rows give independents a stray name, so their party id is what counts.
 * - Set beside Democracy Club's for 20,557 candidates of 2022 to 2024, it
 *   names parties otherwise in four ways. It counts Labour and Co-operative
 *   candidates as Labour. It files Scotland's Greens and Libertarians under
 *   England's, and the Freedom Alliance under another id (`FILED_AS`). Nine
 *   parties have an older name or another spelling, so each takes the name
 *   Democracy Club has for its id, which is the one it goes by now.
 * - Turnouts are worked out from the votes, so none is taken.
 *
 * It holds no ward won without a vote after 2021. The results since then come
 * from Democracy Club (pipeline/sources/dc-results.ts).
 */
import { wardKey } from "../../src/lib/past-results";
import { fetchText } from "../lib/http";
import { addPutOff, resultLink, type WardResult } from "./dc-results";
import { csvRows } from "./statswales";

/** https://doi.org/10.6084/m9.figshare.28920872.v1, "British local election results dataset 2006-2024". */
export const ARCHIVE_URL = "https://ndownloader.figshare.com/files/54165896";
const LAST_DAY = "2021-12-31";
const DAY_PUT_RIGHT: Record<string, string> = { "2010-05-05": "2010-05-06" };
const INDEPENDENT = "NR_Ind";

/** Parties filed under another's id, by that id, with the region first where only its rows are: their own ids and names. */
const FILED_AS: Record<string, [id: string, name: string]> = {
  PP17509: ["PP12667", "For Future's Sake - Freedom Alliance"],
  "Scotland PP63": ["PP130", "Scottish Green Party"],
  "Scotland PP684": ["PP3906", "Scottish Libertarian Party"],
};

/**
 * How many seats there were in wards where a party has more people than the archive names winners, looked up on
 * 24 December 2026. The winners are then the candidates with the most votes, and the council's seats that day come to
 * its published total.
 */
const SEATS: Record<string, number> = {
  // Winners are missing. The council's own record for Cardiff and Cambridge, Andrew Teale's pages for the others.
  "amber-valley.heage-ambergate.2011-05-05": 2,
  "cambridge.cherry-hinton.2011-05-05": 2,
  "cardiff.heath.2017-05-04": 3,
  "knowsley.st-bartholomews.2007-05-03": 2,
  // None is: one candidate is under another party's name here, was nominated by mistake, or is filed under the ward next door (Bryn-coch North).
  "canterbury.barton.2011-05-05": 3,
  "neath-port-talbot.bryn-coch-south.2008-05-01": 1,
  "swale.sheerness-east.2010-05-05": 1,
  "wolverhampton.tettenhall-regis.2016-05-05": 1,
};

/** Marked as by-elections, but put off from 2 May 2019: these wards are the only ones in their councils with no vote that day. */
const PUT_OFF = new Set(["salford.walkden-south.2019-06-20", "tendring.st-osyth.2019-05-23"]);

/** Wards with a new name since, on the same boundaries. Ashfield renamed these four on 1 December 2020, by its own notice. */
const RENAMED: Record<string, string> = {
  "ashfield.central-new-cross": "sutton-central-new-cross",
  "ashfield.jacksdale": "westwood-jacksdale",
  "ashfield.st-marys": "sutton-st-marys",
  "ashfield.summit": "greenwood-summit",
};

/** Polling day → ward (`wardKey`) → result. */
export type CouncilDays = Map<string, Map<string, WardResult>>;

export interface ResultsArchive {
  /** By the archive's own id for each council. */
  councils: Map<string, CouncilDays>;
  /** Democracy Club's ids for them, where they differ. */
  otherIds: Map<string, string>;
}

export async function readArchive(): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const r = await fetchText(ARCHIVE_URL, { fresh: true, timeoutMs: 600_000, accept: "text/csv,*/*" });
  return r.ok ? { ok: true, text: r.text } : { ok: false, error: r.error };
}

const COLUMNS = ["merge_ballot_paper", "DC_ballot_paper_id", "ward", "region", "person_name", "party_id", "party_name", "votes_cast", "elected", "seats_contested_calc", "results_source"] as const;

/** Every ward contest up to 2021 but those marked as by-elections. `names` are Democracy Club's for the parties, by id. */
export function parseArchive(text: string, names: Map<string, string> = new Map()): ResultsArchive {
  const rows = csvRows(text);
  const head: string[] = rows.next().value ?? [];
  const absent = COLUMNS.filter((c) => !head.includes(c));
  if (absent.length) throw new Error(`the results archive has no ${absent.join(", ")}`);
  const at = Object.fromEntries(COLUMNS.map((c) => [c, head.indexOf(c)])) as Record<(typeof COLUMNS)[number], number>;

  const councils = new Map<string, CouncilDays>();
  const otherIds = new Map<string, string>();
  for (const r of rows) {
    const cell = (column: (typeof COLUMNS)[number]) => r[at[column]] ?? "";
    const ballot = /^([^.]+)\.(.+)\.(\d{4}-\d{2}-\d{2})$/.exec(cell("merge_ballot_paper"));
    if (!ballot) continue;
    const [id, council, wardId, day] = ballot;
    const otherId = cell("DC_ballot_paper_id").split(".");
    if (otherId[1] && otherId[1] !== council) otherIds.set(otherId[1], council);
    const date = DAY_PUT_RIGHT[day] ?? day;
    if (date > LAST_DAY || (otherId.includes("by") && !PUT_OFF.has(id))) continue;

    const days = councils.get(council) ?? new Map<string, Map<string, WardResult>>();
    councils.set(council, days);
    const wards = days.get(date) ?? new Map<string, WardResult>();
    days.set(date, wards);
    const key = wardKey(RENAMED[`${council}.${wardId}`] ?? wardId);
    let w = wards.get(key);
    if (!w) {
      w = { ward: key, name: cell("ward"), date, ballot: id, seats: Number(cell("seats_contested_calc")) || 0, turnout: null, electorate: null, spoilt: null, source: resultLink(cell("results_source")), candidates: [] };
      wards.set(key, w);
    }
    const filed = cell("party_id");
    const [partyId, party] = FILED_AS[`${cell("region")} ${filed}`] ?? FILED_AS[filed] ?? [filed, cell("party_name").trim()];
    w.candidates.push({
      name: cell("person_name"),
      party: partyId === INDEPENDENT ? "Independent" : (names.get(partyId) ?? party),
      partyId,
      votes: Number(cell("votes_cast")) || null,
      elected: cell("elected") === "t",
    });
  }
  for (const days of councils.values()) for (const wards of days.values()) for (const w of wards.values()) finish(w);
  return { councils, otherIds };
}

function finish(w: WardResult): void {
  const stood = new Map<string, number>();
  for (const c of w.candidates) if (!c.partyId.startsWith("NR")) stood.set(c.partyId, (stood.get(c.partyId) ?? 0) + 1);
  w.seats = SEATS[w.ballot] ?? Math.max(w.seats, 1, ...stood.values());
  w.candidates.sort((a, b) => (b.votes ?? -1) - (a.votes ?? -1) || a.name.localeCompare(b.name));
  if (SEATS[w.ballot]) for (const c of w.candidates.slice(0, w.seats)) c.elected = true;
  if (w.candidates.filter((c) => c.elected).length < Math.min(w.seats, w.candidates.length)) w.winnersMissing = true;
  else if (w.candidates.every((c) => c.elected && c.votes === null)) w.uncontested = true;
}

/** One council's ordinary election days, under any of the ids it goes by, from the day given. */
export function ordinaryDays(archive: ResultsArchive, ids: string[], from: string | null): CouncilDays {
  const all = [...new Set(ids.map((id) => archive.otherIds.get(id) ?? id))].flatMap((id) => [...(archive.councils.get(id) ?? [])]);
  const most = Math.max(0, ...all.map(([, wards]) => wards.size));
  const days: CouncilDays = new Map(all.filter(([date, wards]) => wards.size >= most / 4 && (!from || date >= from)));
  const others = all.filter(([date]) => !days.has(date)).flatMap(([, wards]) => [...wards]);
  addPutOff(days, others.map(([ward, w]) => [ward, { ...w, putOff: true }]));
  return days;
}
