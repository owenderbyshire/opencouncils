/**
 * Committees, councillors and meetings for councils that use CMIS rather than
 * ModernGov (pipeline/sources/cmis.ts). Records go into the same tables as every
 * other council's, keyed by CMIS's own ids, and link back to the council's pages.
 * What was on each agenda and what was decided come from the `cmis-papers` job, for Norwich and Warwick only.
 *
 * Each night reads the meetings that can have changed: those of the past fortnight and those to come. A committee's
 * earlier ones are read once a week, a seventh of the committees each night.
 *
 *   pnpm pipeline cmis [--council norwich] [--from 2022-05-01] [--all]   # --all reads every committee's earlier meetings too
 *   pnpm pipeline cmis --dry          # reads the councillors and who sits on each committee, says what it found and stores nothing
 *   pnpm pipeline cmis --tidy-wards   # reads the councillors only, and takes out the wards held under a name that can't be one (wrongWards)
 */
import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { committeeMembers, committees, councillors, meetings, wards } from "../../src/db/schema";
import { CMIS_COUNCILS } from "../../data/curated/councils";
import { fetchText } from "../lib/http";
import { PartialFailure, type Job } from "../lib/job";
import { recordRead } from "../lib/reads";
import { permission } from "../lib/robots";
import { slugify } from "../lib/text";
import { addDays, argString, mapLimit, today } from "../lib/util";
import { wardKey } from "../lib/ward-codes";
import { committeeKind, committeeRole, partyIdFor } from "../sources/moderngov";
import type { WardProfilesState } from "./ward-profiles";
import { cmisCategoryLinks, cmisMeetingPages, cmisPeopleLinks, isPlainName, parseCmisCommittees, parseCmisMeetings, parseCmisMembers, parseCmisPeople, parseCmisProfile, startsALabel, type CmisCommittee, type CmisMeeting, type CmisMeetingPages, type CmisMember, type CmisPerson } from "../sources/cmis";

/**
 * The wards held under a name that can't be one, each with its right ward: the longest of the council's own that its
 * address starts with, or null where none does. Until 24 December 2026 the text after a ward's name on a councillor's
 * page, often an address, could be stored as part of it. So could the first word of the next label, which leaves a name
 * that looks right: "Lomond Work".
 */
export function wrongWards(held: Array<{ slug: string; name: string }>, listed: string[]): Map<string, string | null> {
  const out = new Map<string, string | null>();
  for (const w of held) {
    if (listed.includes(w.slug)) continue;
    const right = listed.filter((s) => w.slug.startsWith(`${s}-`)).sort((a, b) => b.length - a.length)[0] ?? null;
    if (!isPlainName(w.name) || (right && startsALabel(w.slug.slice(right.length + 1)))) out.set(w.slug, right);
  }
  return out;
}

/**
 * Councillors the site lists twice, each by the entry left out, with the one that stands for both. Birmingham's list has
 * one person under two numbers, one of them with no ward on its page. Two people who share a name each have a ward, and
 * a page that could not be read says nothing.
 */
export function listedTwice(people: Array<{ id: number; name: string; ward: string | null; read: boolean }>): Map<number, number> {
  const out = new Map<number, number>();
  for (const p of people.filter((x) => x.read && !x.ward)) {
    const same = people.filter((x) => x.id !== p.id && x.read && x.ward && x.name.toLowerCase() === p.name.toLowerCase());
    if (same.length === 1) out.set(p.id, same[0].id);
  }
  return out;
}

/**
 * Committees the council has set up again under the same name, as Castle Point does with all of its own each year: every
 * earlier one, known by its last meeting coming before the first of a later one. Two of a name that meet side by side are
 * two committees.
 */
export function setUpAgain(list: Array<{ id: number; name: string; first: string; last: string }>): Set<number> {
  const name = (s: string) => s.toLowerCase().replace(/\s+/g, " ").trim();
  return new Set(list.filter((a) => list.some((b) => name(b.name) === name(a.name) && b.first > a.last)).map((a) => a.id));
}

/**
 * Everyone on a committee, from every page of the table on its own page. Null when the page has no table or part of it
 * can't be read, so that a full list held is never replaced by part of one. Six of these sites have a robots file that
 * closes every page (found on 24 December 2026). They are asked for nothing they weren't asked for before that, so a
 * table that runs to a second page is left out there until the council agrees.
 */
