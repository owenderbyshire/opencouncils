/**
 * England's strategic authorities, most of them led by a mayor (data/curated/authorities.ts). They aren't councils, so
 * everything read here goes into tables of the same shape in a part of the database of their own, `authorities`: the
 * council jobs run over a connection that sees those tables alone. Nothing that asks for councils can come across them.
 *
 * 1. Those with a ModernGov data service: the council readers, as they are.
 * 2. Hull and East Yorkshire: its own web pages and minutes (pipeline/sources/authority-papers.ts).
 * 3. Those whose papers a council's site publishes: a copy of what the council's own reading holds. Nothing is asked for twice.
 * 4. Plain-language summaries for 1 and 2, under a cap of their own of £10 a month (Owen, 31 December 2026), apart from
 *    the councils' £60. Those in 3 come with the summaries the councils' run wrote.
 *
 *   pnpm pipeline authorities [--authority hull-and-east-yorkshire] [--from 2026-01-01] [--again] [--no-summaries]
 *     # --again: also minutes read once and settled, after READER was raised
 *   pnpm pipeline authorities --summaries-dry-run   # reads nothing: counts the meetings without a summary and the room left
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { asReader, AUTHORITIES, isTestCommittee, type Authority, type AuthoritySource } from "../../data/curated/authorities";
import { createDb, type Db } from "../../src/db/client";
import { agendaItems, committees, decisions, documents, meetings, pipelineState } from "../../src/db/schema";
import { goesAhead, REMOVED_STATUS } from "../../src/lib/meeting-status";
import { decisionOf } from "../lib/decided";
import { fetchBytes, fetchText } from "../lib/http";
import { PartialFailure, pipelineDbUrl, type Job, type JobContext } from "../lib/job";
import { pdfText } from "../lib/pdf";
import { addDays, argString, mapLimit, sha1, today } from "../lib/util";
import { actionColumn, hullMeeting, hullShelf, numberFor, paperItems, teesValleyCommittees, teesValleyMeetings, teesValleyName, type PaperMeeting } from "../sources/authority-papers";
import { committeeKind } from "../sources/moderngov";
import { committeesJob } from "./committees";
import { DAYS_AHEAD, DAYS_BACK, meetingDetailsJob, meetingsJob, SETTLED_DAYS } from "./meetings";
import { summariesJob } from "./summaries";

/** The part of the database that holds them (drizzle/0030_authorities.sql). */
export const SCHEMA = "authorities";
/** Agreed with Owen on 31 December 2026. Set here only: ask Owen before raising it. */
export const AUTHORITY_SUMMARIES_GBP = 10;
/** Minutes of a run that its summaries may take. The job has two hours in the daily run, and the reading comes first. */
const SUMMARY_MINUTES = 40;
/** Raise when paperItems or actionColumn learns another way that minutes are set out: the meetings of the last weeks are then read again, and older ones by one run with `--again`. */
const READER = 2;

/** What the AI is told these bodies are. London's two aren't councils working together. */
export const aboutBody = (id: string): string => (id === "greater-london" ? ASSEMBLY : id === "greater-london-mayor" ? MAYORS_BOARDS : ABOUT);
const ASSEMBLY =
  "This body is not a council. It is the London Assembly: 25 members elected by Londoners, who question the Mayor of London and check what the Mayor does. The Mayor, not the Assembly, runs London-wide services such as transport. Never call it a council. Say \"the Assembly\", or name the committee that met.";
const MAYORS_BOARDS =
  "This body is not a council. It is one of the boards that advise the Mayor of London or oversee the Mayor's work. Never call it a council, and never say that councils run it. Say \"the board\", or name it.";
const ABOUT =
  "This body is not a council. It is a strategic authority: councils of one area working together, most of them with an elected mayor, on things such as transport, skills, housing and growth. Never call it a council. Say \"the authority\", or name the board or committee that met.";

