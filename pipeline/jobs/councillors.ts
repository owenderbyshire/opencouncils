/**
 * Councillors, their wards and the committees they sit on, from ModernGov's
 * GetCouncillorsByWard and GetCommitteesByUser.
 *
 * Councillors who drop out of the council's list are kept, marked as no
 * longer current, so their attendance and declarations stay linked.
 *
 * A list much shorter than the one held never replaces it (looksPartial), nor
 * does a list of other people (looksLikeAnotherCouncils).
 *
 * The list is asked for every night. Who sits on which committee takes a page
 * for each councillor, so on most nights only those who hold a post are asked
 * about (pipeline/lib/committee-places.ts). A run that names a council asks
 * about everyone, and so does every night at councils that share a site.
 *
 *   pnpm pipeline councillors [--council cardiff] [--accept-shorter] [--accept-changed]
 */
import { sharedFilter } from "../../data/curated/shared-sites";
import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { committeeMembers, committees, councillors, executivePosts, wards } from "../../src/db/schema";
import { webServiceUrl } from "../../src/lib/official-urls";
import { isWard } from "../../src/lib/whole-area";
import { everyoneIsDue, listsOf, placesKey, placesLine, type PlacesRead } from "../lib/committee-places";
import { councilsFor } from "../lib/councils";
import { fetchText } from "../lib/http";
import { PartialFailure, type Job } from "../lib/job";
import { eachCouncil } from "../lib/each-council";
import { readLabelsAgain } from "../lib/parties-by-label";
import { CLEAR_NO, readAnswer } from "../lib/refusal";
import { mapLimit, today } from "../lib/util";
import { committeeRole, isCommitteeList, parseCommittees, parseCommitteesByUser, parseCouncillorsByWard, type CouncillorRow, type UserCommittee } from "../sources/moderngov";

/**
 * Whether a list of councillors is too short to replace the one held: more than a tenth, and more than three people,
 * missing at once. Vacancies are fewer than that. A council that has really lost seats is read with --accept-shorter.
 */
export function looksPartial(held: number, listed: number): boolean {
  return held - listed > Math.max(3, held / 10);
}

/**
 * Whether a list is another council's: nobody on it has the number and name of anyone held for this council, serving or
 * not, and fewer than a quarter of the names are known. After an election the councillors who return keep their numbers,
 * and a council that moves to a new site keeps its people, so neither looks like this. Rushmoor's 39 councillors were
 * replaced by its county's 78 for want of this check (14 December 2026).
 */
export function looksLikeAnotherCouncils(held: Array<{ id: number; name: string }>, listed: Array<{ id: number; name: string }>): boolean {
  // Too few held to compare with: a council read for the first time.
  if (held.length < 5) return false;
  const name = (c: { name: string }) => c.name.toLowerCase();
  const known = new Set(held.map((c) => `${c.id} ${name(c)}`));
  const names = new Set(held.map(name));
  return !listed.some((c) => known.has(`${c.id} ${name(c)}`)) && listed.filter((c) => names.has(name(c))).length < listed.length / 4;
}

