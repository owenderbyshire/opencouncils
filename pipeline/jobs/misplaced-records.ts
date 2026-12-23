/**
 * Takes out records held under one council that are copies of another's. They came from an address that led to another
 * council's site (Rushmoor read its county's from 14 to 23 December 2026), or from a site two councils share, read
 * whole for both before they were told apart (data/curated/shared-sites.ts).
 *
 * Only copies go: a meeting, committee, councillor or ward leaves only if the council it belongs to holds the same one
 * under the same number. A council's own records, and anything the other council does not hold, stay.
 *
 *   pnpm pipeline misplaced-records                               # counts what would go; reads only
 *   pnpm pipeline misplaced-records --council rushmoor --remove   # takes the copies out of the councils named
 *
 * Run `committees` and `councillors` for the council first. Until its own list has been read from the right place the
 * other council's people still show as serving there, and --remove stops.
 */
import { sql, type SQL } from "drizzle-orm";
import { sharedFilter } from "../../data/curated/shared-sites";
import type { Db } from "../../src/db/client";
import type { Job } from "../lib/job";
import { argString } from "../lib/util";

/** Each council found holding another's records, and whose they are (measured 23 December 2026). */
export const COPIED_FROM: Record<string, string> = {
  rushmoor: "hampshire",
  "high-peak": "staffordshire-moorlands",
  "staffordshire-moorlands": "high-peak",
  worthing: "adur",
};

/** What is held under one council, as far as this job needs it. */
export interface Held {
  committees: Array<{ id: number; name: string; category: string | null }>;
  meetings: Array<{ id: number; date: string; committeeId: number }>;
  councillors: Array<{ id: number; name: string; current: boolean; ward: string | null }>;
  wards: string[];
}

export interface Copies {
  committees: number[];
  meetings: number[];
  councillors: number[];
  wards: string[];
}

const person = (p: { id: number; name: string }) => `${p.id} ${p.name}`;
const meeting = (m: Held["meetings"][number]) => `${m.id} ${m.date} ${m.committeeId}`;

/** How many people both councils show as serving, under the same number and name. */
export function servingBoth(mine: Held, theirs: Held): number {
  const there = new Set(theirs.councillors.filter((p) => p.current).map(person));
  return mine.councillors.filter((p) => p.current && there.has(person(p))).length;
}

/** The records under `council` that are copies of the other council's. */
export function copiesOf(council: string, mine: Held, theirs: Held): Copies {
  // On a shared site a committee's name or category says whose it is, and a joint one belongs to both.
  const share = sharedFilter(council);
  const theirCommittees = new Map(theirs.committees.map((c) => [c.id, c]));
  const notOurs = new Set(
    mine.committees
      .filter((c) => {
        const same = theirCommittees.get(c.id);
        return same?.name === c.name && same.category === c.category && !share?.committee(`${c.category ?? ""} ${c.name}`);
      })
      .map((c) => c.id),
  );

  const theirMeetings = new Set(theirs.meetings.map(meeting));
  const meetings = new Set(mine.meetings.filter((m) => theirMeetings.has(meeting(m)) && (!share || notOurs.has(m.committeeId))).map((m) => m.id));
  // A committee with a meeting left under it stays.
  const inUse = new Set(mine.meetings.filter((m) => !meetings.has(m.id)).map((m) => m.committeeId));

  // Someone the other council lists as serving is theirs. Someone who serves on neither is theirs if their ward is.
  const wardsServed = (h: Held) => new Set(h.councillors.filter((p) => p.current).map((p) => p.ward));
  const [ourWards, theirWards] = [wardsServed(mine), wardsServed(theirs)];
  const theirPeople = new Map(theirs.councillors.map((p) => [person(p), p]));
  const councillors = new Set(
    mine.councillors
      .filter((p) => {
        const same = theirPeople.get(person(p));
        if (!same || p.current) return false;
        return same.current || (theirWards.has(p.ward) && !ourWards.has(p.ward));
      })
      .map((p) => p.id),
  );

  const theirWardList = new Set(theirs.wards);
  const peopled = new Set(theirs.councillors.map((p) => p.ward));
  const kept = new Set(mine.councillors.filter((p) => !councillors.has(p.id)).map((p) => p.ward));
  return {
    committees: [...notOurs].filter((id) => !inUse.has(id)),
    meetings: [...meetings],
    councillors: [...councillors],
    wards: mine.wards.filter((w) => theirWardList.has(w) && peopled.has(w) && !kept.has(w)),
  };
}