type Found = { authority: Authority; source: AuthoritySource };
/** Every set of records we read. One whose site has since said no is asked nothing more: what we hold stays. */
const all = (): Found[] => AUTHORITIES.flatMap((authority) => authority.sources.filter((s) => !s.saidNo).map((source) => ({ authority, source })));

export const authoritiesJob: Job = {
  name: "authorities",
  description: "England's strategic authorities: meetings, papers, minutes and summaries, kept apart from the councils'",
  async run(ctx) {
    const { db, client } = createDb(pipelineDbUrl(), { max: 8, idleTimeout: 60, schema: SCHEMA });
    try {
      await readAuthorities(ctx, db);
    } finally {
      await client.end({ timeout: 5 });
    }
  },
};

/** The work itself, over a connection whose tables are the authorities'. */
export async function readAuthorities(ctx: JobContext, db: Db): Promise<void> {
  // A pooled connection can drop the setting. Better to stop than to write one of these among the councils.
  const [at] = await db.execute<{ schema: string }>(sql`select current_schema() as schema`);
  if (at?.schema !== SCHEMA) throw new Error(`the connection writes to "${at?.schema}", not "${SCHEMA}"`);

  const only = argString(ctx.args, "authority");
  const chosen = all().filter((f) => !only || f.authority.id === only);
  if (!chosen.length) throw new Error("No authority of that name is read");
  const from = argString(ctx.args, "from");
  const inner = (list: Found[], args: JobContext["args"] = {}): JobContext => ({
    ...ctx,
    db,
    args: { ...(from ? { from } : {}), ...args },
    // Their pages have a tag of their own, and the councils' stay as they are.
    touched: new Set(),
    bodies: { list: list.map((f) => asReader(f.authority, f.source)), summaryCapPence: AUTHORITY_SUMMARIES_GBP * 100, about: aboutBody },
    getState: async <T>(key: string) => ((await db.select().from(pipelineState).where(eq(pipelineState.key, key)))[0]?.value as T) ?? null,
    setState: async (key, value) => {
      const row = { value: value as object, updatedAt: new Date() };
      await db.insert(pipelineState).values({ key, ...row }).onConflictDoUpdate({ target: pipelineState.key, set: row });
    },
  });
  const troubles: string[] = [];
  const step = async (name: string, run: () => Promise<void>) => {
    try {
      await run();
    } catch (err) {
      // One authority's fault never stops the ones after it. A fault of our own is told by its kind alone, because its
      // message could hold the words of a page and these logs are public.
      const e = err as { name?: string; code?: string; cause?: { code?: string } };
      const why = err instanceof PartialFailure ? err.message : `stopped by a fault (${e.cause?.code ?? e.code ?? e.name ?? "unknown"})`;
      ctx.warn(`${name}: ${why}`);
      troubles.push(`${name}: ${why}`);
    }
  };

  const services = chosen.filter((f) => f.source.from.system === "moderngov");
  const papers = chosen.filter((f) => f.source.from.system === "papers");
  if (ctx.args["summaries-dry-run"] === true) return summariesJob.run(inner([...services, ...papers], { "dry-run": true }));

  if (services.length) {
    await step("committees", () => committeesJob.run(inner(services)));
    await step("sorting committees", () => sortCommittees(db, services));
    await step("meetings", () => meetingsJob.run(inner(services)));
    // Papers on moderngov.co.uk sit behind a bot check, so those are linked to and never asked for.
    const own = (f: Found) => f.source.from.system === "moderngov" && f.source.from.reports;
    const [open, hosted] = [services.filter(own), services.filter((f) => !own(f))];
    if (open.length) await step("meeting-details", () => meetingDetailsJob.run(inner(open)));
    if (hosted.length) await step("meeting-details", () => meetingDetailsJob.run(inner(hosted, { "skip-reports": true })));
  }
  await mapLimit(papers, 2, (f) => step(f.source.id, () => readPapers(inner([f], { again: ctx.args.again === true }), f)));
  await step("sorting committees", () => sortCommittees(db, papers));
  for (const { source } of chosen) {
    const { from: at } = source;
    if (at.system === "council") await step(source.id, () => copyFromCouncil(ctx, db, source.id, at));
  }
  await step("sorting committees", () => sortCommittees(db, chosen.filter((f) => f.source.from.system === "council")));
  ctx.touched.add("authorities");

  if (ctx.args["no-summaries"] !== true && services.length + papers.length)
    await step("summaries", () => summariesJob.run(inner([...services, ...papers], { minutes: String(SUMMARY_MINUTES) })));
  if (troubles.length) throw new PartialFailure(troubles.join("; "));
}

