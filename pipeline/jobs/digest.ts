/**
 * The weekly email, sent on Saturday morning by the daily run: what is new since the reader's last one. First the words
 * they watch for, then each council they follow (meetings whose decisions have come out, and those coming up), then
 * their subjects. A week with nothing to tell them brings no email. Of a council that has said no to us they are told
 * once that nothing more will come.
 *
 *   pnpm pipeline digest              # sends only on Saturday (UK)
 *   pnpm pipeline digest --now        # sends whatever the day, to readers who haven't had one in the past four days
 *   pnpm pipeline digest --now --dry-run --preview <folder>   # writes the emails to files and sends none
 *
 * The email service stops at a number of emails a day. Readers whose email didn't go on Saturday get it on Sunday or Monday,
 * and so does everyone when Saturday's run failed or came too late.
 * Needs RESEND_API_KEY and EMAIL_TOKEN_SECRET (docs/DEPLOYMENT.md). Without them nothing is sent.
 */
import { and, eq, like, sql } from "drizzle-orm";
import { councilConfig } from "../../data/curated/councils";
import { saidNo } from "../../data/curated/records-sites";
import { TOPIC_BY_SLUG } from "../../data/curated/topics";
import { alertLog, subscribers } from "../../src/db/schema";
import { formatDate, ukToday } from "../../src/i18n/format";
import { meetingsSiteUrl } from "../../src/lib/official-urls";
import { PartialFailure, type Job, type JobContext } from "../lib/job";
import { dayMonth, letter, page, type Entry, type Group, type Lang, type Letter, type Section } from "../lib/letter";
import { sendEach, sending } from "../lib/mailing";
import { monitorCouncilsByReader, watchedTopicsByReader } from "../lib/monitors";
import { councilName, isPart, newsroom, topicLabel, type Part, type Reader } from "../lib/news";
import { addDays } from "../lib/util";

const L = {
  en: {
    title: "This week in your councils",
    subject: "Your councils",
    noCouncils: "What you're watching for",
    range: (from: string, to: string) => `${from} to ${to}`,
    decided: "Decided",
    planned: "Decisions planned",
    plannedMore: "See them all",
    plannedNote: "From the council's forward plan: decisions it expects to take in the next eight weeks. Dates can move. Part of your council monitor.",
    key: "A key decision is one the council says will spend or save a large sum, or have a big effect on people in two or more wards.",
    watchTitle: (topic: string) => `${topic}: decisions planned across the UK`,
    watchNote: "From every council's forward plan we read: decisions on this subject expected in the next eight weeks. Dates can move. Part of your topic watch.",
    due: (d: string) => `Due ${d}`,
    keyShort: "Key decision",
    by: (who: string) => `Decided by ${who}`,
    words: "Words you're watching for",
    topics: "Your subjects",
    quiet: (names: string) => `Nothing new this week: ${names}.`,
    stopped: "We no longer read this council",
    stoppedSite: "Its own meetings website",
    stoppedWhy: "The council doesn't let automated readers like ours use its meetings website, so nothing new from it will reach you here. Its website has its meetings, agendas and minutes.",
  },
  cy: {
    title: "Yr wythnos hon yn eich cynghorau",
    subject: "Eich cynghorau",
    noCouncils: "Beth rydych chi'n cadw llygad amdano",
    range: (from: string, to: string) => `${from} i ${to}`,
    decided: "Penderfynwyd",
    planned: "Penderfyniadau a gynlluniwyd",
    plannedMore: "Gweld y cyfan",
    plannedNote: "O flaenraglen y cyngor: penderfyniadau y mae'n disgwyl eu gwneud yn yr wyth wythnos nesaf. Gall dyddiadau newid. Rhan o'ch monitor cyngor.",
    key: "Penderfyniad allweddol yw un y mae'r cyngor yn dweud y bydd yn gwario neu'n arbed swm mawr, neu'n cael effaith fawr ar bobl mewn dwy ward neu fwy.",
    watchTitle: (topic: string) => `${topic}: penderfyniadau a gynlluniwyd ar draws y DU`,
    watchNote: "O flaenraglen pob cyngor rydyn ni'n ei darllen: penderfyniadau ar y pwnc hwn a ddisgwylir yn yr wyth wythnos nesaf. Gall dyddiadau newid. Rhan o'ch gwyliad pwnc.",
    due: (d: string) => `I'w benderfynu ${d}`,
    keyShort: "Penderfyniad allweddol",
    by: (who: string) => `I'w benderfynu gan ${who}`,
    words: "Geiriau rydych chi'n cadw llygad amdanyn nhw",
    topics: "Eich pynciau",
    quiet: (names: string) => `Dim byd newydd yr wythnos hon: ${names}.`,
    stopped: "Dydyn ni ddim yn darllen y cyngor hwn bellach",
    stoppedSite: "Ei wefan gyfarfodydd ei hun",
    stoppedWhy: "Nid yw'r cyngor yn gadael i ddarllenwyr awtomatig fel ein rhai ni ddefnyddio ei wefan gyfarfodydd, felly ni fydd dim byd newydd ganddo yn eich cyrraedd yma. Mae ei gyfarfodydd, ei agendâu a'i gofnodion ar ei wefan.",
  },
} as const;

