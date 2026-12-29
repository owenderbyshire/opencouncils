/**
 * The parts of an email that say what is new for one reader: the words they watch for, their subjects and their
 * councils. The same-day alerts and the weekly email are both put together from these.
 */
import { councilConfig } from "../../data/curated/councils";
import { TOPIC_BY_SLUG } from "../../data/curated/topics";
import { formatDate, formatNumber, formatTime, ukToday } from "../../src/i18n/format";
import { opening, tidyMinute, tidyTitle } from "../../src/lib/agenda";
import { committeeName } from "../../src/lib/committees";
import { isListedDecision } from "../../src/lib/meeting-record";
import { standingOf, typeOfMeeting } from "../../src/lib/meeting-status";
import { isNotAMeeting } from "../../src/lib/not-meetings";
import { agendasHeld, comingMeetings, decidedMeetings, detailsOf, idOf, isNews, itemKey, itemsMentioning, itemsOnTopic, jsPattern, meetingKey, nearestFirst, wordKey, type ComingMeeting, type Item, type ItemDetail } from "./alerts";
import type { JobContext } from "./job";
import { NIGHTLY_DAYS } from "./late-minutes";
import { dayMonth, page, type Entry, type Lang, type Section } from "./letter";

const L = {
  en: {
    agenda: "On the agenda",
    wasOnAgenda: "Was on the agenda",
    minutes: "Minutes published",
    decided: "Decided",
    met: (day: string) => `Met on ${day}`,
    inPaper: (paper: string, words: string | null) => (words ? `In “${paper}”: ${words}` : `One of its papers is “${paper}”.`),
    decisions: (n: string, one: boolean, what: string) => `${n} ${one ? "decision" : "decisions"}${what ? `: ${what}` : ""}`,
    search: (word: string) => `Search for “${word}”`,
    topic: (name: string) => `See more on ${name}`,
    meetings: (council: string) => `See the meetings of ${council}`,
    coming: "Coming up",
    datesOnly: "We read only this council's meeting dates so far, not its agendas or decisions.",
    types: { extraordinary: "Extraordinary meeting", special: "Special meeting", budget: "Budget meeting", annual: "Annual meeting", additional: "Additional meeting", reserve: "Held only if needed" },
    provisional: "Provisional: the council hasn't confirmed this date",
    moved: "Marked as moved, so check the date with the council",
  },
  cy: {
    agenda: "Ar yr agenda",
    wasOnAgenda: "Roedd ar yr agenda",
    minutes: "Cofnodion wedi'u cyhoeddi",
    decided: "Penderfynwyd",
    met: (day: string) => `Cyfarfod: ${day}`,
    inPaper: (paper: string, words: string | null) => (words ? `Yn “${paper}”: ${words}` : `Un o'r papurau yw “${paper}”.`),
    decisions: (n: string, one: boolean, what: string) => `${n} ${one ? "penderfyniad" : "o benderfyniadau"}${what ? `: ${what}` : ""}`,
    search: (word: string) => `Chwilio am “${word}”`,
    topic: (name: string) => `Gweld mwy ar ${name}`,
    meetings: (council: string) => `Gweld cyfarfodydd ${council}`,
    coming: "I ddod",
    datesOnly: "Dim ond dyddiadau cyfarfodydd y cyngor hwn rydyn ni'n eu darllen hyd yn hyn, nid ei agendâu na'i benderfyniadau.",
    types: { extraordinary: "Cyfarfod eithriadol", special: "Cyfarfod arbennig", budget: "Cyfarfod cyllideb", annual: "Cyfarfod blynyddol", additional: "Cyfarfod ychwanegol", reserve: "Dim ond os bydd angen" },
    provisional: "Dros dro: nid yw'r cyngor wedi cadarnhau'r dyddiad hwn",
    moved: "Wedi'i nodi fel cyfarfod a symudwyd, felly holwch y cyngor am y dyddiad",
  },
} as const;

/** Entries kept for each part. An email shows as many of them as it has room for. */
const KEPT = 8;
const KEPT_MEETINGS = 6;

export interface Reader {
  lang: Lang;
  /** The councils they follow. None means every council, for words and subjects. */
  councils: readonly string[];
  /** News since this moment, in milliseconds. */
  since: number;
  /** What they have been shown before, and what is already in this email. */
  told: Set<string>;
  /** The weekly email keeps its own record, so it still sums up a week whose alerts have gone out. */
  weekly: boolean;
}

/** One part of an email, or why there isn't one: nothing new, or nothing that isn't in the email already. */
export type Part = Section | "nothing new" | "in the email already";

export const isPart = (p: Part): p is Section => typeof p !== "string";

export const councilName = (lang: Lang, id: string): string => {
  const c = councilConfig(id);
  if (!c) return id;
  return lang === "cy" ? c.shortCy : c.shortEn;
};

