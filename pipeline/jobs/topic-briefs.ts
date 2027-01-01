/**
 * Monthly overviews of each topic across the UK's councils (data/curated/topics.ts):
 * what's happening, the pressing issues, and the policy context.
 *
 * Two steps per topic. First, a search of official sites only (the four
 * governments, Parliament, the audit bodies and the Local Government
 * Association) for current policy, keeping the exact text each result is
 * cited for. Second, a write-up from that text and the past six weeks of
 * council records on the topic held here, a few from each council so no one
 * council fills the page. Every point must cite at least one of those sources,
 * and every figure in it must appear in the text of a source it cites;
 * anything else is dropped.
 *
 * Spending: a run stops at its own budget (--budget, pence) and at the
 * overviews' monthly cap (pipeline/lib/brief-budget.ts), whichever comes first.
 *
 *   pnpm pipeline topic-briefs [--topic housing] [--force] [--budget 60] [--minutes 15] [--dry]
 */
import Anthropic from "@anthropic-ai/sdk";
import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { TOPICS } from "../../data/curated/topics";
import { topicBriefs } from "../../src/db/schema";
import { AI_MODEL, cachedSystem } from "../../src/lib/ai/config";
import { speaksOfPastAsToCome } from "../../src/lib/days-named";
import { leadMeeting, mainMeeting } from "../../src/lib/main-committees";
import { readableDigits } from "../../src/lib/readable-digits";
import { BRIEF_SECTIONS, withoutOrphans, type BriefPoint, type BriefSource, type TopicBriefContent } from "../../src/lib/topic-brief";
import { COUNCILS } from "../../data/curated/councils";
import { withoutReorganisation } from "../../src/lib/reorg-claims";
import { BRIEFS_MONTHLY_BUDGET_GBP, briefRoom, callPence, recordBriefSpend } from "../lib/brief-budget";
import { PartialFailure, type Job } from "../lib/job";
import { argNumber, argString } from "../lib/util";
import { numbersSupported } from "../sources/ldp";

const MODEL = process.env.BRIEF_MODEL || AI_MODEL;
/** Official sites only. A domain covers its subdomains (committees.parliament.uk, commonslibrary.parliament.uk). */
const DOMAINS = ["gov.uk", "parliament.uk", "nao.org.uk", "local.gov.uk", "gov.scot", "audit.scot", "gov.wales", "audit.wales", "communities-ni.gov.uk", "niauditoffice.gov.uk"];
const DAYS = 45;
/** Records from any one council, so the overview covers the country. */
const PER_COUNCIL = 2;
/** Pence a run may spend unless told otherwise: about three topics a night, so all are written within a week. */
const RUN_BUDGET_PENCE = 60;
/** Minutes after which a run starts no more overviews, so the nightly run's later jobs are never held up. */
const RUN_MINUTES = 15;

const POINTS = {
  type: "array",
  items: {
    type: "object",
    additionalProperties: false,
    required: ["en", "sources"],
    properties: {
      en: { type: "string", description: "One or two short, plain English sentences. British English, no em dashes, no opinion." },
      sources: { type: "array", items: { type: "string" }, description: "The ids (r…, w…) of the sources this point rests on. At least one." },
    },
  },
} as const;

const SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "happening", "issues", "policy"],
  properties: {
    summary: { ...POINTS.items, description: "Two sentences: what councils across the UK have been doing on this topic in the weeks the records cover." },
    happening: { ...POINTS, description: "Two to four points on what councils have been deciding and discussing, from the council records (r…). Name the councils. Say what was decided." },
    issues: { ...POINTS, description: "Two to four points on the pressures that come up repeatedly in the records and official sources: costs, demand, shortages, deadlines." },
    policy: { ...POINTS, description: "Two to four points on the national policy context from the official sources (w…): laws, funding, targets, reviews. Say which nation each applies to. Empty if the sources give none." },
  },
} as const;

const Point = z.object({ en: z.string(), sources: z.array(z.string()) });
const Output = z.object({ summary: Point, happening: z.array(Point), issues: z.array(Point), policy: z.array(Point) });

const SYSTEM = `You write a short monthly briefing on one topic across the UK's councils, for members of the public, journalists and officials. Plain language, British English. Neutral: report what the sources say, never judge, predict or recommend, and never say one council is doing better or worse than another. Local government is devolved: say which nation a law, fund or target applies to. Use only the sources given; every point cites the ids of the sources it rests on, and every figure in a point must appear in a source it cites. If the sources don't support a section, give fewer points or none. Today's date is given: a source may be older, so never write of a day that has passed as still to come. It is read for weeks after it is written, so name the month or year you mean: never "this month", "this year" or "next year". Each point is checked by itself and may be left out, so each must make sense alone: never open one with "The same meeting" or "It also".`;

