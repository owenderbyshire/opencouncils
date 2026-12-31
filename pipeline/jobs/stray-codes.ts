/**
 * stray-codes: reads again, with today's reader (pipeline/lib/text.ts), the texts stored before it knew every web code. Of the
 * 12,908 meetings of September to December 2026, 170 showed one: "&Oslash;" where the council had put a list's mark, "20&deg;C", "<br/>" in
 * a title, a link's whole address in the place a meeting was held, or a mark of Word's own fonts, which a reader sees as an empty box.
 *
 * Each council's records are gone through once and its site is asked for nothing. A meeting isn't marked as read again: nothing that
 * happened there is news, so no email tells of it. Its AI summary stays too, unless the council has saved the meeting again since that was
 * written. The nightly index puts the search right.
 *
 *   pnpm pipeline stray-codes [--council cardiff] [--dry]
 *
 * --dry counts the texts that would change and stores nothing.
 */
import { sql } from "drizzle-orm";
import { recordCouncilsFor } from "../lib/councils";
import { eachCouncil } from "../lib/each-council";
import type { Job, JobContext } from "../lib/job";
import { heldText, oneLine } from "../lib/text";

/** Change this when text.ts learns to read something more: every council's records are then gone through again. */
const READER = "2026-12-29";

/** What makes a text worth reading again: a web code, a mark of Word's own fonts, or a line that starts with "Ø" or "§". */
const CODES = "&[A-Za-z]+[0-9]*;|[\ue000-\uf8ff]|(^|\n)[ \t]*[Ø§]";
const CODES_OR_TAGS = `${CODES}|</?[A-Za-z]`;

const TEXTS = [
  { table: "agenda_items", column: "title", meeting: "meeting_id", worth: CODES_OR_TAGS, read: oneLine, counted: "titles" },
  { table: "agenda_items", column: "agenda_text", meeting: "meeting_id", worth: CODES, read: heldText, counted: "descriptions" },
  { table: "agenda_items", column: "minutes", meeting: "meeting_id", worth: CODES, read: heldText, counted: "minutes" },
  { table: "decisions", column: "text", meeting: "meeting_id", worth: CODES, read: heldText, counted: "decisions" },
  { table: "documents", column: "title", meeting: "meeting_id", worth: CODES_OR_TAGS, read: oneLine, counted: "documents" },
  { table: "meetings", column: "location", meeting: "id", worth: CODES_OR_TAGS, read: oneLine, counted: "places" },
] as const;

const stateKey = (council: string) => `stray-codes-${council}`;

/** Reads one kind of a council's texts again. Returns how many change. */
async function readAgain(ctx: JobContext, council: string, kind: (typeof TEXTS)[number], dry: boolean): Promise<number> {
  const [table, column, meeting] = [kind.table, kind.column, kind.meeting].map((name) => sql.identifier(name));
  const held = await ctx.db.execute<{ id: number; meeting: number; text: string }>(sql`
    select id, ${meeting} as meeting, ${column} as text from ${table} where council_id = ${council} and ${column} ~ ${kind.worth}`);
  const changed = held.flatMap((h) => {
    const text = kind.read(h.text);
    return text && text !== h.text ? [{ id: h.id, meeting: h.meeting, text }] : [];
  });
  if (!changed.length || dry) return changed.length;
  await ctx.db.execute(sql`
    update ${table} t set ${column} = v.text
    from jsonb_to_recordset(${JSON.stringify(changed)}::text::jsonb) as v(id int, text text)
    where t.council_id = ${council} and t.id = v.id`);
  ctx.touched.add("meetings");
  for (const c of changed) ctx.touched.add(`meeting:${council}:${c.meeting}`);
  return changed.length;
}

export const strayCodesJob: Job = {
  name: "stray-codes",
  description: "Web codes left in the titles and minutes stored before the reader knew them",
  async run(ctx) {
    const dry = ctx.args.dry === true;
    await eachCouncil(ctx, recordCouncilsFor(ctx), async (council) => {
      if ((await ctx.getState<string>(stateKey(council.id))) === READER) return;
      for (const kind of TEXTS) ctx.count(kind.counted, await readAgain(ctx, council.id, kind, dry));
      if (!dry) await ctx.setState(stateKey(council.id), READER);
    });
  },
};
