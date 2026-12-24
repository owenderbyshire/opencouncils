/**
 * Takes out records held under one council that are copies of another's. They came from an address that led to another
 * council's site (Rushmoor read its county's from 14 to 23 December 2026), or from a site two councils share, read
 * whole for both before they were told apart (data/curated/shared-sites.ts).
 *
 * Only copies go: a meeting, committee, councillor or ward leaves only if the council it belongs to holds the same one
 * under the same number. A council's own records, and anything the other council does not hold, stay. So does anyone who
 * attended a meeting that stays, so its attendance stays whole. That is why Worthing is not here: it lists 23 of Adur's
 * councillors as former ones of its own, but they sit on the two councils' joint committees. A record that stays and
 * links to one that goes (a planned decision to its meeting, say) loses the link, so no page leads nowhere.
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
};

/** What is held under one council, as far as this job needs it. */
export interface Held {
  committees: Array<{ id: number; name: string; category: string | null }>;
  meetings: Array<{ id: number; date: string; committeeId: number }>;
  /** `attended`: the meetings whose attendance names them. */
  councillors: Array<{ id: number; name: string; current: boolean; ward: string | null; attended: number[] }>;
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

/** The people held here who serve on the other council, by number and name. */
function servingThere(mine: Held, theirs: Held): Held["councillors"] {
  const there = new Set(theirs.councillors.filter((p) => p.current).map(person));
  return mine.councillors.filter((p) => there.has(person(p)));
}

/** How many people both councils show as serving. */
export const servingBoth = (mine: Held, theirs: Held): number => servingThere(mine, theirs).filter((p) => p.current).length;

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
  // Anyone who attended a meeting that stays is kept.
  const wardsServed = (h: Held) => new Set(h.councillors.filter((p) => p.current).map((p) => p.ward));
  const [ourWards, theirWards] = [wardsServed(mine), wardsServed(theirs)];
  const theirPeople = new Map(theirs.councillors.map((p) => [person(p), p]));
  const councillors = new Set(
    mine.councillors
      .filter((p) => {
        const same = theirPeople.get(person(p));
        if (!same || p.current || p.attended.some((m) => !meetings.has(m))) return false;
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
    councillors: [...(await tx.execute<Held["councillors"][number]>(sql`
        select p.id, p.name, p.current, p.ward_slug as ward,
          coalesce((select json_agg(a.meeting_id) from attendance a where a.council_id = p.council_id and a.councillor_id = p.id), '[]'::json) as attended
        from councillors p where p.council_id = ${council}`))],
    wards: (await tx.execute<{ slug: string }>(sql`select slug from wards where council_id = ${council}`)).map((w) => w.slug),
  };
}

/** The tables whose rows belong to a meeting. */
const BY_MEETING = ["search_items", "issue_items", "council_papers", "summaries", "declarations", "decisions", "documents", "agenda_items", "attendance"];

const among = (ids: number[]) => sql`any(string_to_array(${ids.join(",")}, ',')::int[])`;

/** Every table a copy has rows in, with the rows that go, in the order they go. */
function rowsOf(c: Copies): Array<[table: string, where: SQL]> {
  const ofMeeting = sql`meeting_id = ${among(c.meetings)}`;
  const ofPerson = sql`councillor_id = ${among(c.councillors)}`;
  return [
    ...BY_MEETING.map((t): [string, SQL] => [t, ofMeeting]),
    ["meetings", sql`id = ${among(c.meetings)}`],
    ["committee_members", sql`(committee_id = ${among(c.committees)} or ${ofPerson})`],
    ["executive_posts", ofPerson],
    ["committees", sql`id = ${among(c.committees)}`],
    ["councillors", sql`id = ${among(c.councillors)}`],
    ["wards", sql`slug = any(string_to_array(${c.wards.join(",")}, ','))`],
  ];
}

/** Rows that stay but link to a meeting or a councillor that goes, and what empties the link. */
function linksOf(c: Copies): Array<[table: string, where: SQL, empty: SQL]> {
  return [
    ["planned_decisions", sql`taken_meeting_id = ${among(c.meetings)}`, sql`taken_meeting_id = null, taken_item_id = null`],
    ["planning_applications", sql`meeting_id = ${among(c.meetings)}`, sql`council_id = null, meeting_id = null, agenda_item_id = null`],
    ["declarations", sql`councillor_id = ${among(c.councillors)} and not meeting_id = ${among(c.meetings)}`, sql`councillor_id = null`],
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
          const copies = copiesOf(council, mine, theirs);
          const counts: Record<string, number> = {};
          const fewer: Record<string, number[]> = {};
          for (const [table, where] of rowsOf(copies)) {
            const rows = sql`${sql.identifier(table)} where council_id = ${council} and ${where}`;
            counts[table] = Number((await tx.execute<{ n: number }>(sql`select count(*)::int as n from ${rows}`))[0].n);
            if (BY_MEETING.includes(table)) {
              // The meetings the other council holds fewer of these for: there, taking the copy out would lose something.
              const short = await tx.execute<{ id: number }>(sql`
                select meeting_id as id from ${sql.identifier(table)} where council_id in (${council}, ${from}) and ${where}
                group by meeting_id
                having count(*) filter (where council_id = ${council}) > count(*) filter (where council_id = ${from})
                order by meeting_id`);
              if (short.length) fewer[table] = short.map((m) => m.id);
            }
            if (remove) await tx.execute(sql`delete from ${rows}`);
            ctx.count(table, counts[table]);
          }
          const links: Record<string, number> = {};
          for (const [table, where, empty] of linksOf(copies)) {
            const linked = sql`council_id = ${council} and ${where}`;
            links[table] = Number((await tx.execute<{ n: number }>(sql`select count(*)::int as n from ${sql.identifier(table)} where ${linked}`))[0].n);
            if (remove) await tx.execute(sql`update ${sql.identifier(table)} set ${empty} where ${linked}`);
            ctx.count("linksEmptied", links[table]);
          }
          const [planned] = await tx.execute<{ held: number; same: number }>(sql`
            select count(*)::int as held, count(o.issue_id)::int as same
            from planned_decisions p left join planned_decisions o on o.council_id = ${from} and o.issue_id = p.issue_id and o.title = p.title
            where p.council_id = ${council}`);
          const own = { committees: mine.committees.length - counts.committees, meetings: mine.meetings.length - counts.meetings, councillors: mine.councillors.length - counts.councillors, wards: mine.wards.length - counts.wards };
          const notes = [
            `${council}: ${remove ? "took out" : "would take out"} copies of ${from}'s records: ${JSON.stringify(counts)}`,
            `its own that stay: ${JSON.stringify(own)}`,
            `links to them ${remove ? "emptied" : "that would be emptied"} in records that stay: ${JSON.stringify(links)}`,
            `planned decisions held: ${planned.held}, ${planned.same} of them also held for ${from}`,
          ];
          for (const [table, ids] of Object.entries(fewer)) notes.push(`${from} itself holds fewer ${table} for ${ids.length} of these meetings: ${ids.slice(0, 20).join(", ")}`);
          if (both) notes.push(`${both} of ${from}'s councillors still show as serving here, so its own list has not been read yet`);
          const stay = servingThere(mine, theirs).filter((p) => !p.current && !copies.councillors.includes(p.id)).length;
          if (stay) notes.push(`${stay} of ${from}'s councillors stay, because they attended a meeting that stays`);
          ctx.log(notes.join("; "));
        },
        { accessMode: remove ? "read write" : "read only" },
      );
    }
    if (remove) for (const tag of ["meetings", "councillors", "committees"]) ctx.touched.add(tag);
  },
};