/** Planned decisions listed for a council's monitor, and for a topic watch, which covers every council. */
const PLANNED = 8;
const PLANNED_WATCH = 25;

/** A decision on a council's forward plan. */
export type Planned = { councilId: string; title: string; due: string; monthOnly: boolean; makers: string; isKey: boolean | null; url: string };

/** Decisions due in the eight weeks after `today` on a council's forward plan, or on one subject across every council. For readers with a paid monitor. */
async function plannedDecisions(ctx: JobContext, on: { council: string } | { topic: string }, today: string): Promise<Planned[]> {
  return [
    ...(await ctx.db.execute<Planned>(sql`
      select council_id as "councilId", title, due::text as due, due_month_only as "monthOnly", makers, is_key as "isKey", url
      from planned_decisions
      where ${"council" in on ? sql`council_id = ${on.council}` : sql`${on.topic} = any(topics)`} and listed and taken_item_id is null
        and due > ${today}::date and due <= ${today}::date + 56
      order by due, is_key desc nulls last, council_id, title`)),
  ];
}

export function plannedSection(lang: Lang, on: { council: string } | { topic: string }, list: Planned[]): Section {
  const l = L[lang];
  const watch = "topic" in on;
  const note = watch ? l.watchNote : l.plannedNote;
  return {
    title: watch ? l.watchTitle(topicLabel(lang, on.topic)) : l.planned,
    note: list.some((p) => p.isKey) ? `${note} ${l.key}` : note,
    total: list.length,
    more: { url: page(lang, `/forward-plans?${watch ? `topic=${on.topic}` : `council=${on.council}`}&makers=all`), text: l.plannedMore },
    entries: list.slice(0, watch ? PLANNED_WATCH : PLANNED).map((p, order) => ({
      order,
      label: [watch ? councilName(lang, p.councilId) : "", l.due(p.monthOnly ? formatDate(lang, p.due, "month") : dayMonth(lang, p.due)), p.makers ? l.by(p.makers) : "", p.isKey ? l.keyShort : ""].filter(Boolean).join(". "),
      head: p.title,
      url: p.url,
    })) satisfies Entry[],
  };
}

/** Told once to each reader who follows a council that has said no to us, and null from then on. */
export function stoppedSection(lang: Lang, id: string, told: ReadonlySet<string>): Section | null {
  const key = `week:no-longer-read:${id}`;
  const c = councilConfig(id);
  if (!c || told.has(key)) return null;
  const l = L[lang];
  return { title: l.stopped, total: 1, entries: [{ key, order: 0, label: councilName(lang, id), head: l.stoppedSite, url: meetingsSiteUrl(c) ?? c.website, body: [l.stoppedWhy] }] };
}

export type CouncilWeek = { id: string; decided: Part; coming: Part; planned?: Section };
export type Named = { name: string; part: Part };

/** The weekly email for one reader, or null when there is nothing in it. */
export function weeklyLetter(
  lang: Lang,
  readerId: string,
  from: string,
  to: string,
  { words, councils, watched, topics }: { words: Named[]; councils: CouncilWeek[]; watched: Section[]; topics: Named[] },
): Letter | null {
  const l = L[lang];
  const groups: Group[] = [];
  const sections = (list: Named[]) => list.map((x) => x.part).filter(isPart);
  if (sections(words).length) groups.push({ title: l.words, sections: sections(words) });
  for (const c of councils) {
    const parts = [c.decided, c.coming, ...(c.planned ? [c.planned] : [])].filter(isPart);
    if (!parts.length) continue;
    // The name stands above its parts, unless the whole email is about this council and has it for a title.
    groups.push(councils.length > 1 ? { title: councilName(lang, c.id), url: page(lang, `/${c.id}`), sections: parts } : { sections: parts });
  }
  if (watched.length) groups.push({ sections: watched });
  if (sections(topics).length) groups.push({ title: l.topics, sections: sections(topics) });
  if (!groups.length) return null;

  const quiet = [
    ...words.filter((w) => w.part === "nothing new").map((w) => `“${w.name}”`),
    ...councils.filter((c) => !isPart(c.decided) && !isPart(c.coming) && !c.planned).map((c) => councilName(lang, c.id)),
    ...topics.filter((t) => t.part === "nothing new").map((t) => t.name),
  ];
  const sameMonth = from.slice(0, 7) === to.slice(0, 7);
  const range = l.range(sameMonth ? String(Number(from.slice(8))) : dayMonth(lang, from, "date"), dayMonth(lang, to, "date"));
  const only = councils.length === 1 ? councilName(lang, councils[0].id) : null;
  return letter(lang, readerId, {
    subject: `${only ?? (councils.length ? l.subject : l.noCouncils)}: ${range}`,
    title: only ?? (councils.length ? l.title : l.noCouncils),
    under: range,
    groups,
    quiet: quiet.length ? l.quiet(quiet.join(", ")) : null,
  });
}

