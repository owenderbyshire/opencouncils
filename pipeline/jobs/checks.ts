/**
 * A nightly check of the figures the site shows, and of the email alerts. Reads the database and asks the website two
 * questions (nothing written except the run's own record), and fails the run, so the owner hears about it, when a
 * figure breaks a rule:
 *
 * - official percentages between 0 and 100, shares between 0 and 1, and no
 *   figures for periods that haven't started;
 * - no meeting dated more than two years ahead (a misread date would show as
 *   the "next" meeting for years);
 * - the search index holds every agenda item, so counts by topic match the
 *   councils' records;
 * - every council switched on whose records are held is still in the nightly run: one that drops out keeps its records
 *   but loses its pages and its place in the search index (Oldham and three others, December 2026);
 * - no two councils with the same people serving under the same numbers: one is then showing the other's records (an
 *   address that leads to another council's site, or a shared site missing from data/curated/shared-sites.ts);
 * - no ward or councillor whose name runs on into an address or a label. Only a count is given: the logs are public;
 * - no council on the list of those run by committees whose own records show a Cabinet (a warning: the site goes by the records);
 * - a summary that reports decisions only where the meeting has minutes;
 * - summaries whose English and Welsh carry the same number of sentences;
 * - every active council has held a meeting in the last 30 days (45 over
 *   the summer break). A council with none has usually moved its ModernGov
 *   site or started refusing the pipeline, and the daily run only warns
 *   about that, so this fails the run outright. Councils in data/curated/known-quiet.ts are warned about instead;
 * - a council's web pages that were read before (its executive posts, its
 *   list of forthcoming decisions) have been read in full in the last four
 *   days, or six for the posts, which are asked for one night in three. The site stops showing them after one or two
 *   weeks without a read. A council that refuses automated
 *   readers (robots.txt, a challenge page) is a warning: the pipeline does not work round a refusal and keeps the
 *   last good page with its date. Any other failure to read is a problem;
 * - someone who signed up for the email alerts today would get them (pipeline/lib/alerts-ready.ts);
 * - no address is held past the 30 days the privacy notice gives (pipeline/lib/expire-subscribers.ts);
 * - the next election day, which is set by hand (data/curated/elections.ts), is not over.
 *
 *   pnpm pipeline checks
 */
import { sql } from "drizzle-orm";
import { ACTIVE_COUNCILS, councilConfig, RECORD_COUNCILS } from "../../data/curated/councils";
import { COMMITTEE_COUNCILS } from "../../data/curated/committee-councils";
import { ELECTION_DAY } from "../../data/curated/elections";
import PLATFORMS from "../../data/curated/platforms.json";
import { KNOWN_QUIET } from "../../data/curated/known-quiet";
import { MEASURES } from "../../data/curated/performance";
import { cabinetOf } from "../../src/lib/main-committees";
import { summaryMismatches, type MeetingSummaryContent } from "../../src/lib/summary";
import { WHOLE_RUN } from "../../src/lib/whole-run";
import { slugify } from "../lib/text";
import { alertsProblems } from "../lib/alerts-ready";
import { electionDayOver, measureProblems, runsOn } from "../lib/checks";
import { EXPIRY_STATE, type ExpiryState, promiseBroken } from "../lib/expire-subscribers";
import { PartialFailure, type Job } from "../lib/job";
import type { PerformanceData } from "./performance";

/** Today's date in the UK, as YYYY-MM-DD. */
function ukToday(): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: "Europe/London" }).format(new Date());
}

