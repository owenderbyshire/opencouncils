import { and, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { councillors } from "../../src/db/schema";
import { partyIdFor } from "../sources/moderngov";
import type { JobContext } from "./job";

/**
 * Reads the party label of every councillor held again, and puts right the party it is counted under where the two no
 * longer agree. A councillor's row is written only on a night when the council's site answers, so without this a change to
 * how labels are read (`partyIdFor`) would wait for the slowest of them. No site is asked. `updated_at` stays as it was,
 * because pages give it as the day the list was last read.
 */
export async function readLabelsAgain({ db, log, count }: Pick<JobContext, "db" | "log" | "count">, councils: string[] | null): Promise<void> {
  const held = await db
    .selectDistinct({ council: councillors.councilId, label: councillors.partyLabel, partyId: councillors.partyId })
    .from(councillors)
    .where(and(isNotNull(councillors.partyLabel), councils ? inArray(councillors.councilId, councils) : undefined));
  for (const { council, label, partyId } of held) {
    const read = partyIdFor(label);
    if (read === partyId) continue;
    const put = await db
      .update(councillors)
      .set({ partyId: read })
      .where(and(eq(councillors.councilId, council), eq(councillors.partyLabel, label!), sql`${councillors.partyId} is not distinct from ${partyId}`))
      .returning({ id: councillors.id });
    log(`${council}: held under another party now, by the council's own label: ${put.length} councillors`);
    count("partiesPutRight", put.length);
  }
}
