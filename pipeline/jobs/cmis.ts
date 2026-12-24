/**
 * Committees, councillors and meetings for councils that use CMIS rather than
 * ModernGov (pipeline/sources/cmis.ts). Records go into the same tables as every
 * other council's, keyed by CMIS's own ids, and link back to the council's pages.
 * Agendas and minutes are not read yet: a meeting links to its CMIS page.
 *
 *   pnpm pipeline cmis [--council norwich] [--from 2022-05-01]
 *   pnpm pipeline cmis --dry          # reads the councillors only, says what it found and stores nothing
 *   pnpm pipeline cmis --tidy-wards   # reads the councillors only, and takes out the wards held under a name that can't be one (wrongWards)
 */
import { and, eq, notInArray } from "drizzle-orm";
import { committees, councillors, meetings, wards } from "../../src/db/schema";
import { CMIS_COUNCILS } from "../../data/curated/councils";
import { fetchText } from "../lib/http";
import { PartialFailure, type Job } from "../lib/job";
import { slugify } from "../lib/text";
import { argString, mapLimit } from "../lib/util";
import { wardKey } from "../lib/ward-codes";
import { committeeKind, partyIdFor } from "../sources/moderngov";
import type { WardProfilesState } from "./ward-profiles";
import { cmisCategoryLinks, cmisPageLinks, cmisPeopleLinks, isPlainName, parseCmisCommittees, parseCmisMeetings, parseCmisPeople, parseCmisProfile, startsALabel, type CmisCommittee, type CmisMeeting, type CmisPerson } from "../sources/cmis";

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

export const cmisJob: Job = {
  name: "cmis",
  watches: [{ tags: ["committees", "councillors", "meetings"], sources: [{ table: "committees" }, { table: "councillors" }, { table: "wards" }, { table: "meetings" }] }],
  description: "Committees, councillors and meetings of councils that use CMIS",
  async run(ctx) {
    const only = argString(ctx.args, "council");
    const from = argString(ctx.args, "from") ?? "2022-05-01";
    const dry = ctx.args.dry === true;
    const tidy = ctx.args["tidy-wards"] === true;
    const list = CMIS_COUNCILS.filter((c) => !only || c.id === only);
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
      for (const c of dry || tidy ? [] : found.values()) {
        const row = { councilId: id, id: c.id, nameEn: c.name, nameCy: null, category: null, kind: committeeKind(c.name), active: true, sourceUrl: c.url };
        await ctx.db.insert(committees).values(row).onConflictDoUpdate({ target: [committees.councilId, committees.id], set: row });
        ctx.count("committees");
        // The committee page lists its meetings, ten to a page.
        const seen = new Set<string>();
        const queue = [c.url];
        for (let n = 0; queue.length && n < 25; n++) {
          const url = queue.shift()!;
          if (seen.has(url)) continue;
          seen.add(url);
          const page = await fetchText(url, { fresh: true });
          if (!page.ok) {
            problems.push(`${id}: committee ${c.id} page ${page.error}`);
            break;
          }
          for (const m of parseCmisMeetings(page.text, page.url)) if (m.date >= from) meetingRows.push({ ...m, committeeId: c.id });
          queue.push(...cmisPageLinks(page.text, page.url).filter((u) => !seen.has(u)));
        }
      }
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
      const profiles = await mapLimit(people, 4, async (p) => {
        const r = await fetchText(p.url, { fresh: true });
        return { ...p, ...(r.ok ? parseCmisProfile(r.text) : { party: null, ward: null, unread: false }), read: r.ok };
      });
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
        // The logs are public, so only a name on the census's list of wards is printed. The list puts the council in
        // brackets after a name that several have.
        const known = new Set(Object.values((await ctx.getState<WardProfilesState>("ward-profiles"))?.wards ?? {}).map((w) => wardKey(w.name.replace(/ \([^)]*\)$/, ""))));
        const official = (name: string) => known.has(wardKey(name.replace(/^(?:Ward )?\d+ - | Ward$/gi, "")));
        const names = [...seats.values()].filter((w) => official(w.name)).map((w) => `${w.name} (${w.seats})`).sort();
        const former = await ctx.db.select({ ward: councillors.wardSlug }).from(councillors).where(and(eq(councillors.councilId, id), eq(councillors.current, false)));
        ctx.log(`${id}: ${profiles.length} councillors, of them ${profiles.filter((p) => !p.read).length} with a page that could not be read, ${profiles.filter((p) => p.read && !p.ward).length} with no ward and ${profiles.filter((p) => p.read && !p.party).length} with no party`);
        ctx.log(`${id}: ${seats.size} wards, ${names.length} of them on the census's list: ${names.join(", ")}`);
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
