/**
 * What each council has said it plans to decide: its published list of
 * forthcoming decisions, from the decisions pages of its ModernGov site
 * (the same list a visitor sees under "Forthcoming decisions").
 *
 * For each council: the list as its menu links to it (one request), the same
 * list over a longer period (one request), the same again through the
 * council's own "key decisions only" filter (one request), then the council's
 * page for each matter that is new or has changed, for the lead member and
 * the day it goes to the Cabinet. The menu's list holds only what the council
 * published or changed in the last two or three weeks, and is empty at a
 * council that published its plan before then: on 24 December 2026 that was
 * so at seven of the councils whose list can be read. Of 304 matters still to
 * come on the longer lists of the 12 councils whose latest plan could be read
 * too, 286 were on that plan.
 *
 * A matter that drops off the lists is kept, marked as no longer listed; once
 * the agenda item the council links for the day it was due is in the meetings
 * held here, the decision links to it.
 *
 * These are web pages, so each is asked for only where the council's
 * robots.txt allows, and a site that answers with a check for automated
 * readers is left alone and tried again a week later. Titles and decision
 * makers are stored as published. Officers' names are not stored. No AI.
 *
 *   pnpm pipeline forward-plans [--council swansea] [--force]
 */
import { and, eq, inArray, sql } from "drizzle-orm";
import { topicsFor } from "../../data/curated/topics";
import { plannedDecisions, sourceReads } from "../../src/db/schema";
import { isExecutiveMaker, withoutAddress } from "../../src/lib/forward-plan";
import { councilsFor } from "../lib/councils";
import { fetchText } from "../lib/http";
import { PartialFailure, type Job } from "../lib/job";
import { eachCouncil } from "../lib/each-council";
import { recordRead, refusalOutcome } from "../lib/reads";
import { mayRead, permission } from "../lib/robots";
import { addDays, sha1, today } from "../lib/util";
import { forthcomingKeyUrl, forthcomingUrl, isKeyType, issueUrl, monthEnd, parseDecisionTableIds, parseForthcoming, parseIssue, type ForthcomingDecision, type Period } from "../sources/moderngov-pages";

/** The council's pages for single matters read in one run, per council. */
const MAX_ISSUE_PAGES = 90;
/** How long after its date a decision is still looked for on an agenda. */
const LOOK_BACK_DAYS = 45;
/** A site that was closed or refused is asked again after this many days, not every day. */
const RETRY_CLOSED_DAYS = 6;

/** How far back and ahead the longer list goes, in days. A council's plan for a year can be up to a year old. */
const LONGER = { back: 365, ahead: 550 };

const listHash = (d: ForthcomingDecision) => sha1([d.title, d.makers, d.due?.date ?? ([d.notBefore, d.notAfter].filter(Boolean).join("/") || d.dueUnread || ""), d.restriction ?? ""].join("|"));

/**
 * A planned decision's topics, by its title. Where that names a contract or a building and no more, the start of the
 * council's description decides. The whole of one can run to pages and name everything the decision touches.
 */
export function topicsOfPlan(title: string, purpose: string | null): string[] {
  const byTitle = topicsFor(title);
  return byTitle.length ? byTitle : topicsFor(title, purpose?.slice(0, 200));
}

/** Whether the date a council gives has passed. A month lasts to its end, and an earliest day alone never says. Null when it gives no date. */
function passed(d: { due: string | null; monthOnly: boolean; notBefore: string | null; notAfter: string | null }, now: string): boolean | null {
  if (d.due) return (d.monthOnly ? monthEnd(d.due) : d.due) < now;
  return d.notAfter ? d.notAfter < now : d.notBefore ? false : null;
}

/**
 * What a council plans now. Its usual list stands as it is. The longer one holds old plans too, so a matter is taken from it
 * only with a date still to come: due today or later, or in a period not yet over. One with no date can't be told from an old
 * plan: Gedling's only one had been to a meeting five months before. Nor can one whose earliest day has gone by.
 */
