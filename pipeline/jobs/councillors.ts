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
 * for each councillor, so it is asked for one night in three, or when the
 * list has changed (pipeline/lib/committee-places.ts). A run that names a
 * council reads all of it.
 *
 *   pnpm pipeline councillors [--council cardiff] [--accept-shorter] [--accept-changed]
 */
import { sharedFilter } from "../../data/curated/shared-sites";
import { and, eq, inArray, notInArray, sql } from "drizzle-orm";
import { committeeMembers, committees, councillors, wards } from "../../src/db/schema";
import { webServiceUrl } from "../../src/lib/official-urls";
import { isWard } from "../../src/lib/whole-area";
import { everyoneIsDue, listsOf, placesKey, type PlacesRead } from "../lib/committee-places";
import { councilsFor } from "../lib/councils";
import { fetchText } from "../lib/http";
import { PartialFailure, type Job } from "../lib/job";
import { eachCouncil } from "../lib/each-council";
import { itsTurn, saysWhatToRead } from "../lib/turns";
import { mapLimit, today } from "../lib/util";
import { committeeRole, parseCommittees, parseCommitteesByUser, parseCouncillorsByWard, type CouncillorRow, type UserCommittee } from "../sources/moderngov";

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
    // Two councils on one site ask about the same people, so what the first is told serves the other too.
    const told = new Map<string, Promise<UserCommittee[] | null>>();
    const committeesOf = (base: string, councillorId: number): Promise<UserCommittee[] | null> => {
      const url = webServiceUrl(base, "GetCommitteesByUser", { lUserId: councillorId });
      let answer = told.get(url);
      if (!answer) {
        ctx.count("councillorsAskedAbout");
        answer = fetchText(url, { accept: "text/xml" }).then((r) => (r.ok ? parseCommitteesByUser(r.text).filter((c) => !c.expired) : null));
        told.set(url, answer);
      }
      return answer;
    };
    await eachCouncil(ctx, councilsFor(ctx), async (council) => {
      const r = await fetchText(webServiceUrl(council.moderngovBase, "GetCouncillorsByWard"), { accept: "text/xml" });
      if (!r.ok) {
        ctx.warn(`${council.id}: councillors could not be fetched (${r.error})`);
        failed.push(`${council.id}: councillors could not be fetched (${r.error})`);
        return;
      }
      const everyone = parseCouncillorsByWard(r.text);
      const held = await ctx.db
        .select({ id: councillors.id, name: councillors.name, current: councillors.current })
        .from(councillors)
        .where(eq(councillors.councilId, council.id));
      const serving = new Set(held.filter((c) => c.current).map((c) => c.id));
      // Only committees we already hold, so a councillor's outside bodies and working groups that ModernGov lists don't
      // create rows.
      const known = new Set(
        (
          await ctx.db
            .select({ id: committees.id })
            .from(committees)
            .where(and(eq(committees.councilId, council.id), eq(committees.active, true)))
        ).map((c) => c.id),
      );

      // Whose committees to ask for: everyone's, or on most nights only those that couldn't be read the last time.
      const last = await ctx.getState<PlacesRead>(placesKey(council.id));
      const lists = listsOf(everyone, known);
      const all = saysWhatToRead(ctx.args) || everyoneIsDue(last, { day, lists, itsTurn: itsTurn(council.moderngovBase, day) });
      const due = new Set(all ? everyone.map((c) => c.id) : last?.unread);
      const unread = new Set<number>();

      let list = everyone;
      const share = sharedFilter(council.id);
      if (share) {
        // Work addresses do not tell a pair of councils apart, so a councillor goes to the council whose committees they sit
        // on. One who isn't asked about tonight, or whose committees can't be read, stays where they were.
        const asked = everyone.filter((c) => due.has(c.id));
        const gc = asked.length ? await fetchText(webServiceUrl(council.moderngovBase, "GetCommittees"), { accept: "text/xml" }) : null;
        const titles = gc?.ok ? new Map(parseCommittees(gc.text).map((c) => [c.id, `${c.category ?? ""} ${c.title}`])) : null;
        const ours = new Set(serving);
        let unknown = 0;
        await mapLimit(asked, 2, async (c) => {
          const places = titles && (await committeesOf(council.moderngovBase, c.id));
          if (!places) unread.add(c.id);
          let verdict = places ? share.vote(places.map((x) => titles.get(x.committeeId) ?? "")) : serving.has(c.id) ? "own" : "unknown";
          if (verdict === "unknown" && share.councillor(c.workAddress)) verdict = "own";
          if (verdict === "own") ours.add(c.id);
          else ours.delete(c.id);
          if (verdict === "unknown") unknown++;
        });
        list = everyone.filter((c) => ours.has(c.id));
        ctx.log(`${council.id}: ${list.length} of ${everyone.length} councillors on the shared site are this council's (${asked.length} looked up; ${unknown} could not be placed and are left out)`);
      }
      if (!list.length) {
        ctx.warn(`${council.id}: GetCouncillorsByWard returned nobody`);
        failed.push(`${council.id}: GetCouncillorsByWard returned nobody`);
        return;
      }

      // A list of other people means its address leads to another council's site, so the one held stays.
      // A list much shorter than the one held is taken for a partial reply, so the full one stays.
      const refused =
        ctx.args["accept-changed"] !== true && looksLikeAnotherCouncils(held, list)
          ? `the ${list.length} councillors listed are not the ones held, so the list looks like another council's; the one held is kept (check its address in platforms.json; if the new list is right, run --council ${council.id} --accept-changed)`
          : ctx.args["accept-shorter"] !== true && looksPartial(serving.size, list.length)
            ? `${list.length} councillors listed where ${serving.size} are held; the fuller list is kept (if the shorter one is right, run --council ${council.id} --accept-shorter)`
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

      // Committee membership.
      const members = list.filter((c) => due.has(c.id));
      await mapLimit(members, 2, async (c) => {
        const places = await committeesOf(council.moderngovBase, c.id);
        if (!places) {
          unread.add(c.id);
          return;
        }
        const rows = places
          .filter((x) => known.has(x.committeeId))
          .map((x) => ({
            councilId: council.id,
            committeeId: x.committeeId,
            councillorId: c.id,
            role: committeeRole(x.role),
            roleRaw: x.role,
          }));
        await ctx.db.transaction(async (tx) => {
          await tx
            .delete(committeeMembers)
            .where(and(eq(committeeMembers.councilId, council.id), eq(committeeMembers.councillorId, c.id)));
          if (rows.length) await tx.insert(committeeMembers).values(rows).onConflictDoNothing();
        });
        ctx.count("memberships", rows.length);
      });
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
      const mostUnread = unread.size > everyone.length / 4;
      if (mostUnread) failed.push(`${council.id}: ${unread.size} of ${everyone.length} councillors' committees unread`);
      ctx.count("membershipFailures", unread.size);
      ctx.count(all ? "councilsAskedWhole" : "councilsNotDue");
      await ctx.setState(placesKey(council.id), { day: all && !mostUnread ? day : (last?.day ?? null), lists, unread: [...unread] } satisfies PlacesRead);
    });
    if (failed.length) throw new PartialFailure(`councillors could not be read in full: ${failed.join("; ")}`);
  },
};