export const councillorsJob: Job = {
  name: "councillors",
  watches: [
    {
      tags: ["councillors", "committees"],
      sources: [{ table: "councillors" }, { table: "wards" }, { table: "committee_members" }],
    },
  ],
  description: "Councillors, wards and committee membership, from each council's ModernGov web service",
  async run(ctx) {
    const failed: string[] = [];
    const day = today();
    const asked = councilsFor(ctx);
    // First, so that a council whose site doesn't answer tonight has its labels read by today's rule as well.
    await readLabelsAgain(ctx, ctx.args.council === undefined ? null : asked.map((c) => c.id));
    await eachCouncil(ctx, asked, async (council) => {
      const r = await fetchText(webServiceUrl(council.moderngovBase, "GetCouncillorsByWard"), { accept: "text/xml" });
      if (!r.ok) {
        ctx.warn(`${council.id}: councillors could not be fetched (${r.error})`);
        failed.push(`${council.id}: councillors could not be fetched (${r.error})`);
        return;
      }
      const share = sharedFilter(council.id);
      const everyone = parseCouncillorsByWard(r.text);
      // Memberships read while splitting a shared site are kept, so each councillor's committees are read once.
      const preread = new Map<number, UserCommittee[]>();
      let list = everyone;
      if (share) {
        // Work addresses do not tell a pair of councils apart, so a councillor goes to the council whose committees they sit on.
        const titles = new Map<number, string>();
        const gc = await fetchText(webServiceUrl(council.moderngovBase, "GetCommittees"), { accept: "text/xml" });
        if (gc.ok) for (const c of parseCommittees(gc.text)) titles.set(c.id, `${c.category ?? ""} ${c.title}`);
        const chosen = new Set<number>();
        let unknown = 0;
        await mapLimit(everyone, 2, async (c) => {
          ctx.count("councillorsAskedAbout");
          const m = await fetchText(webServiceUrl(council.moderngovBase, "GetCommitteesByUser", { lUserId: c.id }), { accept: "text/xml" });
          let verdict: "own" | "other" | "unknown" = "unknown";
          if (m.ok && isCommitteeList(m.text)) {
            const mine = parseCommitteesByUser(m.text).filter((x) => !x.expired);
            preread.set(c.id, mine);
            verdict = share.vote(mine.map((x) => titles.get(x.committeeId) ?? ""));
          }
          if (verdict === "unknown" && share.councillor(c.workAddress)) verdict = "own";
          if (verdict === "own") chosen.add(c.id);
          else if (verdict === "unknown") unknown++;
        });
        list = everyone.filter((c) => chosen.has(c.id));
        ctx.log(`${council.id}: ${list.length} of ${everyone.length} councillors on the shared site are this council's (${unknown} could not be placed and are left out)`);
      }
      if (!list.length) {
        ctx.warn(`${council.id}: GetCouncillorsByWard returned nobody`);
        failed.push(`${council.id}: GetCouncillorsByWard returned nobody`);
        return;
      }

      const held = await ctx.db
        .select({ id: councillors.id, name: councillors.name, current: councillors.current })
        .from(councillors)
        .where(eq(councillors.councilId, council.id));
      const serving = held.filter((c) => c.current).length;
      // A list of other people means its address leads to another council's site, so the one held stays.
      // A list much shorter than the one held is taken for a partial reply, so the full one stays.
      const refused =
        ctx.args["accept-changed"] !== true && looksLikeAnotherCouncils(held, list)
          ? `the ${list.length} councillors listed are not the ones held, so the list looks like another council's; the one held is kept (check its address in platforms.json; if the new list is right, run --council ${council.id} --accept-changed)`
          : ctx.args["accept-shorter"] !== true && looksPartial(serving, list.length)
            ? `${list.length} councillors listed where ${serving} are held; the fuller list is kept (if the shorter one is right, run --council ${council.id} --accept-shorter)`
            : null;
      if (refused) {
        ctx.warn(`${council.id}: ${refused}`);
        failed.push(`${council.id}: ${refused}`);
        return;
      }

      // Wards, with the number of seats each has now. "No Ward" and the whole area, which is how a list gives an elected
      // mayor's ward, aren't among them.
      const wardOf = (c: CouncillorRow) => (isWard(c.wardSlug, council.id) ? c.wardSlug : null);
      const seats = new Map<string, { name: string; seats: number }>();
      for (const c of list) {
        if (!wardOf(c)) continue;
        const w = seats.get(c.wardSlug) ?? { name: c.ward, seats: 0 };
        w.seats++;
        seats.set(c.wardSlug, w);
      }
      for (const [slug, w] of seats) {
        await ctx.db
          .insert(wards)
          .values({ councilId: council.id, slug, nameEn: w.name, seats: w.seats })
          .onConflictDoUpdate({ target: [wards.councilId, wards.slug], set: { nameEn: w.name, seats: w.seats } });
      }
      ctx.count("wards", seats.size);

      for (const c of list) {
        const row = {
          councilId: council.id,
          id: c.id,
          name: c.name,
          honorific: c.honorific,
          wardSlug: wardOf(c),
          partyLabel: c.partyLabel || null,
          partyId: c.partyId,
          groupLabel: c.groupLabel || null,
          photoUrl: c.photoUrl,
          email: c.email,
          phone: c.phone,
          keyPosts: c.keyPosts,
          termStart: c.termStart,
          current: true,
          updatedAt: new Date(),
        };
        await ctx.db
          .insert(councillors)
          .values(row)
          .onConflictDoUpdate({ target: [councillors.councilId, councillors.id], set: row });
      }
      const ids = list.map((c) => c.id);
      await ctx.db
        .update(councillors)
        .set({ current: false })
        .where(and(eq(councillors.councilId, council.id), notInArray(councillors.id, ids)));
      ctx.count("councillors", ids.length);

      // Committee membership. Only committees we already hold, so a councillor's
      // outside bodies and working groups that ModernGov lists don't create rows.
      const known = new Map(
        (
          await ctx.db
            .select({ id: committees.id, kind: committees.kind })
            .from(committees)
            .where(and(eq(committees.councilId, council.id), eq(committees.active, true)))
        ).map((c) => [c.id, c.kind]),
      );
      const before = await ctx.db.select().from(committeeMembers).where(eq(committeeMembers.councilId, council.id));
      // Where the site says tonight that somebody sits, and those whose page couldn't be read, who keep the places they had.
      const told = new Map<number, Array<typeof committeeMembers.$inferInsert>>();
      // What came in place of each of those: a no, some other page than a list (one for maintenance, or a list in a form we don't know), or a fault.
      const unread = new Map<number, "no" | "page" | "fault">();
      const askAbout = (people: CouncillorRow[]) =>
        mapLimit(
          people.filter((c) => !told.has(c.id) && !unread.has(c.id)),
          2,
          async (c) => {
            let places = preread.get(c.id);
            if (!places) {
              ctx.count("councillorsAskedAbout");
              const m = await fetchText(webServiceUrl(council.moderngovBase, "GetCommitteesByUser", { lUserId: c.id }), { accept: "text/xml" });
              // A site that is closed for maintenance can answer with a page of its own, which isn't a list of no committees.
              if (!m.ok || !isCommitteeList(m.text)) {
                const no = CLEAR_NO.has(readAnswer(m.ok || !m.closed, { status: m.status, body: m.ok ? m.text : m.error }));
                unread.set(c.id, no ? "no" : m.ok ? "page" : "fault");
                return;
              }
              places = parseCommitteesByUser(m.text);
            }
            told.set(
              c.id,
              places
                .filter((x) => !x.expired && known.has(x.committeeId))
                .map((x) => ({ councilId: council.id, committeeId: x.committeeId, councillorId: c.id, role: committeeRole(x.role), roleRaw: x.role })),
            );
          },
        );
      const moved = (c: CouncillorRow): boolean => {
        const now = told.get(c.id);
        return now !== undefined && placesLine(now) !== placesLine(before.filter((x) => x.councillorId === c.id));
      };

      // Everyone's page, or on most nights only those of the councillors who hold a post (committee-places.ts has the rule).
      const last = await ctx.getState<PlacesRead>(placesKey(council.id));
      const lists = listsOf(list, known.keys());
      let whole = share !== null || ctx.args.council !== undefined || everyoneIsDue(last, { council: council.id, day, lists });
      if (!whole) {
        const posts = await ctx.db.select({ councillorId: executivePosts.councillorId }).from(executivePosts).where(eq(executivePosts.councilId, council.id));
        const inPost = new Set([...posts, ...before.filter((x) => x.role === "chair" || known.get(x.committeeId) === "cabinet")].map((x) => x.councillorId));
        const few = list.filter((c) => inPost.has(c.id) || last?.unread.includes(c.id));
        await askAbout(few);
        whole = few.some(moved);
      }
      if (whole) await askAbout(list);
      const changed = (last !== null && last.lists !== lists) || list.some(moved);
      await ctx.db.transaction(async (tx) => {
        const rows = [...told.values()].flat();
        if (told.size) await tx.delete(committeeMembers).where(and(eq(committeeMembers.councilId, council.id), inArray(committeeMembers.councillorId, [...told.keys()])));
        if (rows.length) await tx.insert(committeeMembers).values(rows).onConflictDoNothing();
        ctx.count("memberships", rows.length);
      });
      await ctx.setState(placesKey(council.id), { day: whole || !last ? day : last.day, lists, again: changed, unread: [...unread.keys()] } satisfies PlacesRead);
      ctx.count(whole ? "councilsAskedWhole" : "councilsAskedInPart");
      // "Deputy" alone: two or more on one committee are its members' stand-ins (Winchester lists six beside six members), and
      // are not counted among them. One alone could be a deputy chair, so its page gives the council's word and no more.
      const deputies = sql`select committee_id from committee_members where council_id = ${council.id} and lower(role_raw) = 'deputy' group by 1 having count(*) > 1`;
      await ctx.db
        .update(committeeMembers)
        .set({ role: "substitute" })
        .where(and(eq(committeeMembers.councilId, council.id), sql`lower(${committeeMembers.roleRaw}) = 'deputy'`, sql`${committeeMembers.committeeId} in (${deputies})`));
      // Former councillors sit on nothing.
      const former = await ctx.db
        .select({ id: councillors.id })
        .from(councillors)
        .where(and(eq(councillors.councilId, council.id), eq(councillors.current, false)));
      if (former.length)
        await ctx.db.delete(committeeMembers).where(
          and(
            eq(committeeMembers.councilId, council.id),
            inArray(
              committeeMembers.councillorId,
              former.map((f) => f.id),
            ),
          ),
        );
      if (unread.size) {
        const many = (came: string) => [...unread.values()].filter((x) => x === came).length;
        ctx.log(`${council.id}: ${unread.size} of the ${told.size + unread.size} councillors asked about could not be read: ${many("no")} refused, ${many("page")} some other page, ${many("fault")} a fault or no answer`);
      }
      if (unread.size > list.length / 4) failed.push(`${council.id}: ${unread.size} of ${list.length} councillors' committees unread`);
      ctx.count("membershipFailures", unread.size);
    });
    if (failed.length) throw new PartialFailure(`councillors could not be read in full: ${failed.join("; ")}`);
  },
};
