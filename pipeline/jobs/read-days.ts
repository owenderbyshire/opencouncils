/**
 * Which councils' records we haven't been able to read for more than a week. Every page of theirs says so, with the day
 * (src/components/last-read.tsx). All the pages of every council ask, so they are told to look again only when the list
 * changes: a council has gone silent, or answers once more. Asks nobody's site for anything.
 */
import { sql } from "drizzle-orm";
import { LATE_AFTER_DAYS, lastReadOf } from "../../src/lib/last-read";
import type { Job } from "../lib/job";
import { addDays, today } from "../lib/util";

const KEY = "read-days:late";

export const readDaysJob: Job = {
  name: "read-days",
  description: "Which councils' records have not been read for more than a week: their pages are told when that changes",
  async run(ctx) {
    const last = await ctx.db.execute<{ council: string; last: string | null }>(sql`
      select c.id as council, ${lastReadOf(sql`c.id`)} as last from (select distinct council_id as id from committees) c order by 1`);
    const late = last.filter((c) => c.last && c.last < addDays(today(), -LATE_AFTER_DAYS)).map((c) => `${c.council} ${c.last}`);
    ctx.count("late", late.length);
    const before = await ctx.getState<string[]>(KEY);
    if (before?.join() === late.join()) return;
    await ctx.setState(KEY, late);
    ctx.touched.add("read-days");
    ctx.log(`councils not read for more than ${LATE_AFTER_DAYS} days, with the day of the last read: ${late.join(", ") || "none"}`);
  },
};
