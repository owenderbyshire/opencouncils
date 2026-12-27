/**
 * Same-day alerts: a short email to readers who asked to hear on the day we find a match, on the days when we find one.
 * Runs after the day's read of the councils. What counts as news is in pipeline/lib/alerts.ts:
 *
 *   - agenda items that mention one of their words, or are on one of their subjects: when they first appear on an
 *     agenda, again when the minutes are published, and again if those record a decision;
 *   - meetings of their councils whose decisions have come out.
 *
 * Each is sent once: alert_log holds what every reader has been shown.
 *
 *   pnpm pipeline alerts
 *   pnpm pipeline alerts --dry-run --preview <folder>   # writes the emails to files and sends none
 *
 * Needs RESEND_API_KEY and EMAIL_TOKEN_SECRET (docs/DEPLOYMENT.md). Without them nothing is sent.
 */
import { and, eq, notLike, sql } from "drizzle-orm";
import { councilConfig } from "../../data/curated/councils";
import { TOPIC_BY_SLUG } from "../../data/curated/topics";
import { alertLog, subscribers } from "../../src/db/schema";
import { formatNumber, ukToday } from "../../src/i18n/format";
import { earlyAlertsFree, MONITORS_PAID } from "../../src/lib/monitors/access";
import { PartialFailure, type Job } from "../lib/job";
import { dayMonth, letter, type Group, type Lang, type Letter } from "../lib/letter";
import { sendEach, sending } from "../lib/mailing";
import { earlyAlerts, liveMonitorReaders, watchedTopicsByReader } from "../lib/monitors";
import { councilName, isPart, newsroom, type Part, type Reader } from "../lib/news";

const L = {
  en: {
    title: "New for you",
    subjectOne: (what: string) => `New on OpenCouncils: ${what}`,
    subjectMany: (n: string, names: string) => `${n} new on OpenCouncils: ${names}`,
    andMore: "and more",
    words: "Words you're watching for",
    councils: "Decided at your councils",
    topics: "Your subjects",
  },
  cy: {
    title: "Newydd i chi",
    subjectOne: (what: string) => `Newydd ar OpenCouncils: ${what}`,
    subjectMany: (n: string, names: string) => `${n} yn newydd ar OpenCouncils: ${names}`,
    andMore: "a mwy",
    words: "Geiriau rydych chi'n cadw llygad amdanyn nhw",
    councils: "Penderfynwyd yn eich cynghorau",
    topics: "Eich pynciau",
  },
} as const;

const WEEK = 7 * 86_400_000;

/** An alert made of its groups, or null when none of them holds anything. */
export function alertLetter(lang: Lang, readerId: string, today: string, groups: Group[]): Letter | null {
  const l = L[lang];
  const full = groups.filter((g) => g.sections.length);
  const sections = full.flatMap((g) => g.sections);
  if (!sections.length) return null;
  const n = sections.reduce((sum, s) => sum + s.total, 0);
  const names = [...sections.slice(0, 3).map((s) => s.title), ...(sections.length > 3 ? [l.andMore] : [])].join(", ");
  const subject = n === 1 ? l.subjectOne(sections[0].entries[0]?.head.slice(0, 90) ?? sections[0].title) : l.subjectMany(formatNumber(lang, n), names);
  return letter(lang, readerId, { subject, title: l.title, under: dayMonth(lang, today), groups: full });
}

export const alertsJob: Job = {
  name: "alerts",
  description: "Same-day email alerts for words, subjects and councils",
  quiet: true,
  async run(ctx) {
    const mode = sending(ctx);
    if (mode === "off") return;
    const started = new Date();
    const today = ukToday(started);
    const weekAgo = started.getTime() - WEEK;
    const asked = await ctx.db
      .select()
      .from(subscribers)
      .where(and(eq(subscribers.status, "active"), eq(subscribers.instant, true)));
    // With MONITORS_PAID=1, same-day alerts are for readers with a paid monitor, and for three months
    // for readers who already had them when the switch went on. Everyone keeps the Saturday email.
    const paying = MONITORS_PAID ? await liveMonitorReaders(ctx) : null;
    const early = MONITORS_PAID ? await earlyAlerts(ctx, asked.map((r) => r.id)) : null;
    const askedFor = paying ? asked.filter((r) => paying.has(r.id) || earlyAlertsFree(early, r.id, started)) : asked;
    if (paying) ctx.stats.heldForMonitor = asked.length - askedFor.length;
    // A topic watch brings same-day alerts on its subject from every council, whether or not the reader asked for alerts.
    const watching = await watchedTopicsByReader(ctx, started);
    const watchersOnly = watching.size
      ? (await ctx.db.select().from(subscribers).where(eq(subscribers.status, "active"))).filter(
          (r) => watching.has(r.id) && !askedFor.some((a) => a.id === r.id),
        )
      : [];
    const onlyWatch = new Set(watchersOnly.map((r) => r.id));
    const readers = [...askedFor, ...watchersOnly];
    const room = newsroom(ctx, askedFor, weekAgo, today);

    const problems = await sendEach(
      ctx,
      mode,
      readers,
      async (r) => {
        const lang: Lang = r.lang === "cy" ? "cy" : "en";
        const log = await ctx.db.select({ key: alertLog.key, sentAt: alertLog.sentAt }).from(alertLog).where(and(eq(alertLog.subscriberId, r.id), notLike(alertLog.key, "week:%")));
        // From their last alert on. Someone new, or not written to for a while, is told about the past week.
        const last = Math.max(weekAgo, ...log.map((x) => x.sentAt.getTime()));
        const councils = r.councils.filter((c) => councilConfig(c));
        const reader: Reader = { lang, councils, since: last, told: new Set(log.map((x) => x.key)), weekly: false };
        const l = L[lang];
        const groups: Group[] = [];
        const watched = (watching.get(r.id) ?? []).filter((slug) => TOPIC_BY_SLUG.has(slug));
        const topics: Part[] = [];
        for (const slug of watched) topics.push(await room.topic(reader, slug, true));
        if (!onlyWatch.has(r.id)) {
          const words: Part[] = [];
          for (const word of r.keywords) words.push(await room.word(reader, word));
          groups.push({ title: l.words, sections: words.filter(isPart) });
          const decided: Part[] = [];
          for (const c of councils) decided.push(await room.decided(reader, c, councilName(lang, c)));
          groups.push({ title: l.councils, sections: decided.filter(isPart) });
          for (const slug of r.topics) if (TOPIC_BY_SLUG.has(slug) && !watched.includes(slug)) topics.push(await room.topic(reader, slug));
        }
        groups.push({ title: l.topics, sections: topics.filter(isPart) });
        return alertLetter(lang, r.id, today, groups);
      },
      async (r, shown) => {
        // Dated from the start of the run, so that anything read while it was going counts as news tomorrow.
        if (shown.length) await ctx.db.insert(alertLog).values(shown.map((key) => ({ subscriberId: r.id, key, sentAt: started }))).onConflictDoNothing();
      },
    );
    // Forget what was sent long ago. An item can be news again until the meeting is a year old (LATE_DAYS), when its minutes come.
    if (mode === "send") await ctx.db.delete(alertLog).where(sql`${alertLog.sentAt} < now() - interval '400 days'`);
    if (problems.length) throw new PartialFailure(`Some alerts were not sent: ${problems.join("; ")}`);
  },
};
