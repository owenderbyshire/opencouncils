/**
 * Monthly overviews of each council: the state of things, its priorities,
 * what it has decided lately and what to watch for.
 *
 * Two steps per council. First, a search of the council's own website and
 * its nation's government and audit body only, for its corporate plan, budget
 * position and recent reports, keeping the exact text each result is cited
 * for. That reading is kept for three months, since a council's plan and
 * budget change slowly. Second, a write-up from that text, the council's
 * make-up, its records from the past three months held here and the agenda
 * for the next six weeks. Every point must cite at least one of those
 * sources, and every figure in it must appear in the text of a source it
 * cites; anything else is dropped.
 *
 * An overview never says what is to become of a council that may be merged or
 * replaced: the line at the top of its page does (src/lib/reorg-claims.ts).
 *
 * Order: councils where a seat has changed hands since theirs was written, so
 * that it doesn't disagree with the count beside it, or whose overview says what
 * is to become of them, then councils with no overview yet, then the ones whose
 * overview is oldest, the busiest first among equals. Spending: a run stops at its own
 * budget (--budget, pence) and at the overviews' monthly cap
 * (pipeline/lib/brief-budget.ts), whichever comes first, so when the cap is
 * reached the councils left over are first in line next month.
 *
 *   pnpm pipeline council-briefs [--council manchester] [--force] [--budget 120] [--limit 5] [--minutes 20] [--dry]
 */
import Anthropic from "@anthropic-ai/sdk";
import { sql } from "drizzle-orm";
import { z } from "zod";
import { COUNCILS, type CouncilConfig } from "../../data/curated/councils";
import { electionFor } from "../../data/curated/elections";
import { saidNo } from "../../data/curated/records-sites";
import { councilBriefs } from "../../src/db/schema";
import { AI_MODEL, cachedSystem } from "../../src/lib/ai/config";
import { COUNCIL_BRIEF_SECTIONS, type CouncilBriefContent, type CouncilBriefSource } from "../../src/lib/council-brief";
import { withoutOrphans, type BriefPoint } from "../../src/lib/topic-brief";
import { speaksOfPastAsToCome } from "../../src/lib/days-named";
import { balanceOf } from "../../src/lib/largest-group";
import { mainMeeting } from "../../src/lib/main-committees";
import { readableContent, readableDigits } from "../../src/lib/readable-digits";
import { atStart, partyName, partySubject } from "../../src/lib/parties";
import { reorgAreaOf } from "../../src/lib/reorganisation";
import { councilOverview } from "../../src/lib/reorg-claims";
import { seatGroups, type PartySeatsRow } from "../../src/lib/seats";
import { currentSeatsQuery } from "../../src/lib/seats-query";
import { formatList } from "../../src/i18n/format";
import { BRIEFS_MONTHLY_BUDGET_GBP, briefRoom, callPence, recordBriefSpend } from "../lib/brief-budget";
import { PartialFailure, type Job, type JobContext } from "../lib/job";
import { argNumber, argString } from "../lib/util";
import { numbersSupported } from "../sources/ldp";

const MODEL = process.env.BRIEF_MODEL || AI_MODEL;
const PAST_DAYS = 90;
const AHEAD_DAYS = 42;
/** Days a council's website reading is kept before it is read again. */
const WEB_DAYS = 90;
/** Pence a run may spend unless told otherwise. */
const RUN_BUDGET_PENCE = 120;
/** Minutes after which a run starts no more overviews, so the nightly run's later jobs are never held up. */
const RUN_MINUTES = 20;
/** A council needs this many records in the past three months to get an overview. */
const MIN_RECORDS = 3;
/** What each overview was told about the council's seats (f1), by council, to see when they have changed since. */
const FACTS = "council-briefs:facts";
/** Days before an overview is written again for a change of seats, so that a list that comes and goes can't use up the month's money. */
const AGAIN_DAYS = 3;
/** Each nation's government and audit body, searched beside the council's own website. England has no single audit body for councils. */
const OFFICIAL: Record<string, { domains: string[]; names: string }> = {
  England: { domains: ["gov.uk"], names: "the UK Government (including any Best Value notice or exceptional financial support)" },
  Scotland: { domains: ["audit.scot", "gov.scot"], names: "Audit Scotland and the Accounts Commission" },
  Wales: { domains: ["audit.wales", "gov.wales"], names: "Audit Wales" },
  "Northern Ireland": { domains: ["niauditoffice.gov.uk", "communities-ni.gov.uk"], names: "the Northern Ireland Audit Office" },
};
/** Told to the writer about a council that may be replaced. What it says of that all the same is taken out (src/lib/reorg-claims.ts). */
const NOT_ITS_FUTURE =
  "The council's page already says what local government reorganisation may mean for it, from a list we keep by hand. So never say whether, when or into what the council will be replaced, even where a source does: such sources are often out of date. What its own records (r…, u…) say it did about reorganisation can go in.";
