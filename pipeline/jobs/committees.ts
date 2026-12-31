/**
 * Each council's committees, from ModernGov's GetCommittees, with Welsh names
 * from the council's committee list in Welsh where it publishes one. The list
 * in Welsh is asked for one night in three (pipeline/lib/turns.ts).
 *
 *   pnpm pipeline committees [--council cardiff]
 */
import { sharedFilter } from "../../data/curated/shared-sites";
import { and, eq, inArray, sql } from "drizzle-orm";
import { committees } from "../../src/db/schema";
import { webServiceUrl, welshCommitteeListUrl } from "../../src/lib/official-urls";
import { councilsFor } from "../lib/councils";
import { fetchText } from "../lib/http";
import { PartialFailure, type Job } from "../lib/job";
import { eachCouncil } from "../lib/each-council";
import { itsTurn, saysWhatToRead } from "../lib/turns";
import { today } from "../lib/util";
import { committeeKind, parseCommittees, parseWelshCommitteeNames, type CommitteeRow } from "../sources/moderngov";

export const committeesJob: Job = {
  name: "committees",
  watches: [
    {
      tags: ["committees"],
      sources: [{ table: "committees" }],
    },
  ],
  description: "Committees of each council, from its ModernGov web service",
  async run(ctx) {
    const failed: string[] = [];
    await eachCouncil(ctx, councilsFor(ctx), async (council) => {
      const r = await fetchText(webServiceUrl(council.moderngovBase, "GetCommittees"), { accept: "text/xml" });
      if (!r.ok) {
        ctx.warn(`${council.id}: committees could not be fetched (${r.error})`);
        failed.push(`${council.id}: committees could not be fetched (${r.error})`);
        return;
      }
      const share = sharedFilter(council.id);
      const listed = parseCommittees(r.text).filter((c) => !c.deleted);
      const ours = (c: CommitteeRow) => !share || share.committee(`${c.category ?? ""} ${c.title}`);
      const rows = listed.filter(ours);
      if (share) ctx.log(`${council.id}: ${rows.length} committees on the shared site are this council's or joint`);
      // A council with no committees in the reply means the reply was wrong, not that the council has none.
      if (!rows.length) {
        ctx.warn(`${council.id}: GetCommittees returned no committees`);
        failed.push(`${council.id}: GetCommittees returned no committees`);
        return;
      }

      const welsh = new Map<number, string>();
      const welshList = saysWhatToRead(ctx.args) || itsTurn(council.moderngovBase, today()) ? welshCommitteeListUrl(council) : null;
      if (welshList) {
        const cy = await fetchText(welshList);
        if (cy.ok) for (const w of parseWelshCommitteeNames(cy.text)) welsh.set(w.id, w.nameCy);
        else ctx.warn(`${council.id}: Welsh committee names could not be fetched (${cy.error})`);
      }

      for (const c of rows) {
        // Only keep a Welsh name that differs from the English one; otherwise the page wasn't translated.
        const nameCy = welsh.get(c.id);
        const row = {
          councilId: council.id,
          id: c.id,
          nameEn: c.title,
          nameCy: nameCy && nameCy !== c.title ? nameCy : null,
          category: c.category,
          kind: committeeKind(c.title, council),
          active: !c.expired,
        };
        await ctx.db
          .insert(committees)
          .values(row)
          .onConflictDoUpdate({
            target: [committees.councilId, committees.id],
            set: {
              nameEn: row.nameEn,
              // Keep a Welsh name found earlier if this run didn't read the Welsh page.
              nameCy: sql`coalesce(${row.nameCy}, ${committees.nameCy})`,
              category: row.category,
              kind: row.kind,
              active: row.active,
            },
          });
        ctx.count("committees");
      }
      ctx.count("welshNames", [...welsh.keys()].length);
      // The other council's committees, held from before the two were told apart: their meetings are not asked for again.
      const theirs = listed.filter((c) => !ours(c)).map((c) => c.id);
      if (theirs.length)
        await ctx.db.update(committees).set({ active: false }).where(and(eq(committees.councilId, council.id), inArray(committees.id, theirs)));
    });
    if (failed.length) throw new PartialFailure(`committees could not be read: ${failed.join("; ")}`);
  },
};
