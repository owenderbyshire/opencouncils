/**
 * Counts what is stored about people who stood for election: how many of them have anything beyond their name, party,
 * votes and whether they won, and how many names have a digit or an "@" in them, as an address, a postcode or an email in
 * the wrong place would. It looks through every list of candidates in `pipeline_state`, whichever job stored it.
 *
 * Run logs are public, so it gives counts and the names of fields, never a person, a ward or a council.
 *
 *   pnpm pipeline people-stored          # counts; reads only
 *   pnpm pipeline people-stored --trim   # takes everything else out of the results held. It deletes data: ask Owen first
 */
import { sql } from "drizzle-orm";
import type { Job } from "../lib/job";

/** All that is kept about someone who stood. */
const KEPT = ["name", "party", "partyId", "votes", "elected"];
/** The jobs whose results --trim goes through: they need nothing else once their results are stored. */
const TRIMMED = ["ward-results", "ward-by-elections"];

type Person = Record<string, unknown>;
const isPerson = (v: unknown): v is Person => !!v && typeof v === "object" && !Array.isArray(v);

/** A stored value with something done to everyone in its lists of candidates. The rest of it is as it was. */
function withPeople(value: unknown, change: (p: Person) => Person): unknown {
  if (Array.isArray(value)) return value.map((v) => withPeople(v, change));
  if (!isPerson(value)) return value;
  return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, k === "candidates" && Array.isArray(v) ? v.map((p) => (isPerson(p) ? change(p) : p)) : withPeople(v, change)]));
}

export interface Tally {
  people: number;
  /** With a field beyond the ones kept, and how many have each of those. */
  withMore: number;
  fields: Record<string, number>;
  /** Whose name has a digit or an "@" in it. */
  oddNames: number;
}

/** What a stored value holds about the people in it, added to what was counted before. */
export function countPeople(value: unknown, t: Tally = { people: 0, withMore: 0, fields: {}, oddNames: 0 }): Tally {
  withPeople(value, (p) => {
    const more = Object.keys(p).filter((k) => !KEPT.includes(k));
    t.people += 1;
    if (more.length) t.withMore += 1;
    for (const k of more) t.fields[k] = (t.fields[k] ?? 0) + 1;
    if (/[0-9@]/.test(String(p.name ?? ""))) t.oddNames += 1;
    return p;
  });
  return t;
}

/** The value with only the fields kept. */
export const trimPeople = (value: unknown): unknown => withPeople(value, (p) => Object.fromEntries(Object.entries(p).filter(([k]) => KEPT.includes(k))));

export const peopleStoredJob: Job = {
  name: "people-stored",
  description: "Counts what is stored about people who stood for election, or takes out all but their name, party and votes with --trim",
  async run(ctx) {
    const trim = ctx.args.trim === true;
    const held = await ctx.db.execute<{ key: string }>(sql`select key from pipeline_state where jsonb_path_exists(value, 'strict $.**.candidates') order by key`);
    const kinds = new Map<string, Tally & { entries: number }>();
    for (const { key } of held) {
      const kind = key.split(":")[0];
      const value = await ctx.getState<unknown>(key);
      const now = trim && TRIMMED.includes(kind) && countPeople(value).withMore ? trimPeople(value) : value;
      if (now !== value) {
        await ctx.setState(key, now);
        ctx.count("entries trimmed");
      }
      const t = kinds.get(kind) ?? { ...countPeople(null), entries: 0 };
      kinds.set(kind, { ...countPeople(now, t), entries: t.entries + 1 });
    }
    for (const [kind, t] of kinds) {
      const fields = Object.entries(t.fields).map(([k, n]) => `${k} (${n})`).join(", ");
      ctx.log(`${kind}, ${t.entries} stored: ${t.people} people, ${t.withMore} with more than a name, a party, votes and whether they won${fields ? `: ${fields}` : ""}; ${t.oddNames} names with a digit or an "@"`);
    }
    const all = [...kinds.values()];
    ctx.count("people", all.reduce((n, t) => n + t.people, 0));
    ctx.count("people with more stored", all.reduce((n, t) => n + t.withMore, 0));
    ctx.count("names with a digit or an @", all.reduce((n, t) => n + t.oddNames, 0));
  },
};
