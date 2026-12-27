import "server-only";
import { and, eq, isNull, lt, sql } from "drizzle-orm";
import { billingNotices } from "@/db/schema";
import { getDb } from "@/db";

/** A claim older than this with nothing sent is taken to have died with its request, and may be tried again. */
const STALE_MINUTES = 10;

/**
 * Sends one email once, whichever of Stripe's webhook and the return page gets there first. "sent" when this call sent it,
 * "already" only once it has gone, "busy" while another request is sending it (that send may still fail), "failed" when
 * the send failed and the claim was given back. Callers that can be retried treat anything but "sent" and "already" as
 * not done, so Stripe delivers the event again.
 */
export async function sendOnce(key: string, send: () => Promise<boolean>): Promise<"sent" | "already" | "busy" | "failed"> {
  const db = getDb();
  let claimed = (await db.insert(billingNotices).values({ key }).onConflictDoNothing().returning({ key: billingNotices.key })).length > 0;
  if (!claimed) {
    claimed =
      (
        await db
          .update(billingNotices)
          .set({ createdAt: new Date() })
          .where(
            and(
              eq(billingNotices.key, key),
              isNull(billingNotices.sentAt),
              lt(billingNotices.createdAt, sql`now() - make_interval(mins => ${STALE_MINUTES})`),
            ),
          )
          .returning({ key: billingNotices.key })
      ).length > 0;
    if (!claimed) {
      const [row] = await db.select({ sentAt: billingNotices.sentAt }).from(billingNotices).where(eq(billingNotices.key, key));
      return row?.sentAt ? "already" : "busy";
    }
  }
  let ok = false;
  try {
    ok = await send();
  } finally {
    if (ok) await db.update(billingNotices).set({ sentAt: new Date() }).where(eq(billingNotices.key, key));
    else await db.delete(billingNotices).where(and(eq(billingNotices.key, key), isNull(billingNotices.sentAt)));
  }
  return ok ? "sent" : "failed";
}