export const topicLabel = (lang: Lang, slug: string): string => {
  const t = TOPIC_BY_SLUG.get(slug);
  return t ? (lang === "cy" ? t.cy : t.en) : slug;
};

/** The first sentences of an AI summary that fit. The entry links to the record, which has the rest. */
function firstSentences(text: string, letters: number): string {
  if (text.length <= letters) return text;
  return /^[\s\S]*[.!?](?=\s)/.exec(text.slice(0, letters + 1))?.[0] ?? opening(text, letters);
}

/** Written for the meeting's own page, an overview may end by pointing to a list "below" that the email doesn't have. */
const onItsOwn = (overview: string) => overview.replace(/(?<=[.!?])\s+[^.!?]*\bbelow\.$/i, "");

/** What the council says of a coming meeting beside its name: that it is the budget meeting, or that its date may change. */
function standing(lang: Lang, m: ComingMeeting): string[] {
  const l = L[lang];
  const type = typeOfMeeting(m.status, m.committeeEn);
  const { kind } = standingOf(m.status, m.date);
  return [...(type ? [l.types[type]] : []), ...(kind === "provisional" || kind === "moved" ? [l[kind]] : [])];
}

const committee = (lang: Lang, x: { committeeEn: string; committeeCy: string | null }) => committeeName(lang, x.committeeEn, x.committeeCy).text;
const daysApart = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 86_400_000);
/** A day that has been, with its year when it is some months ago, since minutes can come out as late as that. */
const pastDay = (lang: Lang, date: string, today: string) => (daysApart(today, date) > NIGHTLY_DAYS ? formatDate(lang, date) : dayMonth(lang, date, "date"));
/** Those still to come from the soonest, then those past from the latest. */
const nextThenPast = (date: string, today: string) => (date >= today ? daysApart(date, today) : 1000 + daysApart(today, date));

/** `named`: with the council's name, which a reader who follows only one has no need of. */
export function itemEntry(lang: Lang, i: Item, d: ItemDetail, today: string, named = true): Omit<Entry, "key"> {
  const l = L[lang];
  const [headline, sentence] = lang === "cy" ? [d.headlineCy, d.decidedCy] : [d.headlineEn, d.decidedEn];
  // Before the minutes are out there is nothing to report, whatever a summary of the agenda expects.
  const reported = i.stage !== "agenda" && sentence ? firstSentences(sentence, 320) : null;
  // Agreeing the last minutes is a decision only on paper, and the pages don't list it as one.
  const stage = i.stage === "agenda" ? (i.date >= today ? l.agenda : l.wasOnAgenda) : l[isListedDecision(d.title) ? i.stage : "minutes"];
  const where = d.paper ? l.inPaper(d.paper, d.found) : d.found;
  // The council's own words stand in until there is a summary, unless the line about the word already quotes them.
  const own = i.stage === "decided" && !reported && !where && d.decision ? opening(tidyMinute(d.decision).replace(/\s+/g, " "), 220) : null;
  return {
    order: nextThenPast(i.date, today),
    label: `${stage}: ${named ? `${councilName(lang, i.councilId)}, ` : ""}${committee(lang, d)}, ${i.date >= today ? dayMonth(lang, i.date) : pastDay(lang, i.date, today)}`,
    // Tidying takes off numbers, which is all that a title such as "Item 5" has.
    head: headline || tidyTitle(d.title) || d.title,
    url: page(lang, `/${i.councilId}/meetings/${i.meetingId}#item-${i.itemId}`),
    body: [reported || own, where].filter((b): b is string => Boolean(b)),
    ai: Boolean(headline || reported),
  };
}

/**
 * Looks up news for a run's readers. What several of them ask for is read once. `since` is the furthest back that any of
 * them needs.
 */