/**
 * The Saturday whose emails go out on `today`: its own, or the last one's on a Sunday or Monday while they haven't all
 * gone. `done` is the last Saturday whose emails all went.
 */
export function issueFor(today: string, done: string | null): string | null {
  const sinceSaturday = (new Date(`${today}T12:00:00Z`).getUTCDay() + 1) % 7;
  if (sinceSaturday > 2) return null;
  const saturday = addDays(today, -sinceSaturday);
  return saturday === done ? null : saturday;
}

const DONE = "digest:done";
const DAY = 86_400_000;

export const digestJob: Job = {
  name: "digest",
  description: "The weekly email, to readers who confirmed they want it",
  quiet: true,
  async run(ctx) {
    const mode = sending(ctx);
    if (mode === "off") return;
    const started = new Date();
    const today = ukToday(started);
    const issue = ctx.args.now === true ? today : issueFor(today, (await ctx.getState<{ issue: string }>(DONE))?.issue ?? null);
    if (!issue) {
      ctx.log("no weekly email to send today");
      return;
    }
    const readers = await ctx.db
      .select()
      .from(subscribers)
      .where(
        and(
          eq(subscribers.status, "active"),
          sql`(${subscribers.digestSentAt} is null or ${subscribers.digestSentAt} < (${issue}::date - 4)::timestamp at time zone 'Europe/London')`,
        ),
      );
    // Since each reader's last email. Someone new, or away for three weeks, is told about the past week.
    const sinceFor = (r: (typeof readers)[number]) => (r.digestSentAt && r.digestSentAt.getTime() > started.getTime() - 21 * DAY ? r.digestSentAt.getTime() : started.getTime() - 7 * DAY);
    const room = newsroom(ctx, readers, Math.min(started.getTime(), ...readers.map(sinceFor)), today);
    // Paid extras (only while MONITORS_PAID=1): the forward plan for a monitor's councils, or for a watch's subject everywhere.
    const monitored = await monitorCouncilsByReader(ctx);
    const watching = await watchedTopicsByReader(ctx);

    const problems = await sendEach(
      ctx,
      mode,
      readers,
      async (r) => {
        const lang: Lang = r.lang === "cy" ? "cy" : "en";
        const l = L[lang];
        const log = await ctx.db.select({ key: alertLog.key }).from(alertLog).where(and(eq(alertLog.subscriberId, r.id), like(alertLog.key, "week:%")));
        const followed = r.councils.filter((c) => councilConfig(c));
        const reader: Reader = { lang, councils: followed, since: sinceFor(r), told: new Set(log.map((x) => x.key)), weekly: true };
        const words: Named[] = [];
        for (const name of r.keywords) words.push({ name, part: await room.word(reader, name) });
        const councils: CouncilWeek[] = [];
        for (const id of followed) {
          if (saidNo(id)) {
            const stopped = stoppedSection(lang, id, reader.told);
            if (stopped) councils.push({ id, decided: stopped, coming: "nothing new" });
            continue;
          }
          const plan = monitored.get(r.id)?.includes(id) ? await plannedDecisions(ctx, { council: id }, today) : [];
          councils.push({
            id,
            decided: await room.decided(reader, id, l.decided),
            coming: await room.coming(reader, id),
            // Left out when the plan is empty, so a council whose plan isn't read never looks as if it plans nothing.
            ...(plan.length ? { planned: plannedSection(lang, { council: id }, plan) } : {}),
          });
        }
        const watched: Section[] = [];
        for (const slug of watching.get(r.id) ?? []) {
          const plan = TOPIC_BY_SLUG.has(slug) ? await plannedDecisions(ctx, { topic: slug }, today) : [];
          if (plan.length) watched.push(plannedSection(lang, { topic: slug }, plan));
        }
        const topics: Named[] = [];
        for (const slug of r.topics) if (TOPIC_BY_SLUG.has(slug)) topics.push({ name: topicLabel(lang, slug), part: await room.topic(reader, slug) });
        return weeklyLetter(lang, r.id, addDays(ukToday(new Date(sinceFor(r))), 1), today, { words, councils, watched, topics });
      },
      async (r, shown) => {
        if (shown.length) await ctx.db.insert(alertLog).values(shown.map((key) => ({ subscriberId: r.id, key, sentAt: started }))).onConflictDoNothing();
        // Also when there was nothing to tell them, so that next week's looks back to here.
        await ctx.db.update(subscribers).set({ digestSentAt: started }).where(eq(subscribers.id, r.id));
      },
    );
    if (mode === "send" && !problems.length) await ctx.setState(DONE, { issue });
    if (problems.length) throw new PartialFailure(`Some weekly emails were not sent, and are tried again until Monday: ${problems.join("; ")}`);
  },
};