/** Marks the committee where an authority takes its main decisions, as full Council is at a council, and switches off those a supplier left to try the site out with. */
async function sortCommittees(db: Db, list: Found[]): Promise<void> {
  for (const { source } of list) {
    const held = await db.select({ id: committees.id, name: committees.nameEn }).from(committees).where(eq(committees.councilId, source.id));
    const [main, tests] = [held.filter((c) => source.main?.test(c.name)), held.filter((c) => isTestCommittee(c.name))].map((l) => l.map((c) => c.id));
    if (main.length) await db.update(committees).set({ kind: "council" }).where(and(eq(committees.councilId, source.id), inArray(committees.id, main)));
    if (tests.length) await db.update(committees).set({ active: false }).where(and(eq(committees.councilId, source.id), inArray(committees.id, tests)));
  }
}

/* Web pages and PDFs */

type Listed = PaperMeeting & { committeeId: number; sourceUrl: string };

async function readPapers(ctx: JobContext, { authority, source }: Found): Promise<void> {
  if (source.from.system !== "papers") return;
  const from = argString(ctx.args, "from") ?? addDays(today(), -DAYS_BACK);
  const to = addDays(today(), DAYS_AHEAD);
  const pages = { failed: 0 };
  const read = async (url: string): Promise<string | null> => {
    const r = await fetchText(url);
    if (r.ok) return r.text;
    pages.failed++;
    ctx.warn(`${source.id}: a page could not be read (${r.error})`, { url });
    return null;
  };
  const held = new Map((await ctx.db.select().from(meetings).where(eq(meetings.councilId, source.id))).map((m) => [m.id, m]));
  const settled = (id: number, date: string) => ctx.args.again !== true && date < addDays(today(), -SETTLED_DAYS) && held.get(id)?.minutesPublished === true;
  const first = await read(source.from.page);
  if (!first) throw new PartialFailure(`${source.id}: its page of meetings could not be read`);

  const list: Listed[] = [];
  /** Every meeting on the pages, with those we don't read again. */
  const listed = new Map<number, number>();
  const names = new Map<number, { name: string; url: string }>();
  if (source.from.site === "tees-valley") {
    const page = source.from.page;
    for (const c of teesValleyCommittees(first, page)) {
      const html = await read(c.url);
      if (!html) continue;
      const committeeId = numberFor(`tees-valley:${c.slug}`);
      names.set(committeeId, { name: teesValleyName(c.slug), url: c.url });
      list.push(...teesValleyMeetings(html, c.url, committeeId).map((m) => ({ ...m, committeeId, sourceUrl: c.url })));
      for (const m of list) listed.set(m.id, m.committeeId);
    }
  } else {
    // The directory: groups of committees, committees, years, then a page for each meeting.
    const seen = new Set([source.from.page]);
    const records: Array<{ id: number; url: string; date: string | null; committeeId: number }> = [];
    const open = async (html: string, url: string, within: { id: number; title: string; url: string } | null): Promise<void> => {
      const shelf = hullShelf(html, url);
      if (within && shelf.records.length) names.set(within.id, { name: within.title, url: within.url });
      if (within) records.push(...shelf.records.map((r) => ({ ...r, committeeId: within.id })));
      for (const s of shelf.shelves) {
        if (seen.has(s.url)) continue;
        seen.add(s.url);
        const next = await read(s.url);
        if (next) await open(next, s.url, s.year && within ? within : s);
      }
    };
    await open(first, source.from.page, null);
    for (const r of records) listed.set(r.id, r.committeeId);
    for (const r of records) {
      if (r.date && (r.date < from || r.date > to || settled(r.id, r.date))) continue;
      const html = await read(r.url);
      const m = html ? hullMeeting(html, r.url, r.id) : null;
      if (m) list.push({ ...m, committeeId: r.committeeId, sourceUrl: r.url });
      else if (html) ctx.count("meetingsNotUnderstood");
    }
  }
  if (!names.size) throw new PartialFailure(`${source.id}: no committees were found on its page of meetings`);

  const named = { nameEn: authority.name, shortEn: authority.short };
  for (const [id, c] of names) {
    const row = { councilId: source.id, id, nameEn: c.name, kind: committeeKind(c.name, named), active: true, sourceUrl: c.url };
    await ctx.db.insert(committees).values(row).onConflictDoUpdate({ target: [committees.councilId, committees.id], set: row });
    ctx.count("committees");
  }
  let unread = 0;
  await mapLimit(
    list.filter((m) => m.date >= from && m.date <= to && !settled(m.id, m.date)),
    2,
    async (m) => {
      const hash = sha1(JSON.stringify([READER, m]));
      if (held.get(m.id)?.detailHash === hash) return ctx.count("unchanged");
      const items: Array<{ number: string; title: string; minutes: string }> = [];
      // Minutes that can't be read tonight are asked for again tomorrow. Until then the meeting stands with its links, unless it is held with its minutes already.
      const without = async (why: string) => {
        unread++;
        ctx.count(why);
        if (!held.get(m.id)?.minutesPublished) await store(ctx, source.id, { ...m, minutes: [] }, [], null);
      };
      for (const d of m.minutes) {
        const b = await fetchBytes(d.url);
        if (!b.ok) return without("minutesNotFetched");
        // A web page or a damaged file where the minutes should be is this meeting's trouble alone.
        const text = Buffer.from(b.bytes.subarray(0, 1024)).includes("%PDF") ? await minutesText(b.bytes).catch(() => null) : null;
        if (text === null) return without("minutesNotReadable");
        const found = paperItems(text);
        if (!found.length) ctx.count("minutesNotUnderstood");
        items.push(...found);
      }
      await store(ctx, source.id, m, items, hash);
      ctx.count("meetings");
    },
  );
  // A meeting given another day has a new entry, and one called off can leave the page. Its old entry goes too, but only
  // when every page was read and the committee still lists something: a page that comes out short takes nothing away.
  if (!pages.failed) {
    const still = new Set(listed.values());
    const gone = [...held.values()].filter((m) => m.date >= addDays(today(), -SETTLED_DAYS) && !m.minutesPublished && m.status !== REMOVED_STATUS && !listed.has(m.id) && still.has(m.committeeId));
    if (gone.length) {
      await ctx.db
        .update(meetings)
        .set({ status: REMOVED_STATUS, cancelled: true, detailHash: null })
        .where(and(eq(meetings.councilId, source.id), inArray(meetings.id, gone.map((m) => m.id))));
      ctx.count("meetingsRemoved", gone.length);
    }
  }
  if (pages.failed || unread) throw new PartialFailure(`${source.id}: ${pages.failed} pages and the minutes of ${unread} meetings could not be read`);
}