export function newsroom(ctx: JobContext, readers: readonly { councils: readonly string[]; keywords: readonly string[] }[], since: number, today: string) {
  const held = new Map<string, Promise<unknown>>();
  const once = <T>(key: string, read: () => Promise<T>): Promise<T> => {
    if (!held.has(key)) held.set(key, read());
    return held.get(key) as Promise<T>;
  };
  // Each word is looked for once, in every council that someone watching for it follows.
  const wanted = new Map<string, Set<string> | "every council">();
  for (const r of readers)
    for (const w of r.keywords) {
      const so = wanted.get(wordKey(w));
      wanted.set(wordKey(w), !r.councils.length || so === "every council" ? "every council" : new Set([...(so ?? []), ...r.councils]));
    }

  async function part(r: Reader, found: Item[], phrase: string | null, about: Pick<Section, "title" | "url" | "more">, everyCouncil = false): Promise<Part> {
    const sinceDay = ukToday(new Date(r.since));
    const key = (i: Item) => `${r.weekly ? "week:" : ""}${itemKey(i)}`;
    const mine = found.filter((i) => isNews(i, r.since, sinceDay) && (everyCouncil || !r.councils.length || r.councils.includes(i.councilId)));
    const fresh = mine.filter((i) => !r.told.has(key(i)));
    if (!fresh.length) return mine.length ? "in the email already" : "nothing new";
    const kept = nearestFirst(fresh, today).slice(0, KEPT);
    const details = await once(`details|${phrase ? wordKey(phrase) : ""}|${kept.map(idOf).join()}`, () => detailsOf(ctx, kept, phrase));
    const entries = kept.flatMap((i) => {
      const d = details.get(idOf(i));
      return d ? [{ ...itemEntry(r.lang, i, d, today, everyCouncil || r.councils.length !== 1), key: key(i) }] : [];
    });
    for (const e of entries) r.told.add(e.key);
    return { ...about, entries, total: fresh.length, mark: phrase ? jsPattern(phrase) : undefined };
  }

  return {
    async word(r: Reader, word: string): Promise<Part> {
      const where = wanted.get(wordKey(word));
      const councils = where instanceof Set ? [...where] : [];
      const found = await once(`word|${wordKey(word)}`, () => itemsMentioning(ctx, word, councils, since, today));
      const only = r.councils.length === 1 ? `&council=${r.councils[0]}` : "";
      return part(r, found, word, { title: `“${word}”`, more: { url: page(r.lang, `/search?q=${encodeURIComponent(`"${word}"`)}${only}`), text: L[r.lang].search(word) } });
    },

    /** `decidedOnly`, from every council: what a paid topic watch brings. */
    async topic(r: Reader, slug: string, decidedOnly = false): Promise<Part> {
      const found = await once(`topic|${slug}`, () => itemsOnTopic(ctx, slug, since, today));
      const name = topicLabel(r.lang, slug);
      const url = page(r.lang, `/topics/${slug}`);
      return part(r, decidedOnly ? found.filter((i) => i.stage === "decided") : found, null, { title: name, url, more: { url, text: L[r.lang].topic(name) } }, decidedOnly);
    },

    /** The meetings of one council whose decisions have come out. */
    async decided(r: Reader, council: string, title: string): Promise<Part> {
      const l = L[r.lang];
      const key = (m: { meetingId: number }) => `${r.weekly ? "week:" : ""}${meetingKey(council, m.meetingId)}`;
      const mine = (await once(`decided|${council}`, () => decidedMeetings(ctx, council, since, today))).filter((m) => m.changed >= r.since);
      const fresh = mine.filter((m) => !r.told.has(key(m)));
      if (!fresh.length) return mine.length ? "in the email already" : "nothing new";
      return {
        title,
        total: fresh.length,
        more: { url: page(r.lang, `/${council}/meetings`), text: l.meetings(councilName(r.lang, council)) },
        entries: fresh.slice(0, KEPT_MEETINGS).map((m) => {
          const overview = r.lang === "cy" ? m.overviewCy : m.overviewEn;
          const named = m.titles.map(tidyTitle).filter(Boolean).slice(0, 3).join("; ");
          const day = pastDay(r.lang, m.date, today);
          return {
            key: key(m),
            order: daysApart(today, m.date),
            // Decisions often come out weeks after the meeting, so the date says what it is. Nobody met for one person's decision.
            label: isNotAMeeting(m.committeeEn) ? day : l.met(day),
            head: committee(r.lang, m),
            url: page(r.lang, `/${council}/meetings/${m.meetingId}`),
            body: overview ? [firstSentences(onItsOwn(overview), 500)] : m.titles.length ? [l.decisions(formatNumber(r.lang, m.titles.length), m.titles.length === 1, named)] : [],
            ai: Boolean(overview),
          };
        }),
      };
    },

    /** One council's meetings in the next fortnight. */
    async coming(r: Reader, council: string): Promise<Part> {
      const l = L[r.lang];
      const next = await once(`coming|${council}`, () => comingMeetings(ctx, council, today));
      if (!next.length) return "nothing new";
      return {
        title: l.coming,
        note: (await once(`agendas|${council}`, () => agendasHeld(ctx, council))) ? undefined : l.datesOnly,
        lines: true,
        total: next.length,
        more: { url: page(r.lang, `/${council}/meetings?when=upcoming`), text: l.meetings(councilName(r.lang, council)) },
        entries: next.slice(0, KEPT_MEETINGS).map((m) => ({
          order: Date.parse(`${m.date}T${m.time?.slice(0, 5) ?? "23:59"}Z`),
          label: `${dayMonth(r.lang, m.date, "short")}${m.time ? `, ${formatTime(r.lang, m.time.slice(0, 5))}` : ""}`,
          head: committee(r.lang, m),
          url: page(r.lang, `/${council}/meetings/${m.meetingId}`),
          body: standing(r.lang, m),
        })),
      };
    },
  };
}