export function plannedNow(usual: ForthcomingDecision[], longer: ForthcomingDecision[], now: string): ForthcomingDecision[] {
  const had = new Set(usual.map((d) => d.issueId));
  const toCome = (d: ForthcomingDecision) => passed({ due: d.due?.date ?? null, monthOnly: d.due?.monthOnly ?? false, notBefore: d.notBefore, notAfter: d.notAfter }, now) === false && (d.due !== null || d.notAfter !== null || d.notBefore! >= now);
  return [...usual, ...longer.filter((d) => !had.has(d.issueId) && toCome(d))];
}

export const forwardPlansJob: Job = {
  name: "forward-plans",
  watches: [
    {
      tags: ["meetings"],
      sources: [{ table: "planned_decisions" }],
    },
  ],
  description: "Decisions each council plans to take, from its published list of forthcoming decisions",
  async run(ctx) {
    const force = ctx.args.force === true || typeof ctx.args.council === "string";
    const trouble: string[] = [];
    const now = today();
    await eachCouncil(ctx, councilsFor(ctx), async (council) => {
      const base = council.moderngovBase;
      const [last] = await ctx.db
        .select({ outcome: sourceReads.outcome, checkedAt: sourceReads.checkedAt })
        .from(sourceReads)
        .where(and(eq(sourceReads.councilId, council.id), eq(sourceReads.source, "forward-plan")));
      if (!force && last && ["robots", "challenge", "missing"].includes(last.outcome) && Date.now() - last.checkedAt.getTime() < RETRY_CLOSED_DAYS * 86_400_000) {
        ctx.count("leftAlone");
        return;
      }

      const url = forthcomingUrl(base);
      const may = await permission(url);
      if (may === "closed") {
        await recordRead(ctx, council.id, "forward-plan", "robots", 0, "robots.txt closes the page");
        return;
      }
      if (may === "unknown") {
        // Not the same as a site that closes the page: nobody is told its robots.txt keeps the pipeline out.
        await recordRead(ctx, council.id, "forward-plan", "failed", 0, "robots.txt could not be read, so the page was not asked for");
        trouble.push(`${council.id}: robots.txt could not be read`);
        return;
      }
      const r = await fetchText(url, { fresh: true, retries: 1 });
      if (!r.ok) {
        const outcome = refusalOutcome(r);
        await recordRead(ctx, council.id, "forward-plan", outcome, 0, r.error.slice(0, 200));
        ctx.log(`${council.id}: not read (${outcome})`);
        if (outcome === "failed") trouble.push(`${council.id}: ${r.error.slice(0, 120)}`);
        return;
      }
      const usual = parseForthcoming(r.text);
      if (!usual.recognised) {
        await recordRead(ctx, council.id, "forward-plan", "failed", 0, "the reply was not the decisions list");
        trouble.push(`${council.id}: the reply was not the decisions list`);
        return;
      }
      // The longer period. What was agreed for the two councils whose robots.txt closes every page doesn't cover it.
      const period: Period = { from: addDays(now, -LONGER.back), to: addDays(now, LONGER.ahead) };
      const asked = await mayRead(forthcomingUrl(base, period));
      // Some sites take most of a minute over it, so it is given time and asked for once more at most.
      const l = asked ? await fetchText(forthcomingUrl(base, period), { fresh: true, retries: 1, timeoutMs: 90_000 }) : null;
      const longer = l?.ok ? parseForthcoming(l.text) : null;
      const whole = longer?.recognised === true;
      if (asked && !whole) ctx.warn(`${council.id}: the list over a longer period could not be read (${l && !l.ok ? l.error.slice(0, 80) : "not the decisions list"})`);
      const decisions = plannedNow(usual.decisions, whole ? longer.decisions : [], now);

      const held = await ctx.db.select().from(plannedDecisions).where(eq(plannedDecisions.councilId, council.id));
      const heldById = new Map(held.map((h) => [h.issueId, h]));
      // Names stored with an email address after them, before the reader took those off.
      for (const h of held.filter((x) => x.leadMember?.includes("@"))) {
        await ctx.db
          .update(plannedDecisions)
          .set({ leadMember: withoutAddress(h.leadMember!) || null })
          .where(and(eq(plannedDecisions.councilId, council.id), eq(plannedDecisions.issueId, h.issueId)));
        ctx.count("addressesTakenOff");
      }
      const listedBefore = held.filter((h) => h.listed).length;
      // The menu's list says nothing by being empty: the longer one has to be read too.
      if (!decisions.length && asked && !whole) {
        await recordRead(ctx, council.id, "forward-plan", "failed", 0, "the list over a longer period could not be read, and the usual one is empty");
        trouble.push(`${council.id}: the list over a longer period could not be read`);
        return;
      }
      // A list that comes back empty where many matters were listed the day before is more likely a fault than a clear-out.
      if (!decisions.length && listedBefore >= 5) {
        await recordRead(ctx, council.id, "forward-plan", "failed", 0, `the list came back empty; ${listedBefore} were listed before and are left as they were`);
        trouble.push(`${council.id}: the list came back empty where ${listedBefore} were listed`);
        return;
      }

      // Which of them the council's own filter calls key decisions. If that can't be read, what was known stays.
      let keyIds: Set<number> | null = null;
      if (decisions.length) {
        const k = await fetchText(forthcomingKeyUrl(base, whole ? period : undefined), { fresh: true, retries: 1, timeoutMs: 90_000 });
        const parsed = k.ok ? parseDecisionTableIds(k.text) : null;
        // A filter that hands back every matter on a long list may not be filtering at all (Conwy and Swansea, November 2026):
        // it then says nothing, and each matter's own page decides.
        if (parsed?.recognised && !(decisions.length >= 10 && decisions.every((d) => parsed.issueIds.includes(d.issueId)))) keyIds = new Set(parsed.issueIds);
        else ctx.warn(`${council.id}: the key decisions filter could not be read`);
      }

      const seen = new Date();
      for (const d of decisions) {
        const before = heldById.get(d.issueId);
        const executive = isExecutiveMaker(d.makers);
        const row = {
          councilId: council.id,
          issueId: d.issueId,
          title: d.title,
          purpose: d.purpose,
          makers: d.makers,
          executive,
          due: d.due?.date ?? null,
          dueMonthOnly: d.due?.monthOnly ?? false,
          notBefore: d.notBefore,
          notAfter: d.notAfter,
          // Where the Cabinet alone decides, the day it is due is the day it goes to the Cabinet. Otherwise the council's page for the matter says.
          executiveDue: executive && d.due && !d.due.monthOnly && !d.makers.includes(",") ? d.due.date : (before?.executiveDue ?? null),
          // The matter's own page, once read, decides (below); until then the council's filter, where it filters.
          isKey: before?.detailFetchedAt && before.isKey !== null ? before.isKey : keyIds ? keyIds.has(d.issueId) : (before?.isKey ?? null),
          restriction: d.restriction,
          noticePublished: d.noticePublished,
          topics: topicsOfPlan(d.title, d.purpose),
          url: issueUrl(base, d.issueId),
          listed: true,
          lastSeen: seen,
        };
        await ctx.db
          .insert(plannedDecisions)
          .values({ ...row, firstSeen: seen })
          .onConflictDoUpdate({ target: [plannedDecisions.councilId, plannedDecisions.issueId], set: row });
        if (d.dueUnread) ctx.count("dueUnread");
        ctx.count(before ? "kept" : "new");
      }
      const listedIds = new Set(decisions.map((d) => d.issueId));
      const unseen = held.filter((h) => h.listed && !listedIds.has(h.issueId));
      // Where the longer list could not be read tonight, a matter still to come may be on it: it stays.
      const gone = unseen.filter((h) => whole || !asked || passed({ due: h.due, monthOnly: h.dueMonthOnly, notBefore: h.notBefore, notAfter: h.notAfter }, now) !== false).map((h) => h.issueId);
      if (gone.length)
        await ctx.db
          .update(plannedDecisions)
          .set({ listed: false })
          .where(and(eq(plannedDecisions.councilId, council.id), inArray(plannedDecisions.issueId, gone)));
      ctx.count("noLongerListed", gone.length);

      // The council's page for each matter: new or changed ones first, then those whose day has come, to find the agenda item.
      const hashes = new Map(decisions.map((d) => [d.issueId, listHash(d)]));
      const fresh = decisions
        .filter((d) => heldById.get(d.issueId)?.detailHash !== hashes.get(d.issueId))
        .sort((a, b) => (a.due?.date ?? "9999").localeCompare(b.due?.date ?? "9999"))
        .map((d) => d.issueId);
      const dayAgo = Date.now() - 20 * 3_600_000;
      const due = held
        .filter((h) => !fresh.includes(h.issueId) && h.takenItemId === null && (h.executiveDue ?? h.due) !== null)
        .filter((h) => {
          const day = (h.executiveDue ?? h.due)!;
          return day <= now && day >= addDays(now, -LOOK_BACK_DAYS) && (!h.detailFetchedAt || h.detailFetchedAt.getTime() < dayAgo);
        })
        .map((h) => h.issueId);
      let pages = 0;
      let unread = 0;
      for (const issueId of [...fresh, ...due].slice(0, MAX_ISSUE_PAGES)) {
        const page = issueUrl(base, issueId);
        if (!(await mayRead(page))) break;
        const p = await fetchText(page, { fresh: true, retries: 1 });
        const issue = p.ok ? parseIssue(p.text) : null;
        if (!issue) {
          unread++;
          // A site that starts refusing is not asked again in this run.
          if (!p.ok && refusalOutcome(p) === "challenge") break;
          continue;
        }
        pages++;
        const current = (await ctx.db.select().from(plannedDecisions).where(and(eq(plannedDecisions.councilId, council.id), eq(plannedDecisions.issueId, issueId))))[0];
        if (!current) continue;
        // The day it goes to the Cabinet: the council's line for the Cabinet where it gives one for each body.
        const stage = issue.stages.find((s) => isExecutiveMaker(s.maker));
        const executiveDue = stage?.due && !stage.due.monthOnly ? stage.due.date : current.executive && !current.dueMonthOnly && !/,/.test(current.makers) ? current.due : null;
        // The agenda item the council links for the day the decision was due, if the meetings held here have it.
        let taken: { meetingId: number; itemId: number } | null = null;
        const day = executiveDue ?? current.due;
        if (day && day <= now) {
          const linked = issue.agendaItems.filter((a) => a.date === day).map((a) => a.agendaItemId);
          if (linked.length) {
            const found = await ctx.db.execute<{ id: number; meetingId: number }>(sql`
              select a.id, a.meeting_id as "meetingId" from agenda_items a join meetings m on m.council_id = a.council_id and m.id = a.meeting_id
              where a.council_id = ${council.id} and a.id in (${sql.join(linked.map((x) => sql`${x}`), sql`, `)}) and m.date = ${day}::date and not m.cancelled
              order by a.id limit 1`);
            if (found[0]) taken = { meetingId: Number(found[0].meetingId), itemId: Number(found[0].id) };
          }
        }
        await ctx.db
          .update(plannedDecisions)
          .set({
            status: issue.status,
            leadMember: issue.leadMember,
            leadDirector: issue.leadDirector,
            executiveDue,
            // The matter's own page says whether it is a key decision; the council's filter stands only where the page does not say.
            isKey: isKeyType(issue.decisionType) ?? current.isKey,
            detailFetchedAt: new Date(),
            detailHash: hashes.get(issueId) ?? current.detailHash,
            ...(taken ? { takenMeetingId: taken.meetingId, takenItemId: taken.itemId } : {}),
          })
          .where(and(eq(plannedDecisions.councilId, council.id), eq(plannedDecisions.issueId, issueId)));
        if (taken) ctx.count("linkedToMeeting");
      }
      ctx.count("issuePages", pages);
      ctx.count("issuePagesUnread", unread);
      const listed = decisions.length + unseen.length - gone.length;
      await recordRead(ctx, council.id, "forward-plan", listed ? "ok" : "empty", listed);
      ctx.log(`${council.id}: ${listed} listed, ${decisions.length - usual.decisions.length} of them from the longer list, ${gone.length} no longer listed, ${pages} pages read`);
    });
    if (trouble.length) throw new PartialFailure(`forthcoming decisions could not be read: ${trouble.join("; ")}`);
  },
};