export const checksJob: Job = {
  name: "checks",
  description: "Checks the site's figures against simple rules (no API cost)",
  async run(ctx) {
    const problems: string[] = [];
    const today = ukToday();

    const perf = await ctx.getState<PerformanceData>("performance");
    for (const m of MEASURES) {
      const held = perf?.measures[m.key];
      if (!held) continue;
      const found = measureProblems(m.key, m.unit, { ...held.councils, wales: held.wales }, today);
      ctx.count("measuresChecked");
      problems.push(...found.slice(0, 5));
    }

    const [ahead] = await ctx.db.execute<{ n: number }>(
      sql`select count(*)::int as n from meetings where date > ${today}::date + interval '2 years'`,
    );
    if (Number(ahead?.n)) problems.push(`${ahead.n} meetings are dated more than two years ahead`);

    // Agenda items the last full index run should have picked up: those of meetings read before it started,
    // with the index's own rules (not cancelled, not restricted). Items read since then wait for the next run.
    const [index] = await ctx.db.execute<{ items: number; indexed: number }>(sql`
      with last as (select max(started_at) as at from pipeline_runs where job = 'index' and status = 'ok' and ${WHOLE_RUN})
      select
        (select count(*)::int from agenda_items a join meetings m on m.council_id = a.council_id and m.id = a.meeting_id
          where not m.cancelled and not a.is_restricted and m.detail_fetched_at < (select at from last)
            and a.council_id in (select distinct council_id from search_items)) as items,
        (select count(*)::int from search_items i join meetings m on m.council_id = i.council_id and m.id = i.meeting_id
          where m.detail_fetched_at < (select at from last)) as indexed
    `);
    ctx.stats.agendaItems = Number(index?.items ?? 0);
    ctx.stats.indexed = Number(index?.indexed ?? 0);
    if (index && Number(index.indexed) < Number(index.items))
      problems.push(`the search index is missing ${Number(index.items) - Number(index.indexed)} agenda items from meetings read before it was last built`);

    const inRun = new Set(RECORD_COUNCILS.map((c) => c.id));
    const out = (PLATFORMS.active as string[]).filter((id) => !inRun.has(id));
    if (out.length) {
      const dropped = await ctx.db.execute<{ council: string; meetings: number }>(sql`
        select council_id as council, count(*)::int as meetings from meetings
        where council_id = any(string_to_array(${out.join(",")}, ',')) group by 1 order by 1`);
      for (const d of dropped) problems.push(`${d.council} is switched on and has ${d.meetings} meetings held, but has dropped out of the nightly run: check its entry in platforms.json`);
    }

    const census = (await ctx.getState<Record<string, { feedOk: boolean }>>("census")) ?? {};
    const waiting = Object.keys(census).filter((id) => census[id].feedOk && !inRun.has(id)).sort();
    if (waiting.length)
      ctx.warn(`${waiting.length} councils we don't read answered the weekly census: ${waiting.join(", ")}. To switch one on, see data/curated/records-sites.ts`);

    // Numbers belong to one council's site, so two councils never share a councillor's number and name by chance.
    const alike = await ctx.db.execute<{ a: string; b: string; n: number }>(sql`
      select x.council_id as a, y.council_id as b, count(*)::int as n
      from councillors x join councillors y on y.id = x.id and y.council_id > x.council_id and y.name = x.name
      where x.current and y.current group by 1, 2 having count(*) >= 5 order by 1, 2`);
    for (const p of alike) problems.push(`${p.a} and ${p.b} show the same ${p.n} councillors: one holds the other's records (see its address in platforms.json, and shared-sites.ts)`);

    const names = await ctx.db.execute<{ council: string; name: string }>(sql`
      select council_id as council, name_en as name from wards union all select council_id, name from councillors`);
    const long = new Map<string, number>();
    for (const { council, name } of names) if (runsOn(name)) long.set(council, (long.get(council) ?? 0) + 1);
    ctx.count("namesChecked", names.length);
    for (const [council, n] of [...long].sort()) problems.push(`${council}: ${n} wards or councillors have a name that runs on into an address or a label`);

    // A ward's web address is made from its name, and a councillor's ward is one of the council's: anything else could
    // still hold what a name once picked up.
    const places = await ctx.db.execute<{ council: string; slug: string; name: string | null }>(sql`
      select council_id as council, slug, name_en as name from wards
      union all
      select p.council_id, p.ward_slug, null from councillors p
      where p.ward_slug is not null and not exists (select 1 from wards w where w.council_id = p.council_id and w.slug = p.ward_slug)`);
    const astray = new Map<string, number>();
    for (const { council, slug, name } of places) if (name === null || slug !== slugify(name)) astray.set(council, (astray.get(council) ?? 0) + 1);
    ctx.count("wardAddressesChecked", places.length);
    for (const [council, n] of [...astray].sort()) problems.push(`${council}: ${n} wards or councillors have a ward's address that isn't made from the name of a ward held`);

    const listed = Object.keys(COMMITTEE_COUNCILS);
    const cabinets = [
      ...(await ctx.db.execute<{ council: string; id: number; nameEn: string; members: number; lastMeeting: string | null }>(sql`
        select c.council_id as council, c.id, c.name_en as "nameEn",
          (select count(*)::int from committee_members x join councillors p on p.council_id = x.council_id and p.id = x.councillor_id and p.current
            where x.council_id = c.council_id and x.committee_id = c.id and x.role not in ('substitute', 'observer')) as members,
          (select max(m.date)::text from meetings m where m.council_id = c.council_id and m.committee_id = c.id and not m.cancelled) as "lastMeeting"
        from committees c where c.kind = 'cabinet' and c.active and c.council_id in (${sql.join(listed.map((id) => sql`${id}`), sql`, `)})`)),
    ];
    for (const id of listed)
      if (cabinetOf(councilConfig(id)!, cabinets.filter((c) => c.council === id))) ctx.warn(`${id} is listed as run by committees but its records show a Cabinet: take it off data/curated/committee-councils.ts`);

    const [unminuted] = await ctx.db.execute<{ n: number }>(sql`
      select count(*)::int as n from summaries s
      where coalesce(s.content->>'mode', 'minutes') = 'minutes'
        and exists (select 1 from jsonb_array_elements(s.content->'items') i where coalesce(i->>'decidedEn', '') <> '')
        and not exists (select 1 from agenda_items a where a.council_id = s.council_id and a.meeting_id = s.meeting_id and a.minutes is not null)
    `);
    if (Number(unminuted?.n)) problems.push(`${unminuted.n} summaries report decisions for meetings with no minutes`);

    // English and Welsh out of step: counted and reported, but not a failure, since repairing them costs money.
    const stored = await ctx.db.execute<{ councilId: string; meetingId: number; content: MeetingSummaryContent }>(
      sql`select council_id as "councilId", meeting_id as "meetingId", content from summaries`,
    );
    const mismatched = stored.filter((s) => summaryMismatches(s.content).length);
    ctx.count("summariesChecked", stored.length);
    ctx.count("summariesMismatched", mismatched.length);
    if (mismatched.length)
      ctx.warn(
        `${mismatched.length} summaries have English and Welsh out of step (for example ${mismatched
          .slice(0, 3)
          .map((s) => `${s.councilId} ${s.meetingId}`)
          .join(", ")}); see "summaries --repair --dry-run"`,
      );

    // Web pages read before that can no longer be read: the site leaves them out after a week or two (src/data/cabinets.ts,
    // src/data/forward-plans.ts), so the owner should hear before then.
    const unread = await ctx.db.execute<{ council: string; source: string; last: string; outcome: string }>(sql`
      select council_id as council, source, (read_at at time zone 'Europe/London')::date::text as last, outcome
      from source_reads r where read_at is not null and read_at < now() - case source when 'executive-posts' then interval '6 days' else interval '4 days' end
        -- Only active councils: one that has been switched off
        -- keeps its old rows, which would warn for ever.
        and r.council_id = any(string_to_array(${ACTIVE_COUNCILS.map((c) => c.id).join(",")}, ','))
        -- A council run by committees (Belfast, Sheffield) has no Cabinet or forward plan: its pages read empty every
        -- time, which is right. Only an empty look at a council that has had executive posts is a problem.
        and not (r.outcome = 'empty' and not exists (select 1 from executive_posts e where e.council_id = r.council_id))
      order by 1, 2
    `);
    ctx.count("pagesUnread", unread.length);
    for (const u of unread) {
      const text = `${u.council}: its ${u.source} pages were last read in full on ${u.last} (the last look: ${u.outcome})`;
      // A council whose whole site is silent says so on each of its pages (src/lib/last-read.ts), so nothing is shown as new that isn't.
      if (u.outcome === "challenge" || u.outcome === "robots" || u.source === "calendar") ctx.warn(text);
      else problems.push(text);
    }

    // Active councils with no meeting held lately: a site that has moved or blocks the pipeline (Anglesey, November 2026)
    // leaves the daily run succeeding with a warning, so this is a failure, not a problem to warn about.
    const summer = /-(08-\d\d|09-0\d|09-1[0-4])$/.test(today);
    const days = summer ? 45 : 30;
    const ids = ACTIVE_COUNCILS.map((c) => c.id);
    const quiet = await ctx.db.execute<{ council: string; last: string | null }>(sql`
      select c.id as council, (select max(m.date)::text from meetings m where m.council_id = c.id and m.date <= ${today}::date and not m.cancelled) as last
      from unnest(string_to_array(${ids.join(",")}, ',')) as c(id)
      where not exists (
        select 1 from meetings m where m.council_id = c.id and not m.cancelled and m.date between ${today}::date - ${days}::int and ${today}::date)
    `);
    const unexpected = quiet.filter((q) => !KNOWN_QUIET[q.council]);
    ctx.count("quietCouncils", quiet.length);
    ctx.count("quietUnexpected", unexpected.length);
    for (const q of quiet) {
      const k = KNOWN_QUIET[q.council];
      if (k) ctx.warn(`${q.council}: no meetings in the last ${days} days (last ${q.last ?? "never"}); known since ${k.since}: ${k.reason}`);
    }
    const quietIds = new Set(quiet.map((q) => q.council));
    for (const id of Object.keys(KNOWN_QUIET)) if (!quietIds.has(id)) ctx.warn(`${id} has meetings again: remove it from data/curated/known-quiet.ts`);

    problems.push(...(await alertsProblems()).map((p) => `email alerts: ${p}`));
    if (await promiseBroken(ctx.db, await ctx.getState<ExpiryState>(EXPIRY_STATE), today))
      problems.push("email alerts: an address that stopped them, or never confirmed, is still held after the 30 days the privacy notice gives (expire-subscribers)");

    const over = electionDayOver(ELECTION_DAY, today);
    if (over) problems.push(over);

    ctx.count("problems", problems.length);
    for (const p of problems) ctx.warn(p);
    if (unexpected.length)
      throw new Error(
        `No meetings in the last ${days} days for ${unexpected.map((q) => `${q.council} (last ${q.last ?? "never"})`).join(", ")}: check each council's ModernGov address, and whether its site still answers us (refusal-report)${problems.length ? `; also ${problems.length} other problems` : ""}`,
      );
    if (problems.length) throw new PartialFailure(`The checks found ${problems.length} problems: ${problems.slice(0, 5).join("; ")}`);
  },
};