/** Agenda items that are the same at every meeting. */
const ROUTINE = /apolog|declarations? of interest|minutes of|^minutes$|urgent (business|items?)|exclusion of|date of (the )?next|chair'?s? announce|public questions|^welcome|any other business|forward work programme/i;

const POINTS = {
  type: "array",
  items: {
    type: "object",
    additionalProperties: false,
    required: ["en", "sources"],
    properties: {
      en: { type: "string", description: "One or two short, plain English sentences. British English, no em dashes, no opinion." },
      sources: { type: "array", items: { type: "string" }, description: "The ids (f…, r…, u…, w…) of the sources this point rests on. At least one." },
    },
  },
} as const;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "priorities", "recent", "watch"],
  properties: {
    summary: { ...POINTS.items, description: "Two sentences: who runs the council (from f1) and the main thing going on there now." },
    priorities: { ...POINTS, description: "Two to four points on the council's own stated priorities: its corporate plan or council plan, from the council's website (w…). Each point names a priority in the council's words; a point that only says the council has priorities, or how many, is left out. Empty if the sources don't say." },
    recent: { ...POINTS, description: "Two to four points on the most significant things the council decided in the past three months, from its records (r…). Say what was decided and by which body." },
    watch: {
      ...POINTS,
      description:
        "Two to four points on what to watch for: decisions coming up on the agenda (u…), and pressures the official sources describe, such as a budget gap or an auditor's finding (w…). Give dates where the sources do. Where they give none, leave the date out without saying so.",
    },
  },
} as const;

const Point = z.object({ en: z.string(), sources: z.array(z.string()) });
const Output = z.object({ summary: Point, priorities: z.array(Point), recent: z.array(Point), watch: z.array(Point) });

const SYSTEM = `You write a short monthly overview of one UK council for members of the public who know nothing about councils. Plain language, British English. Neutral: report what the sources say, never judge, predict or recommend, and never describe a party or councillor favourably or unfavourably, and never compare the council with another. Explain a term where you use it (Cabinet, scrutiny, call-in). Use only the sources given; every point cites the ids of the sources it rests on, and every figure in a point must appear in a source it cites. If the sources don't support a section, give fewer points or none. Today's date is given: a source may be older, so never write of a day that has passed as still to come. It is read for weeks after it is written, so name the month or year you mean: never "this month", "last month", "this year" or "next year". Each point is checked by itself and may be left out, so each must make sense alone: never open one with "The same meeting" or "It also".`;

interface Src extends CouncilBriefSource {
  text: string;
}

/**
 * Who sits on the council, counted exactly as the chamber diagram on its page
 * counts them (src/lib/seats.ts), so the overview's figures match the chart:
 * by party, with seats that have no councillor listed shown as such.
 */
export function seatsFact(name: string, rows: PartySeatsRow[], size: number | null): string {
  const { groups, listed, vacant } = seatGroups(rows, size);
  if (!listed) return "";
  if (!groups.length) return `${name} Council lists ${listed} councillors. Its list gives no party for them.`;
  const parts = groups.map((g) => `${partyName("en", g.partyId, g.label)} ${g.seats}`).join(", ");
  const empty = vacant === 1 ? " 1 seat has no councillor listed." : vacant > 1 ? ` ${vacant} seats have no councillor listed.` : "";
  return `${name} Council has ${listed + vacant} seats. By party or group: ${parts}.${empty}`;
}

const KIND_EN: Record<string, string> = { majority: "has a majority, led by", minority: "runs it without a majority:", noc: "no party has a majority; it is led by", disputed: "sources differ on who leads it; the largest group is" };