/** The words of a PDF of minutes, without the column that says who is to do what. Empty where leaving it out would cut words of the minutes too. */
async function minutesText(pdf: Uint8Array): Promise<string> {
  const { edge, cuts } = actionColumn(await pdfText(pdf, { places: true }));
  return edge !== null && cuts ? "" : pdfText(pdf, { within: edge ?? undefined });
}

async function store(ctx: JobContext, councilId: string, m: Listed, items: Array<{ number: string; title: string; minutes: string }>, hash: string | null): Promise<void> {
  const row = {
    councilId,
    id: m.id,
    committeeId: m.committeeId,
    date: m.date,
    startTime: m.time,
    status: m.status,
    cancelled: !goesAhead(m.status, m.date),
    location: m.location,
    agendaPublished: m.agenda,
    minutesPublished: m.minutes.length > 0,
    decisionsPublished: m.decisions,
    detailHash: hash,
    detailFetchedAt: new Date(),
    sourceUrl: m.sourceUrl,
    recordingUrl: m.recordingUrl,
  };
  const rows = items.map((i, n) => ({ councilId, id: numberFor(`${councilId}:${m.id}:${n + 1}`), meetingId: m.id, seq: n + 1, number: i.number, title: i.title, minutes: i.minutes }));
  const papers = new Map(m.documents.map((d) => [d.url, { councilId, id: numberFor(`${councilId}:${m.id}:${d.url}`), meetingId: m.id, title: d.title, url: d.url }]));
  const decided = rows.flatMap((r) => {
    const text = decisionOf({ title: r.title, minutes: r.minutes, decision: null });
    // "Resolved None" is how Hull and East Yorkshire says that an item had no decision.
    return text && !/^resolved:?\s*[-–]?\s*none\.?$/i.test(text.trim()) ? [{ councilId, meetingId: m.id, agendaItemId: r.id, text }] : [];
  });
  await ctx.db.transaction(async (tx) => {
    await tx.insert(meetings).values(row).onConflictDoUpdate({ target: [meetings.councilId, meetings.id], set: row });
    for (const t of [agendaItems, documents, decisions]) await tx.delete(t).where(and(eq(t.councilId, councilId), eq(t.meetingId, m.id)));
    if (rows.length) await tx.insert(agendaItems).values(rows);
    if (papers.size) await tx.insert(documents).values([...papers.values()]);
    if (decided.length) await tx.insert(decisions).values(decided);
  });
  ctx.count("decisions", decided.length);
}

