/**
 * Committees, councillors and meetings for councils that use CMIS rather than
 * ModernGov (pipeline/sources/cmis.ts). Records go into the same tables as every
 * other council's, keyed by CMIS's own ids, and link back to the council's pages.
 * Agendas and minutes are not read yet: a meeting links to its CMIS page.
 *
 *   pnpm pipeline cmis [--council norwich] [--from 2022-05-01]
 */
import { and, eq, notInArray } from "drizzle-orm";
import { committees, councillors, meetings, wards } from "../../src/db/schema";
import { CMIS_COUNCILS } from "../../data/curated/councils";
import { fetchText } from "../lib/http";
import { PartialFailure, type Job } from "../lib/job";
import { slugify } from "../lib/text";
import { argString, mapLimit } from "../lib/util";
import { committeeKind, partyIdFor } from "../sources/moderngov";
import { cmisCategoryLinks, cmisPageLinks, parseCmisCommittees, parseCmisMeetings, parseCmisPeople, parseCmisProfile, type CmisCommittee, type CmisMeeting } from "../sources/cmis";

export const cmisJob: Job = {
  name: "cmis",
  watches: [{ tags: ["committees", "councillors", "meetings"], sources: [{ table: "committees" }, { table: "councillors" }, { table: "meetings" }] }],
  description: "Committees, councillors and meetings of councils that use CMIS",
  async run(ctx) {
    const only = argString(ctx.args, "council");
    const from = argString(ctx.args, "from") ?? "2022-05-01";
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
      const tryPage = async (url: string) => {
        const list = await fetchText(url, { fresh: true });
        if (!list.ok) return;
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
      for (const c of found.values()) {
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
      const peoplePage = await fetchText(`${root}/Councillors.aspx`, { fresh: true });
      const people = peoplePage.ok ? parseCmisPeople(peoplePage.text, peoplePage.url) : [];
      if (people.length < 5) {
        problems.push(`${id}: councillors page ${peoplePage.ok ? `lists only ${people.length}` : peoplePage.error}`);
        continue;
      }
      const profiles = await mapLimit(people, 4, async (p) => {
        const r = await fetchText(p.url, { fresh: true });
        return { ...p, ...(r.ok ? parseCmisProfile(r.text) : { party: null, ward: null }), read: r.ok };
      });
      const seats = new Map<string, { name: string; seats: number }>();
      for (const p of profiles) {
        if (!p.ward) continue;
        const slug = slugify(p.ward);
        seats.set(slug, { name: p.ward, seats: (seats.get(slug)?.seats ?? 0) + 1 });
      }
      for (const [slug, w] of seats)
        await ctx.db.insert(wards).values({ councilId: id, slug, nameEn: w.name, seats: w.seats }).onConflictDoUpdate({ target: [wards.councilId, wards.slug], set: { nameEn: w.name, seats: w.seats } });
      for (const p of profiles) {
        const row = {
          councilId: id,
          id: p.id,
          name: p.name,
          honorific: null,
          wardSlug: p.ward ? slugify(p.ward) : null,
          partyLabel: p.party,
          partyId: partyIdFor(p.party),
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
      if (unread) ctx.warn(`${id}: ${unread} councillor pages could not be read; their ward and party were left empty`);
      ctx.touched.add("committees").add("councillors").add("meetings");
    }
    if (problems.length) throw new PartialFailure(`cmis: ${problems.join("; ")}`);
  },
};