/**
 * Who has the most seats, in the words the council's page uses beside its
 * chart (src/lib/balance-words.ts, whose test holds the two together). Empty
 * when nothing certain can be said.
 */
export function largestFact(rows: PartySeatsRow[], size: number | null = null): string {
  const top = balanceOf(rows, size);
  if (!top) return "";
  if (top.kind === "unrecorded") return `The council's own list gives no party for ${top.seats} of its ${top.total} councillors.`;
  if (top.kind === "level") return `${atStart(formatList("en", top.groups.map((g) => partySubject(g.partyId, g.label).name)))} are level as the largest groups, with ${top.seats} of the ${top.total} seats each.`;
  if (top.partyId === "ind") {
    if (top.seats === top.total) return `Independents hold all ${top.total} seats.`;
    return top.majority
      ? `Independents hold most of the seats, ${top.seats} of the ${top.total}.`
      : `Independents hold ${top.seats} of the ${top.total} seats, more than any party. No party has a majority.`;
  }
  const who = partySubject(top.partyId, top.label);
  const verb = top.majority ? (who.plural ? "have a majority" : "has a majority") : who.plural ? "are the largest group" : "is the largest group";
  return `${atStart(who.name)} ${verb}, with ${top.seats} of the ${top.total} seats${top.majority ? "" : " and no majority"}.`;
}

/**
 * f1: who sits on the council and who runs it, counted as the chamber diagram beside the overview counts them. An overview is
 * written again when this changes, so new wording here has every one of them written again.
 */
async function councilFacts(ctx: JobContext, c: CouncilConfig): Promise<string> {
  const seats = [...(await ctx.db.execute<PartySeatsRow>(currentSeatsQuery(c.id)))].map((r) => ({ ...r, seats: Number(r.seats) }));
  const e = electionFor(c.id);
  const [counted] = await ctx.db.execute<{ seats: number }>(sql`select seats from council_compositions where council_id = ${c.id} order by year desc limit 1`);
  const size = e?.election2022.total ?? (counted ? Number(counted.seats) : null);
  return [
    seatsFact(c.shortEn, seats, size),
    e ? `Control: ${KIND_EN[e.control.kind] ?? ""} ${e.control.party === "ind" ? "independent councillors" : partyName("en", e.control.party, e.control.party)}.` : largestFact(seats, size),
    e?.noteEn ?? "",
  ]
    .filter(Boolean)
    .join(" ");
}

/**
 * Whether a seat has changed hands since an overview was written, so that it
 * disagrees with the count beside it. `told` is what it was written from. One
 * from before that was kept is judged by its own "15 of the 47 seats".
 */
export function outOfStep(told: string | undefined, summary: string | null, today: string): boolean {
  if (!today) return false;
  if (told !== undefined) return told !== today;
  const said = summary?.match(/\b\d+ of (?:the |its )?\d+ seats\b/)?.[0];
  return said !== undefined && !numbersSupported(said, today);
}

/**
 * The order councils are written in: out of step with the seats first, then
 * none yet, then the oldest overview, the busiest first among equals. Pure,
 * so it can be tested.
 */
export function briefOrder(rows: { id: string; records: number; last: string | null; stale?: boolean }[]): string[] {
  return [...rows]
    .sort((a, b) => Number(b.stale ?? false) - Number(a.stale ?? false) || (a.last ?? "").localeCompare(b.last ?? "") || b.records - a.records || a.id.localeCompare(b.id))
    .map((r) => r.id);
}

const webKey = (councilId: string) => `council-briefs:web:${councilId}`;

