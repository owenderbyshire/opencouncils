import { sql } from "drizzle-orm";
import { getDb } from "@/db";
import { briefingCredits, briefingOrders } from "@/db/schema";
import { getBriefingAccount } from "@/data/briefings";
import { BRIEFINGS_PAID, newOrderId, QUESTION_MAX, underCap } from "@/lib/briefings/config";
import { dispatchBriefing } from "@/lib/briefings/dispatch";
import { LIVE_COUNCILS } from "@/lib/councils";
import { TOPICS } from "@/lib/topics";
import { monitorForm } from "../../monitor/form";

/**
 * Spends one credit on a briefing. The order is written by the briefings job
 * (pipeline/jobs/briefings.ts): straight away when GITHUB_DISPATCH_TOKEN is
 * set, otherwise in the next daily run.
 */
export async function POST(req: Request) {
  // Anyone with a valid link: credits already paid for can be spent after the reader stops our emails (Edau Legal, 27 December 2026).
  const { form, holder: reader, back } = await monitorForm(req, "briefing");
  if (!BRIEFINGS_PAID) return back("payments");
  if (!reader) return back();
  const kind = form.get("kind") === "topic" ? "topic" : "council";
  const subject = String(form.get(kind) ?? "");
  const known = kind === "topic" ? TOPICS.some((t) => t.slug === subject) : LIVE_COUNCILS.some((c) => c.id === subject);
  if (!known) return back(kind === "topic" ? "topic" : "council");
  // Control characters out, spaces folded, cut to length.
  const question = String(form.get("question") ?? "")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .slice(0, QUESTION_MAX);

  const account = await getBriefingAccount(reader.id);
  if (!underCap(account.spentPence)) return back("paused");
  const id = newOrderId();
  const placed = await getDb().transaction(async (tx) => {
    // One order at a time per reader, so two quick clicks can't spend the same credit twice.
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${`briefing:${reader.id}`}))`);
    const [bal] = await tx.execute<{ n: number }>(sql`select coalesce(sum(delta), 0)::int as n from briefing_credits where subscriber_id = ${reader.id}`);
    if (!(Number(bal?.n) > 0)) return false;
    await tx.insert(briefingOrders).values({ id, subscriberId: reader.id, kind, subject, question: question || null });
    await tx.insert(briefingCredits).values({ subscriberId: reader.id, delta: -1, reason: "order", orderId: id });
    return true;
  });
  if (!placed) return back("credits");
  // If the dispatch fails, the daily run writes it.
  await dispatchBriefing(id).catch(() => false);
  return back("ordered");
}