export async function readMembers(page: { text: string; url: string }): Promise<CmisMember[] | null> {
  const first = parseCmisMembers(page.text, page.url, today());
  if (!first?.whole) return null;
  if (first.more.length && (await permission(first.more[0].url)) !== "allowed") return null;
  const all = new Map(first.members.map((m) => [m.id, m]));
  const rest = new Map(first.more.map((m) => [m.page, m.url]));
  // Going through the map while it grows: a long table links to its later pages only from the ones before them.
  for (const url of rest.values()) {
    const next = await fetchText(url, { fresh: true });
    const read = next.ok ? parseCmisMembers(next.text, next.url, today()) : null;
    if (!read?.whole || rest.size > 20) return null;
    for (const m of read.members) all.set(m.id, m);
    for (const m of read.more) if (!rest.has(m.page)) rest.set(m.page, m.url);
  }
  return [...all.values()];
}

/**
 * A committee's meetings since `from`, given the page its table opens at, which has the next one. The pages after that are
 * read, and those before it until one starts before the day `back`. Where the table doesn't say which of its pages this
 * is, all of them are read. A page that can't be read ends it, and what was read is kept.
 */
export async function readMeetings(first: { text: string; url: string }, { from, back }: { from: string; back: string }): Promise<{ meetings: CmisMeeting[]; pages: number; error: string | null }> {
  const { at, others } = cmisMeetingPages(first.text, first.url);
  const meetings = new Map<number, CmisMeeting>();
  const turned = new Set<number>();
  let oldest = "9999";
  const keep = (page: { text: string; url: string }) => {
    for (const m of parseCmisMeetings(page.text, page.url)) {
      if (m.date < oldest) oldest = m.date;
      if (m.date >= from) meetings.set(m.id, m);
    }
  };
  /** The next page to turn to: the nearest after the first one read, then the nearest before it. Each links to its neighbours. */
  const next = (): number | undefined => {
    const left = [...others.keys()].filter((n) => !turned.has(n)).sort((a, b) => a - b);
    if (at === null) return left[0];
    return left.find((n) => n > at) ?? (oldest >= back ? left.at(-1) : undefined);
  };
  const read = (error: string | null) => ({ meetings: [...meetings.values()], pages: turned.size + 1, error });

  keep(first);
  for (let n = next(); n !== undefined && turned.size < 60; n = next()) {
    turned.add(n);
    const page = await fetchText(others.get(n)!, { fresh: true });
    if (!page.ok) return read(page.error);
    keep(page);
    for (const [m, url] of cmisMeetingPages(page.text, page.url).others) if (m !== at && !others.has(m)) others.set(m, url);
  }
  return read(null);
}