type Tx = Pick<Db, "execute">;

async function heldFor(tx: Tx, council: string): Promise<Held> {
  return {
    committees: [...(await tx.execute<Held["committees"][number]>(sql`select id, name_en as name, category from committees where council_id = ${council}`))],
    meetings: [...(await tx.execute<Held["meetings"][number]>(sql`select id, date::text as date, committee_id as "committeeId" from meetings where council_id = ${council}`))],
    councillors: [...(await tx.execute<Held["councillors"][number]>(sql`select id, name, current, ward_slug as ward from councillors where council_id = ${council}`))],
    wards: (await tx.execute<{ slug: string }>(sql`select slug from wards where council_id = ${council}`)).map((w) => w.slug),
  };
}

/** Every table a copy has rows in, with the rows that go, in the order they go. */
function rowsOf(c: Copies): Array<[table: string, where: SQL]> {
  const list = (ids: number[]) => sql`any(string_to_array(${ids.join(",")}, ',')::int[])`;
  const ofMeeting = sql`meeting_id = ${list(c.meetings)}`;
  const ofPerson = sql`councillor_id = ${list(c.councillors)}`;
  return [
    ...["search_items", "issue_items", "council_papers", "summaries", "declarations", "decisions", "documents", "agenda_items"].map((t): [string, SQL] => [t, ofMeeting]),
    ["attendance", sql`(${ofMeeting} or ${ofPerson})`],
    ["meetings", sql`id = ${list(c.meetings)}`],
    ["committee_members", sql`(committee_id = ${list(c.committees)} or ${ofPerson})`],
    ["executive_posts", ofPerson],
    ["committees", sql`id = ${list(c.committees)}`],
    ["councillors", sql`id = ${list(c.councillors)}`],
    ["wards", sql`slug = any(string_to_array(${c.wards.join(",")}, ','))`],
  ];
}

export const misplacedRecordsJob: Job = {
  name: "misplaced-records",
  description: "Records held under one council that are copies of another's: counts them, or takes them out with --remove",
  async run(ctx) {
    const named = argString(ctx.args, "council")?.split(",").map((s) => s.trim()).filter(Boolean);
    const remove = ctx.args.remove === true;
    if (remove && !named?.length) throw new Error("Name the councils: --council rushmoor --remove");
    for (const id of named ?? []) if (!COPIED_FROM[id]) throw new Error(`Not a council found holding another's records: ${id}`);

    for (const council of named ?? Object.keys(COPIED_FROM)) {
      const from = COPIED_FROM[council];
      await ctx.db.transaction(
        async (tx) => {
          const [mine, theirs] = [await heldFor(tx, council), await heldFor(tx, from)];
          const both = servingBoth(mine, theirs);
          if (both && remove) throw new Error(`${council}: ${both} of ${from}'s councillors still show as serving there. Read its committees and councillors from its own site first`);
          const counts: Record<string, number> = {};
          for (const [table, where] of rowsOf(copiesOf(council, mine, theirs))) {
            const rows = sql`${sql.identifier(table)} where council_id = ${council} and ${where}`;
            const [{ n }] = remove
              ? await tx.execute<{ n: number }>(sql`with gone as (delete from ${rows} returning 1) select count(*)::int as n from gone`)
              : await tx.execute<{ n: number }>(sql`select count(*)::int as n from ${rows}`);
            counts[table] = Number(n);
            ctx.count(table, Number(n));
          }
          const own = { committees: mine.committees.length - counts.committees, meetings: mine.meetings.length - counts.meetings, councillors: mine.councillors.length - counts.councillors, wards: mine.wards.length - counts.wards };
          ctx.log(`${council}: ${remove ? "took out" : "would take out"} copies of ${from}'s records: ${JSON.stringify(counts)}; its own that stay: ${JSON.stringify(own)}${both ? `; ${both} of ${from}'s councillors still show as serving here, so its own list has not been read yet` : ""}`);
        },
        { accessMode: remove ? "read write" : "read only" },
      );
    }
    if (remove) for (const tag of ["meetings", "councillors", "committees"]) ctx.touched.add(tag);
  },
};
