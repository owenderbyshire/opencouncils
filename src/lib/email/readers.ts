/**
 * Readers of the email alerts: sign up, confirm, change what they get, and stop. The follow page and the links in our
 * emails use these. A save that fails is reported as failed, so no page says something was done when it wasn't. The log
 * gets the database's own reason only, because the failed query holds the reader's address.
 */
import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { subscribers } from "@/db/schema";
import { addTo, LIMITS, noRoom, type Choices } from "./choices";

/** Confirmation emails the whole site may send in an hour, so the form can't be used to send mail in bulk. */
export const CONFIRM_CEILING_PER_HOUR = 40;
/** One confirmation email per address in this time. */
const AGAIN_AFTER_MS = 10 * 60_000;

export type Reader = typeof subscribers.$inferSelect;
type Tx = Parameters<Parameters<Db["transaction"]>[0]>[0];

/** "unknown": no such reader, or nothing left to confirm. "failed": the database refused. */
export type Saved = "saved" | "unknown" | "failed";

/** Why a save failed, for the log. */
export function whyNotSaved(err: unknown): string {
  const cause = err instanceof Error && err.cause instanceof Error ? err.cause : err;
  const message = cause instanceof Error ? cause.message : String(cause);
  return message.startsWith("Failed query") ? "the query failed" : message.slice(0, 200);
}

async function save<T>(db: Db, what: string, work: (tx: Tx) => Promise<T>): Promise<T | "failed"> {
  try {
    return await db.transaction(work, { accessMode: "read write" });
  } catch (err) {
    console.error(`${what} not saved: ${whyNotSaved(err)}`);
    return "failed";
  }
}

/** Whether this login may save a sign-up. Asks the database for its own rules and writes nothing. */
export async function canSave(db: Db): Promise<boolean> {
  const answer = await save(db, "check of the sign-ups table", async (tx) => {
    const [r] = await tx.execute<{ ok: boolean }>(
      sql`select has_table_privilege('public.subscribers', 'insert') and has_table_privilege('public.subscribers', 'update') as ok`,
    );
    return r?.ok === true;
  });
  return answer === true;
}

/** Choices still waiting for the link in the confirmation email. */
function linkUnused(r: Reader): boolean {
  return Boolean(r.pendingCouncils || r.pendingTopics || r.pendingKeywords);
}

/** What to do about a sign-up once it is saved: send this reader the link, or nothing because one was sent minutes ago. */
export type Asked = { send: string; isNew: boolean } | "sent already" | "busy" | "failed";

/** Stores the address with its choices waiting for the confirmation link. */
export function askToFollow(db: Db, email: string, c: Choices, lang: string): Promise<Asked> {
  return save(db, "sign-up", async (tx): Promise<Asked> => {
    const [recent] = await tx
      .select({ n: sql<number>`count(*)::int` })
      .from(subscribers)
      .where(sql`${subscribers.confirmSentAt} > now() - interval '1 hour'`);
    if ((recent?.n ?? 0) >= CONFIRM_CEILING_PER_HOUR) return "busy";
    const [held] = await tx.select().from(subscribers).where(eq(subscribers.email, email));
    // Until the link just sent is used, what is asked for meanwhile waits for that same link.
    if (held && linkUnused(held) && held.confirmSentAt && Date.now() - held.confirmSentAt.getTime() < AGAIN_AFTER_MS) {
      await tx
        .update(subscribers)
        .set({
          pendingCouncils: addTo(held.pendingCouncils ?? [], c.councils, LIMITS.councils),
          pendingTopics: addTo(held.pendingTopics ?? [], c.topics, LIMITS.topics),
          pendingKeywords: addTo(held.pendingKeywords ?? [], c.keywords, LIMITS.keywords),
          pendingInstant: Boolean(held.pendingInstant) || c.instant,
        })
        .where(eq(subscribers.id, held.id));
      return "sent already";
    }
    const pending = { pendingCouncils: c.councils, pendingTopics: c.topics, pendingKeywords: c.keywords, pendingInstant: c.instant, pendingLang: lang, confirmSentAt: new Date() };
    if (held) {
      await tx.update(subscribers).set(pending).where(eq(subscribers.id, held.id));
      return { send: held.id, isNew: false };
    }
    const id = randomUUID();
    await tx.insert(subscribers).values({ id, email, lang, status: "pending", ...pending });
    return { send: id, isNew: true };
  });
}

/**
 * Called when the confirmation email didn't go, or may not have, so that trying again sends one and doesn't wait ten minutes.
 * The hour's count still has it, because it may have gone.
 */
export async function linkNotSent(db: Db, id: string): Promise<void> {
  await save(db, "failed confirmation email", (tx) => tx.update(subscribers).set({ confirmSentAt: new Date(Date.now() - AGAIN_AFTER_MS) }).where(eq(subscribers.id, id)));
}

/**
 * Follows the link in the confirmation email: the waiting choices become the reader's. For someone already getting the
 * emails they are added, so following a second council from its page doesn't drop the first. A link used before confirms
 * nothing new, and can't restart emails someone has stopped. "full": saved, but their list had no room for all of it.
 */
export function confirmReader(db: Db, id: string): Promise<Saved | "full"> {
  return save(db, "confirmation", async (tx) => {
    const [r] = await tx.select().from(subscribers).where(eq(subscribers.id, id));
    if (!r) return "unknown";
    if (!linkUnused(r)) return r.status === "active" ? "saved" : "unknown";
    const following = r.status === "active";
    const next = {
      councils: following ? addTo(r.councils, r.pendingCouncils, LIMITS.councils) : (r.pendingCouncils ?? r.councils),
      topics: following ? addTo(r.topics, r.pendingTopics, LIMITS.topics) : (r.pendingTopics ?? r.topics),
      keywords: following ? addTo(r.keywords, r.pendingKeywords, LIMITS.keywords) : (r.pendingKeywords ?? r.keywords),
    };
    await tx
      .update(subscribers)
      .set({
        status: "active",
        confirmedAt: r.confirmedAt ?? new Date(),
        ...next,
        instant: (following && r.instant) || (r.pendingInstant ?? r.instant),
        lang: r.pendingLang ?? r.lang,
        pendingCouncils: null,
        pendingTopics: null,
        pendingKeywords: null,
        pendingInstant: null,
        pendingLang: null,
      })
      .where(eq(subscribers.id, id));
    return noRoom(r.pendingCouncils, next.councils) || noRoom(r.pendingTopics, next.topics) || noRoom(r.pendingKeywords, next.keywords) ? "full" : "saved";
  });
}

/** Changes a reader's choices, from the signed link in an email. Starts the emails again for someone who had stopped them. */
export function saveChoices(db: Db, id: string, c: Choices, lang: string): Promise<Saved> {
  return save(db, "choices", async (tx) => {
    const done = await tx
      .update(subscribers)
      .set({ councils: c.councils, topics: c.topics, keywords: c.keywords, instant: c.instant, lang, status: "active" })
      .where(eq(subscribers.id, id))
      .returning({ id: subscribers.id });
    return done.length ? "saved" : "unknown";
  });
}

/** Stops every email to a reader. */
export function stopReader(db: Db, id: string): Promise<Saved> {
  return save(db, "stop", async (tx) => {
    const done = await tx.update(subscribers).set({ status: "stopped" }).where(eq(subscribers.id, id)).returning({ id: subscribers.id });
    return done.length ? "saved" : "unknown";
  });
}