export const cmisJob: Job = {
  name: "cmis",
  watches: [{ tags: ["committees", "councillors", "meetings"], sources: [{ table: "committees" }, { table: "committee_members" }, { table: "councillors" }, { table: "wards" }, { table: "meetings" }] }],
  description: "Committees, councillors and meetings of councils that use CMIS",
  async run(ctx) {
    const only = argString(ctx.args, "council");
    const from = argString(ctx.args, "from") ?? "2022-05-01";
    const dry = ctx.args.dry === true;
    const tidy = ctx.args["tidy-wards"] === true;
    const list = CMIS_COUNCILS.filter((c) => !only || c.id === only);
    const fortnightAgo = addDays(today(), -14);
    /** Each committee has one night a week when its earlier meetings are read too. */
    const itsNight = (committeeId: number) => ctx.args.all === true || (committeeId + Date.parse(today()) / 86_400_000) % 7 === 0;
    if (only && !list.length) throw new Error(`No active CMIS council called "${only}"`);
    const problems: string[] = [];

    for (const council of list) {
      const id = council.id;
      // The census records an address that may lack the site's own folder (Norwich is at /live), so try the usual ones.
      const recorded = String(council.recordsUrl).replace(/\/+$/, "");
      const candidates = [...new Set([recorded, `${recorded}/live`, `${recorded}/${council.id.replace(/-.*/, "")}`])];
      const found = new Map<number, CmisCommittee>();
      let root = recorded;
      let menu = { text: "", url: recorded };
      const tryPage = async (url: string) => {
        const list = await fetchText(url, { fresh: true });
        if (!list.ok) return;
        menu = { text: list.text, url: list.url };
        for (const c of parseCmisCommittees(list.text, list.url)) found.set(c.id, c);
        for (const cat of cmisCategoryLinks(list.text, list.url).slice(0, 25)) {
          const sub = await fetchText(cat, { fresh: true });
          if (sub.ok) for (const c of parseCmisCommittees(sub.text, sub.url)) found.set(c.id, c);
        }
      };
      for (const cand of candidates) {
        for (const page of ["Committees.aspx", "Committee.aspx"]) {
          await tryPage(`${cand}/${page}`);
          if (found.size) break;
        }
        if (found.size) {
          root = cand;
          break;
        }
      }
      if (!found.size) {
        // Some sites keep the committees page in another folder: follow the home page's own link to it.
        for (const cand of candidates) {
          const home = await fetchText(`${cand}/`, { fresh: true });
          if (!home.ok) continue;
          const links = [...home.text.matchAll(/href="([^"#?]*Committees?\.aspx)"/gi)].map((m) => {
            try {
              return new URL(m[1].replace(/&amp;/g, "&"), home.url).toString();
            } catch {
              return "";
            }
          }).filter(Boolean);
          for (const u of [...new Set(links)].slice(0, 3)) {
            await tryPage(u);
            if (found.size) {
              root = u.replace(/\/[^/]*$/, "");
              break;
            }
          }
          if (found.size) break;
        }
      }
      if (found.size < 3) {
        problems.push(`${id}: only ${found.size} committees found: the pages may have changed`);
        continue;
      }
      const meetingRows: CmisMeeting[] = [];
      const sitting = new Map<number, CmisMember[] | null>();
      const tables: CmisMeetingPages[] = [];
      if (dry)
        await mapLimit([...found.values()], 2, async (c) => {
          const page = await fetchText(c.url, { fresh: true });
          sitting.set(c.id, page.ok ? await readMembers(page) : null);
          if (page.ok) tables.push(cmisMeetingPages(page.text, page.url));
        });
      /** Each committee's first and last meeting among all those held. */
      const whenMet = async () => [
        ...(await ctx.db.execute<{ id: number; name: string; first: string; last: string }>(sql`
          select c.id, c.name_en as name, min(m.date)::text as first, max(m.date)::text as last from committees c
          join meetings m on m.council_id = c.council_id and m.committee_id = c.id and not m.cancelled where c.council_id = ${id} group by 1, 2`)),
      ];
      const heldBefore = await whenMet();
      const met = new Set(heldBefore.map((c) => c.id));
      const over = setUpAgain(heldBefore);
      let answered = 0;
      for (const c of dry || tidy ? [] : found.values()) {
        const row = { councilId: id, id: c.id, nameEn: c.name, nameCy: null, category: null, kind: committeeKind(c.name, council), active: true, sourceUrl: c.url };
        await ctx.db.insert(committees).values(row).onConflictDoUpdate({ target: [committees.councilId, committees.id], set: row });
        ctx.count("committees");
        // One set up again since under the same name has no meetings to come.
        if (over.has(c.id) && !itsNight(c.id)) continue;
        const page = await fetchText(c.url, { fresh: true });
        if (!page.ok) {
          problems.push(`${id}: committee ${c.id} page ${page.error}`);
          continue;
        }
        answered++;
        sitting.set(c.id, await readMembers(page));
        const read = await readMeetings(page, { from, back: !met.has(c.id) || itsNight(c.id) ? from : fortnightAgo });
        if (read.error) problems.push(`${id}: committee ${c.id} page ${read.error}`);
        for (const m of read.meetings) meetingRows.push({ ...m, committeeId: c.id });
        ctx.count("pages of meetings", read.pages);
      }
      if (!dry && !tidy) await recordRead(ctx, id, "calendar", answered ? "ok" : "failed", answered);
      const unique = new Map(meetingRows.map((m) => [m.id, m]));
      for (const m of unique.values()) {
        const row = {
          councilId: id,
          id: m.id,
          committeeId: m.committeeId,
          date: m.date,
          startTime: m.startTime,
          status: m.status,
          cancelled: m.cancelled,
          location: m.venue,
          sourceUrl: m.url,
        };
        await ctx.db.insert(meetings).values(row).onConflictDoUpdate({ target: [meetings.councilId, meetings.id], set: row });
        ctx.count("meetings");
      }
      // From every meeting held, not only tonight's, so that a page that could not be read changes nothing.
      const earlier = setUpAgain(await whenMet());
      if (earlier.size) ctx.log(`${id}: ${earlier.size} committees have been set up again since under the same name; they are kept for their meetings only`);
      if (earlier.size && !dry && !tidy) await ctx.db.update(committees).set({ active: false }).where(and(eq(committees.councilId, id), inArray(committees.id, [...earlier])));

      // 2. Councillors, each with a look at their own page for ward and party.
      let people: CmisPerson[] = [];
      let trouble = "";
      for (const url of new Set([...cmisPeopleLinks(menu.text, menu.url).slice(0, 3), `${root}/Councillors.aspx`])) {
        const page = await fetchText(url, { fresh: true });
        people = page.ok ? parseCmisPeople(page.text, page.url) : [];
        if (people.length >= 5) break;
        trouble = page.ok ? `lists only ${people.length}` : page.error;
      }
      if (people.length < 5) {
        problems.push(`${id}: councillors page ${trouble}`);
        continue;
      }
      const entries = await mapLimit(people, 4, async (p) => {
        const r = await fetchText(p.url, { fresh: true });
        return { ...p, ...(r.ok ? parseCmisProfile(r.text) : { party: null, ward: null, unread: false }), read: r.ok };
      });
      const twice = listedTwice(entries);
      const profiles = entries.filter((p) => !twice.has(p.id));
      const unclear = profiles.filter((p) => p.unread).length;
      if (unclear) ctx.warn(`${id}: ${unclear} councillor pages give text for the party or ward that can't be its name; left empty`);
      const seats = new Map<string, { name: string; seats: number }>();
      for (const p of profiles) {
        if (!p.ward) continue;
        const slug = slugify(p.ward);
        seats.set(slug, { name: p.ward, seats: (seats.get(slug)?.seats ?? 0) + 1 });
      }
      const held = await ctx.db.select({ slug: wards.slug, name: wards.nameEn }).from(wards).where(eq(wards.councilId, id));
      const wrong = wrongWards(held, [...seats.keys()]);
      if (dry) {
        // Counts alone, because the logs are public. The census's list puts the council in brackets after a name that
        // several have.
        const known = new Set(Object.values((await ctx.getState<WardProfilesState>("ward-profiles"))?.wards ?? {}).map((w) => wardKey(w.name.replace(/ \([^)]*\)$/, ""))));
        const official = (name: string) => known.has(wardKey(name.replace(/^(?:Ward )?\d+ - | Ward$/gi, "")));
        const listed = [...seats.values()].filter((w) => official(w.name));
        const former = await ctx.db.select({ ward: councillors.wardSlug }).from(councillors).where(and(eq(councillors.councilId, id), eq(councillors.current, false)));
        const roles = new Map<string, number>();
        const lists = [...sitting.values()].filter((l) => l !== null);
        const listedPeople = new Set(entries.map((p) => p.id));
        for (const m of lists.flat()) roles.set(committeeRole(m.role), (roles.get(committeeRole(m.role)) ?? 0) + 1);
        ctx.log(`${id}: ${found.size} committees, ${lists.length} with a list of members read whole, ${lists.filter((l) => l.length).length} of them with someone on it: ${JSON.stringify([...roles])}; ${lists.flat().filter((m) => !listedPeople.has(m.id)).length} places held by someone not on the list of councillors`);
        for (const c of found.values()) {
          if (committeeKind(c.name, council) !== "cabinet") continue;
          const posts = sitting.get(c.id)?.map((m) => m.role);
          ctx.log(`${id}: the Cabinet, committee ${c.id}: ${posts ? `${posts.length} on it, with ${new Set(posts).size} different posts` : "not read"}`);
        }
        const long = tables.filter((t) => t.others.size);
        ctx.log(`${id}: the meetings of ${long.length} committees run to more than one page. ${long.filter((t) => t.at === null).length} of them don't say which page they open at. The others have ${long.reduce((n, t) => n + (t.at ? t.at - 1 : 0), 0)} pages before that one and ${long.reduce((n, t) => n + [...t.others.keys()].filter((p) => t.at !== null && p > t.at).length, 0)} after it`);
        if (twice.size) ctx.log(`${id}: ${twice.size} listed twice, counted once`);
        ctx.log(`${id}: ${profiles.length} councillors, of them ${profiles.filter((p) => !p.read).length} with a page that could not be read, ${profiles.filter((p) => p.read && !p.ward).length} with no ward and ${profiles.filter((p) => p.read && !p.party).length} with no party`);
        ctx.log(`${id}: ${seats.size} wards, ${listed.length} of them on the census's list, with ${listed.reduce((n, w) => n + w.seats, 0)} councillors`);
        ctx.log(`${id}: ${held.length} wards held, ${wrong.size} under a name that can't be one (${[...wrong.values()].filter((r) => !r).length} with no right ward found), ${held.filter((w) => !seats.has(w.slug) && !wrong.has(w.slug)).length} others not listed now; ${former.length} former councillors, ${former.filter((f) => f.ward && wrong.has(f.ward)).length} of them at a wrong ward`);
        continue;
      }
      for (const [slug, w] of seats)
        await ctx.db.insert(wards).values({ councilId: id, slug, nameEn: w.name, seats: w.seats }).onConflictDoUpdate({ target: [wards.councilId, wards.slug], set: { nameEn: w.name, seats: w.seats } });
      for (const p of profiles) {
        const row = {
          councilId: id,
          id: p.id,
          name: p.name,
          honorific: null,
          // A page that could not be read tonight leaves the ward and party as they were.
          ...(p.read ? { wardSlug: p.ward ? slugify(p.ward) : null, partyLabel: p.party, partyId: partyIdFor(p.party) } : {}),
          groupLabel: null,
          photoUrl: null,
          sourceUrl: p.url,
          keyPosts: [] as string[],
          termStart: null,
          current: true,
          updatedAt: new Date(),
        };
        await ctx.db.insert(councillors).values(row).onConflictDoUpdate({ target: [councillors.councilId, councillors.id], set: row });
        ctx.count("councillors");
      }
      await ctx.db.update(councillors).set({ current: false }).where(and(eq(councillors.councilId, id), notInArray(councillors.id, profiles.map((p) => p.id))));
      // 3. Who sits on each committee, for the lists read whole: councillors only, so an entry for someone who has left is passed over.
      const now = new Set(profiles.map((p) => p.id));
      for (const [committeeId, read] of sitting) {
        const list = earlier.has(committeeId) ? [] : read;
        if (!list) continue;
        const places = new Map<number, CmisMember>();
        for (const m of list) {
          const who = twice.get(m.id) ?? m.id;
          if (now.has(who) && (who === m.id || !places.has(who))) places.set(who, m);
        }
        if (list.length && !places.size) continue;
        await ctx.db.transaction(async (tx) => {
          await tx.delete(committeeMembers).where(and(eq(committeeMembers.councilId, id), eq(committeeMembers.committeeId, committeeId)));
          if (places.size) await tx.insert(committeeMembers).values([...places].map(([councillorId, m]) => ({ councilId: id, committeeId, councillorId, role: committeeRole(m.role), roleRaw: m.role })));
        });
        ctx.count("places on committees", places.size);
      }
      const unlisted = [...sitting.values()].filter((l) => l === null).length;
      if (unlisted) ctx.log(`${id}: ${unlisted} committees' members could not be read in full; what is held for them was left as it was`);
      const unread = profiles.filter((p) => !p.read).length;
      if (unread) ctx.warn(`${id}: ${unread} councillor pages could not be read; their ward and party were left as they were`);
      if (wrong.size && !tidy) ctx.warn(`${id}: ${wrong.size} wards are held under a name that can't be one; --tidy-wards takes them out`);
      else if (wrong.size) {
        await ctx.db.transaction(async (tx) => {
          for (const [slug, right] of wrong) {
            await tx.update(councillors).set({ wardSlug: right }).where(and(eq(councillors.councilId, id), eq(councillors.wardSlug, slug)));
            await tx.delete(wards).where(and(eq(wards.councilId, id), eq(wards.slug, slug)));
          }
        });
        ctx.count("wrong wards taken out", wrong.size);
      }
      ctx.touched.add("committees").add("councillors").add("meetings");
    }
    if (problems.length) throw new PartialFailure(`cmis: ${problems.join("; ")}`);
  },
};