export const councilBriefsJob: Job = {
  name: "council-briefs",
  description: "Monthly overviews of each council: priorities, recent decisions and what to watch",
  async run(ctx) {
    if (ctx.args.show === true) {
      // How much the latest overviews hold. They are read on the site itself: the log is public.
      const rows = await ctx.db.execute<{ council_id: string; month: string; content: CouncilBriefContent }>(sql`
        select distinct on (council_id) council_id, month, content from council_briefs order by council_id, month desc`);
      for (const r of rows) ctx.log(`${r.council_id} ${r.month}: ${COUNCIL_BRIEF_SECTIONS.map((k) => `${r.content[k].length} ${k}`).join(", ")}, ${r.content.sources.length} sources`);
      return;
    }
    const dry = ctx.args.dry === true;
    if (!dry && !process.env.ANTHROPIC_API_KEY) {
      ctx.log("no ANTHROPIC_API_KEY; skipping");
      return;
    }
    const client = dry ? null : new Anthropic();
    const month = new Date().toISOString().slice(0, 7);
    const only = argString(ctx.args, "council");
    let budget = argNumber(ctx.args, "budget") ?? RUN_BUDGET_PENCE;
    let left = argNumber(ctx.args, "limit") ?? Infinity;
    const minutes = argNumber(ctx.args, "minutes") ?? RUN_MINUTES;
    const stopAt = Date.now() + minutes * 60_000;
    const problems: string[] = [];
    const today = new Date().toISOString().slice(0, 10);
    const from = new Date(Date.now() - PAST_DAYS * 86_400_000).toISOString().slice(0, 10);
    const until = new Date(Date.now() + AHEAD_DAYS * 86_400_000).toISOString().slice(0, 10);

    // Councils with enough on record, the month each was last written, and whether its seats have changed since.
    // None for a council that has said no to us: part of an overview comes from its website.
    const byId = new Map(COUNCILS.filter((x) => x.active && !saidNo(x.id)).map((x) => [x.id, x]));
    const active = await ctx.db.execute<{ id: string; records: number }>(sql`
      select s.council_id as id, count(*)::int as records
      from search_items s
      where s.date >= ${from}::date and s.date <= current_date and (s.decided_en is not null or s.decision is not null or s.headline_en is not null)
      group by 1 having count(*) >= ${MIN_RECORDS}`);
    const written = await ctx.db.execute<{ id: string; month: string; content: CouncilBriefContent; day: string; days: number }>(sql`
      select distinct on (council_id) council_id as id, month, content, created_at::date::text as day, (extract(epoch from now() - created_at) / 86400)::float8 as days
      from council_briefs order by council_id, month desc`);
    const latest = new Map([...written].map((b) => [b.id, b]));
    const told = (await ctx.getState<Record<string, string>>(FACTS)) ?? {};
    const standing: { id: string; records: number; last: string | null; seatsChanged: boolean; saysItsFuture: boolean; stale: boolean }[] = [];
    for (const { id, records } of active) {
      const c = byId.get(id);
      if (!c || (only && id !== only)) continue;
      const b = latest.get(id);
      const seatsChanged = b !== undefined && b.days >= AGAIN_DAYS && outOfStep(told[id], b.content.summary?.en ?? null, await councilFacts(ctx, c));
      const saysItsFuture = b !== undefined && councilOverview(id, b.content, b.day) !== b.content;
      standing.push({ id, records, last: b?.month ?? null, seatsChanged, saysItsFuture, stale: seatsChanged || saysItsFuture });
    }
    const waiting = standing.filter((r) => ctx.args.force === true || r.last !== month || r.stale);
    ctx.count("alreadyWritten", standing.length - waiting.length);
    ctx.count("seatsChanged", standing.filter((r) => r.seatsChanged).length);
    ctx.count("saysItsFuture", standing.filter((r) => r.saysItsFuture).length);
    ctx.count("waiting", waiting.length);

    for (const id of briefOrder(waiting)) {
      const c = byId.get(id)!;
      if (budget <= 0 || left <= 0) break;
      if (Date.now() > stopAt) {
        ctx.log(`out of time after ${minutes} minutes; the rest wait for the next run`);
        break;
      }
      if (!dry && (await briefRoom(ctx, month)) <= 0) {
        ctx.warn(`the overviews' cap of £${BRIEFS_MONTHLY_BUDGET_GBP} for ${month} is reached; ${c.id} and any after it wait for next month`);
        break;
      }
      left -= 1;

      const facts = await councilFacts(ctx, c);
      const sources: Src[] = facts
        ? [{ id: "f1", kind: "fact", title: `${c.shortEn}: councillors and control`, url: electionFor(c.id)?.controlSources?.[0] ?? (c.website || null), meetingId: null, date: today, text: facts }]
        : [];

      // r…: what it decided lately, the main committees first.
      const records = await ctx.db.execute<{ m: number; d: string; kind: string; title: string; headline: string | null; decided: string | null; decision: string | null }>(sql`
        select i.meeting_id as m, i.date::text as d, i.committee_kind as kind, i.title, i.headline_en as headline, i.decided_en as decided, i.decision
        from search_items i join committees k on k.council_id = i.council_id and k.id = i.committee_id
        where i.council_id = ${c.id} and i.date >= ${from}::date and i.date <= current_date
          and (i.decided_en is not null or i.decision is not null or i.headline_en is not null)
        order by ${mainMeeting(sql`k`)} desc, i.date desc limit 50`);
      sources.push(
        ...records.map((r, i) => ({
          id: `r${i + 1}`,
          kind: "record" as const,
          title: r.headline || r.title,
          url: null,
          meetingId: Number(r.m),
          date: r.d,
          text: `${r.kind} meeting, ${r.d}: ${r.headline || r.title}. ${(r.decided || r.decision || "").slice(0, 500)}`,
        })),
      );

      // u…: what's coming up on the agenda.
      const upcoming = await ctx.db.execute<{ m: number; d: string; committee: string; kind: string; title: string }>(sql`
        select a.meeting_id as m, mt.date::text as d, co.name_en as committee, co.kind, a.title
        from agenda_items a
        join meetings mt on mt.council_id = a.council_id and mt.id = a.meeting_id
        join committees co on co.council_id = mt.council_id and co.id = mt.committee_id
        where a.council_id = ${c.id} and mt.date > current_date and mt.date <= ${until}::date and not mt.cancelled and not a.is_restricted
          and ${mainMeeting(sql`co`)}
        order by mt.date, a.id limit 120`);
      sources.push(
        ...upcoming
          .filter((u) => !ROUTINE.test(u.title))
          .slice(0, 40)
          .map((u, i) => ({ id: `u${i + 1}`, kind: "upcoming" as const, title: u.title, url: null, meetingId: Number(u.m), date: u.d, text: `On the agenda of ${u.committee} (${u.kind}), ${u.d}: ${u.title}` })),
      );

      // w…: the council's own plans and position, read within the past three months.
      const kept = await ctx.getState<{ at: string; sources: Src[] }>(webKey(c.id));
      const fresh = kept && kept.at >= new Date(Date.now() - WEB_DAYS * 86_400_000).toISOString().slice(0, 10) ? kept : null;
      if (dry || !client) {
        const chars = sources.reduce((n, s) => n + s.text.length, 0);
        ctx.log(`${c.id}: ${records.length} records, ${sources.filter((s) => s.kind === "upcoming").length} agenda items, about ${Math.round(chars / 4)} tokens; website ${fresh ? `read ${fresh.at}` : "to be read"}; nothing sent`);
        continue;
      }

      let pence = 0;
      try {
        if (fresh) {
          sources.push(...readableContent(fresh.sources));
          ctx.count("webKept");
        } else {
          // Step 1: from official sites only.
          const official = OFFICIAL[c.nation] ?? OFFICIAL.England;
          const domain = c.website ? new URL(c.website).hostname.replace(/^www\./, "") : null;
          const ask = (domains: string[]) =>
            client.messages.create({
              model: MODEL,
              max_tokens: 3000,
              tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 4, allowed_domains: domains }],
              messages: [
                {
                  role: "user",
                  content: `Today is ${today}. Find, for ${c.nameEn}: its current corporate plan or council plan (its stated priorities); its budget position for this year and next, including any budget gap and council tax decisions; and anything ${official.names} has published about it in the past year. Write brief factual notes, citing each source.`,
                },
              ],
            });
          // Some council sites refuse the search tool: then official sources only.
          const research = await (domain ? ask([domain, ...official.domains]) : ask(official.domains)).catch((err: Error) => {
            if (!domain || !/not accessible/i.test(err.message)) throw err;
            ctx.warn(`${c.id}: its website refuses the search tool; using official sources only`);
            return ask(official.domains);
          });
          pence += callPence(MODEL, research.usage);
          const web = new Map<string, Src>();
          for (const block of research.content) {
            if (block.type !== "text" || !block.citations) continue;
            for (const cit of block.citations) {
              if (cit.type !== "web_search_result_location") continue;
              const had = web.get(cit.url);
              const said = readableDigits(cit.cited_text);
              if (had) {
                if (!had.text.includes(said)) had.text += ` … ${said}`;
              } else web.set(cit.url, { id: `w${web.size + 1}`, kind: "web", title: readableDigits(cit.title ?? cit.url), url: cit.url, meetingId: null, date: null, text: said });
            }
          }
          sources.push(...web.values());
          ctx.count("webSources", web.size);
          await ctx.setState(webKey(c.id), { at: today, sources: [...web.values()] });
        }

        if (sources.length < 3) {
          ctx.log(`${c.id}: too few sources this month`);
          continue;
        }

        // Step 2: the overview, from the sources only.
        const listing = sources.map((s) => `[${s.id}] ${s.kind === "web" ? `${s.title} (${s.url}): ` : ""}${s.text}`).join("\n");
        const reply = await client.messages
          .stream({
            model: MODEL,
            max_tokens: 6000,
            system: cachedSystem(SYSTEM),
            messages: [{ role: "user", content: `Council: ${c.nameEn} (${c.nation}). Today is ${today}. Council records cover ${from} to today; the agenda covers the next six weeks.${reorgAreaOf(c.id) ? ` ${NOT_ITS_FUTURE}` : ""}\n\nSources:\n${listing}` }],
            output_config: { format: { type: "json_schema", schema: SCHEMA } },
          })
          .finalMessage();
        pence += callPence(MODEL, reply.usage);
        const block = reply.content.find((b) => b.type === "text");
        const parsed = Output.safeParse(JSON.parse(block && block.type === "text" ? block.text : "{}"));
        if (!parsed.success) {
          problems.push(`${c.id}: reply didn't match the schema`);
          continue;
        }

        const cited = new Map(sources.map((s) => [s.id, s]));
        // English only here: the Welsh field holds the same words, so the stored shape matches the Welsh site's.
        const check = (p: { en: string; sources: string[] }): BriefPoint | null => {
          const ids = p.sources.filter((x) => cited.has(x));
          const text = ids.map((x) => cited.get(x)!.text).join(" ");
          const en = p.en.trim();
          const outOfDate = speaksOfPastAsToCome(en, today);
          if (outOfDate) ctx.count("pointsOutOfDate");
          const ok = ids.length > 0 && en.length > 20 && !/—/.test(en) && !outOfDate && numbersSupported(en, text);
          if (!ok) ctx.count("pointsDropped");
          return ok ? { en, cy: en, sources: ids } : null;
        };
        const keep = (ps: { en: string; sources: string[] }[]) => withoutOrphans(ps.map(check)).slice(0, 4);
        const content: CouncilBriefContent = {
          summary: check(parsed.data.summary),
          priorities: keep(parsed.data.priorities),
          recent: keep(parsed.data.recent),
          watch: keep(parsed.data.watch),
          sources: [],
          recordsFrom: from,
        };
        const used = new Set([content.summary, ...content.priorities, ...content.recent, ...content.watch].flatMap((p) => p?.sources ?? []));
        content.sources = sources.filter((s) => used.has(s.id)).map((s) => ({ id: s.id, kind: s.kind, title: s.title, url: s.url, meetingId: s.meetingId, date: s.date }));
        const overview = councilOverview(c.id, content, today);
        if (overview !== content) ctx.count("futureLeftOut");
        if (!overview.summary && !overview.priorities.length && !overview.recent.length && !overview.watch.length) {
          problems.push(`${c.id}: every point was dropped`);
          continue;
        }

        await ctx.db
          .insert(councilBriefs)
          .values({ councilId: c.id, month, content: overview, model: MODEL, costPence: pence })
          .onConflictDoUpdate({ target: [councilBriefs.councilId, councilBriefs.month], set: { content: overview, model: MODEL, costPence: pence, createdAt: new Date() } });
        told[c.id] = facts;
        await ctx.setState(FACTS, told);
        ctx.count("written");
        ctx.log(`${c.id}: written for ${pence.toFixed(1)}p`);
        ctx.touched.add("councils");
      } catch (err) {
        const msg = (err as Error).message;
        problems.push(`${c.id}: ${msg.slice(0, 200)}`);
        if (/credit balance/i.test(msg)) break;
      } finally {
        budget -= pence;
        await recordBriefSpend(ctx, month, pence);
        ctx.count("pence", Math.round(pence));
      }
    }
    if (problems.length) throw new PartialFailure(problems.join("; "));
  },
};