/* Papers that a council's site publishes */

/** Each table, and how its rows are told to belong to the committees asked for. Every one is replaced whole. */
const COPIED: ReadonlyArray<[table: string, of: "committee" | "meeting"]> = [
  ["committees", "committee"],
  ["meetings", "committee"],
  ["agenda_items", "meeting"],
  ["documents", "meeting"],
  ["decisions", "meeting"],
  ["summaries", "meeting"],
];

/** Copies an authority's meetings out of the council's records that they came with. The council's own pages keep them too, as its website does. */
async function copyFromCouncil(ctx: JobContext, db: Db, id: string, from: { council: string; committees: number[] }): Promise<void> {
  const ids = sql.join(from.committees.map((c) => sql`${c}`), sql`, `);
  await db.transaction(async (tx) => {
    for (const [table, of] of COPIED) {
      const cols = await tx.execute<{ name: string }>(sql`
        select column_name as name from information_schema.columns
        where table_schema = ${SCHEMA} and table_name = ${table} and is_generated = 'NEVER'
          and column_name <> 'council_id' and coalesce(column_default, '') not like 'nextval(%' order by ordinal_position`);
      // What a summary cost was paid under the councils' cap, so it isn't counted again under this one.
      const kept = [...cols].map((c) => c.name).filter((c) => c !== "cost_pence");
      const names = sql.raw(kept.map((c) => `"${c}"`).join(", "));
      const theirs = sql.raw(kept.map((c) => `t."${c}"`).join(", "));
      const [to, at] = [sql.raw(`"${SCHEMA}"."${table}"`), sql.raw(`"public"."${table}"`)];
      const mine =
        of === "meeting"
          ? sql`t.meeting_id in (select m.id from public.meetings m where m.council_id = ${from.council} and m.committee_id in (${ids}))`
          : sql`${sql.raw(table === "committees" ? "t.id" : "t.committee_id")} in (${ids})`;
      await tx.execute(sql`delete from ${to} where council_id = ${id}`);
      const added = await tx.execute(sql`insert into ${to} (council_id, ${names}) select ${id}, ${theirs} from ${at} t where t.council_id = ${from.council} and ${mine} returning 1`);
      if (table === "meetings") ctx.count("meetingsCopied", added.length);
    }
  });
}