interface Src extends BriefSource {
  text: string;
}

export const topicBriefsJob: Job = {
  name: "topic-briefs",
  description: "Monthly overviews of each topic: what's happening, pressing issues and policy context",
  async run(ctx) {
    if (ctx.args.show === true) {
      // How much the latest overviews hold. They are read on the site itself: the log is public.
      const rows = await ctx.db.execute<{ topic: string; month: string; content: TopicBriefContent }>(sql`
        select distinct on (topic) topic, month, content from topic_briefs order by topic, month desc`);
      for (const r of rows) ctx.log(`${r.topic} ${r.month}: ${BRIEF_SECTIONS.map((k) => `${r.content[k].length} ${k}`).join(", ")}, ${r.content.sources.length} sources`);
      return;
    }
    const dry = ctx.args.dry === true;
    if (!dry && !process.env.ANTHROPIC_API_KEY) {
      ctx.log("no ANTHROPIC_API_KEY; skipping");
      return;
    }
    const client = dry ? null : new Anthropic();
    const today = new Date().toISOString().slice(0, 10);
    const month = today.slice(0, 7);
    const only = argString(ctx.args, "topic");
    let budget = argNumber(ctx.args, "budget") ?? RUN_BUDGET_PENCE;
    const minutes = argNumber(ctx.args, "minutes") ?? RUN_MINUTES;
    const stopAt = Date.now() + minutes * 60_000;
    const problems: string[] = [];
    const councilName = new Map(COUNCILS.map((c) => [c.id, c.shortEn]));

    for (const topic of TOPICS.filter((t) => !only || t.slug === only)) {
      if (budget <= 0) break;
      if (Date.now() > stopAt) {
        ctx.log(`out of time after ${minutes} minutes; the rest wait for the next run`);
        break;
      }
      const [had] = await ctx.db.select({ id: topicBriefs.id }).from(topicBriefs).where(and(eq(topicBriefs.topic, topic.slug), eq(topicBriefs.month, month)));
      if (had && ctx.args.force !== true) {
        ctx.count("alreadyWritten");
        continue;
      }
      if (!dry && (await briefRoom(ctx, month)) <= 0) {
        ctx.warn(`the overviews' cap of £${BRIEFS_MONTHLY_BUDGET_GBP} for ${month} is reached; ${topic.slug} and any after it wait for next month`);
        break;
      }
      const from = new Date(Date.now() - DAYS * 86_400_000).toISOString().slice(0, 10);

      // Council records on the topic with something said in plain words: a few from each council, the main committees first.
      const records = await ctx.db.execute<{ c: string; m: number; d: string; kind: string; title: string; headline: string | null; decided: string | null; decision: string | null }>(sql`
        select c, m, d, kind, title, headline, decided, decision from (
          select i.council_id as c, i.meeting_id as m, i.date::text as d, i.date, i.committee_kind as kind, i.title, i.headline_en as headline, i.decided_en as decided, i.decision,
            ${mainMeeting(sql`k`)} as main, row_number() over (partition by i.council_id order by ${leadMeeting(sql`k`)} desc, (i.decided_en is not null) desc, i.date desc) as n
          from search_items i join committees k on k.council_id = i.council_id and k.id = i.committee_id
          where i.topics @> array[${topic.slug}]::text[] and i.date >= ${from}::date and i.date <= current_date
            and (i.headline_en is not null or i.decided_en is not null)
        ) x where n <= ${PER_COUNCIL}
        order by main desc, date desc limit 60`);
      const sources: Src[] = records.map((r, i) => ({
        id: `r${i + 1}`,
        kind: "record" as const,
        title: r.headline || r.title,
        url: null,
        councilId: r.c,
        meetingId: Number(r.m),
        date: r.d,
        text: `${councilName.get(r.c) ?? r.c} (${r.kind}, ${r.d}): ${r.headline || r.title}. ${(r.decided || r.decision || "").slice(0, 500)}`,
      }));
      if (!records.length) {
        ctx.log(`${topic.slug}: no council records since ${from}; nothing written`);
        continue;
      }
      if (dry || !client) {
        const chars = sources.reduce((n, s) => n + s.text.length, 0);
        ctx.log(`${topic.slug}: ${records.length} records from ${new Set(records.map((r) => r.c)).size} councils, about ${Math.round(chars / 4)} tokens of records; nothing sent`);
        continue;
      }

      let pence = 0;
      try {
        // Step 1: official sources on the policy context, with the text each is cited for.
        const research = await client.messages.create({
          model: MODEL,
          max_tokens: 4000,
          tools: [{ type: "web_search_20250305", name: "web_search", max_uses: 4, allowed_domains: DOMAINS }],
          messages: [
            {
              role: "user",
              content: `Today is ${today}. Find the current national policy context for this topic as it affects councils in England, Scotland, Wales and Northern Ireland: ${topic.en} (${topic.noteEn}). Look for government announcements, laws and funding, parliamentary committee reports, and reports from the audit bodies or the Local Government Association, from the past six months. Write brief factual notes, citing each source and saying which nation it applies to.`,
            },
          ],
        });
        pence += callPence(MODEL, research.usage);
        const web = new Map<string, Src>();
        for (const block of research.content) {
          if (block.type !== "text" || !block.citations) continue;
          for (const c of block.citations) {
            if (c.type !== "web_search_result_location") continue;
            const had = web.get(c.url);
            const said = readableDigits(c.cited_text);
            if (had) {
              if (!had.text.includes(said)) had.text += ` … ${said}`;
            } else
              web.set(c.url, { id: `w${web.size + 1}`, kind: "web", title: readableDigits(c.title ?? c.url), url: c.url, councilId: null, meetingId: null, date: null, text: said });
          }
        }
        sources.push(...web.values());
        ctx.count("webSources", web.size);

        // Step 2: the briefing, from the sources only.
        const listing = sources.map((s) => `[${s.id}] ${s.kind === "web" ? `${s.title} (${s.url}): ` : ""}${s.text}`).join("\n");
        const reply = await client.messages
          .stream({
            model: MODEL,
            max_tokens: 6000,
            system: cachedSystem(SYSTEM),
            messages: [{ role: "user", content: `Topic: ${topic.en}. ${topic.noteEn}\nToday is ${today}. Council records cover ${from} to today.\n\nSources:\n${listing}` }],
            output_config: { format: { type: "json_schema", schema: SCHEMA } },
          })
          .finalMessage();
        pence += callPence(MODEL, reply.usage);
        const block = reply.content.find((b) => b.type === "text");
        const parsed = Output.safeParse(JSON.parse(block && block.type === "text" ? block.text : "{}"));
        if (!parsed.success) {
          problems.push(`${topic.slug}: reply didn't match the schema`);
          continue;
        }

        const byId = new Map(sources.map((s) => [s.id, s]));
        // English only here: the Welsh field holds the same words, so the stored shape matches the Welsh site's.
        const check = (p: { en: string; sources: string[] }): BriefPoint | null => {
          const cited = p.sources.filter((id) => byId.has(id));
          const text = cited.map((id) => byId.get(id)!.text).join(" ");
          const en = p.en.trim();
          const outOfDate = speaksOfPastAsToCome(en, today);
          if (outOfDate) ctx.count("pointsOutOfDate");
          const ok = cited.length > 0 && en.length > 20 && !/—/.test(en) && !outOfDate && numbersSupported(en, text);
          if (!ok) ctx.count("pointsDropped");
          return ok ? { en, cy: en, sources: cited } : null;
        };
        const keep = (ps: { en: string; sources: string[] }[]) => withoutOrphans(ps.map(check)).slice(0, 4);
        const content: TopicBriefContent = {
          summary: check(parsed.data.summary),
          happening: keep(parsed.data.happening),
          issues: keep(parsed.data.issues),
          policy: keep(parsed.data.policy),
          sources: [],
          recordsFrom: from,
        };
        // Keep only the sources that something cites.
        const used = new Set([content.summary, ...content.happening, ...content.issues, ...content.policy].flatMap((p) => p?.sources ?? []));
        content.sources = sources.filter((s) => used.has(s.id)).map((s) => ({ id: s.id, kind: s.kind, title: s.title, url: s.url, councilId: s.councilId, meetingId: s.meetingId, date: s.date }));
        // Where the reorganisation of councils stands is told on its own page, kept by hand.
        const overview = withoutReorganisation(content, BRIEF_SECTIONS, month);
        if (overview !== content) ctx.count("reorganisationLeftOut");
        if (!overview.summary && !overview.happening.length && !overview.issues.length && !overview.policy.length) {
          problems.push(`${topic.slug}: every point was dropped`);
          continue;
        }

        await ctx.db
          .insert(topicBriefs)
          .values({ topic: topic.slug, month, content: overview, model: MODEL, costPence: pence })
          .onConflictDoUpdate({ target: [topicBriefs.topic, topicBriefs.month], set: { content: overview, model: MODEL, costPence: pence, createdAt: new Date() } });
        ctx.count("written");
        ctx.touched.add("topics");
      } catch (e) {
        const msg = (e as Error).message;
        problems.push(`${topic.slug}: ${msg.slice(0, 200)}`);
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
