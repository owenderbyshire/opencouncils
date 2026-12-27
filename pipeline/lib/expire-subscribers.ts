/**
 * Which readers' addresses are due to go. The privacy notice (/privacy) says that an address is deleted within 30 days of
 * its reader stopping the emails, or of a sign-up nobody confirmed (Owen, 27 December 2026). The job that deletes them
 * is pipeline/jobs/expire-subscribers.ts.
 *
 * Two kinds of reader always stay: anyone getting the emails, and anyone still owed something they paid for (a monitor
 * that hasn't ended, credits not spent, a briefing not sent).
 */
import { sql, type SQL } from "drizzle-orm";
import type { Db } from "../../src/db/client";
import { addDays } from "./util";

/** What the notice promises. */
export const PROMISED_DAYS = 30;
/** When an address goes: early enough that two nights without a run don't break the promise. */
export const KEPT_DAYS = 27;

export const EXPIRY_STATE = "expire-subscribers";

export interface ExpiryState {
  /** The day deleting was switched on, or null while it is off. */
  on: string | null;
  /** The day from which the privacy notice gives its 30 days (src/data/privacy.ts), or null until it can (`promiseHolds`). */
  since: string | null;
  /** The day each reader who had stopped was first seen, by their random id: the table doesn't keep when someone stopped. */
  stopped: Record<string, string>;
}

/** Keeps the day each stopped reader was first seen, adds the new ones, and forgets those who have started again or gone. */
export function seenStopped(before: Record<string, string>, now: readonly string[], today: string): Record<string, string> {
  return Object.fromEntries(now.map((id) => [id, before[id] ?? today]));
}

/** Those who had stopped at least `days` ago. */
export function stoppedFor(stopped: Record<string, string>, days: number, today: string): string[] {
  const last = addDays(today, -days);
  return Object.keys(stopped).filter((id) => stopped[id] <= last);
}

/**
 * Whether the notice can give its 30 days, asked after a run has deleted what was due, right to its end. Someone who had
 * already stopped when deleting was switched on may have done so months before. Nobody knows, so their days are counted
 * from the switch, and the notice waits until they have gone. After `KEPT_DAYS` whoever is left of them is owed something
 * or has asked to start again (Edau Legal, 27 December 2026).
 */
export function promiseHolds({ on, stopped }: ExpiryState, today: string): boolean {
  if (!on) return false;
  return today >= addDays(on, KEPT_DAYS) || !Object.values(stopped).some((seen) => seen <= on);
}

/** Many more than a normal night's: more likely a fault than a change of mind, so a person looks first. */
export function tooMany(due: number, all: number): boolean {
  return due > 50 && due > all / 4;
}

const OWED = sql`(
  exists (
    select 1 from monitors m
    where m.subscriber_id = s.id and m.stripe_subscription_id is not null and m.status <> 'granted' and (m.status <> 'cancelled' or m.paid_until > now())
  )
  or coalesce((select sum(c.delta) from briefing_credits c where c.subscriber_id = s.id), 0) > 0
  or exists (select 1 from briefing_orders o where o.subscriber_id = s.id and (o.status in ('queued', 'running') or (o.status = 'done' and o.emailed_at is null)))
)`;

/** The rule for a row \`s\` of subscribers. \`stopped\` are the readers who stopped at least \`days\` ago. */
function due(stopped: readonly string[], days: number): SQL {
  const linkSent = sql`coalesce(s.confirm_sent_at, s.created_at)`;
  const linkOld = sql`${linkSent} < now() - make_interval(days => ${days}::int)`;
  const linkWaiting = sql`(s.pending_councils is not null or s.pending_topics is not null or s.pending_keywords is not null)`;
  return sql`(
    (s.status = 'pending' and ${linkOld})
    or (s.status = 'stopped' and s.id in (select jsonb_array_elements_text(${JSON.stringify(stopped)}::jsonb)) and not (${linkWaiting} and not ${linkOld}))
  ) and not ${OWED}`;
}

export async function stoppedNow(db: Db): Promise<string[]> {
  return (await db.execute<{ id: string }>(sql`select id from subscribers where status = 'stopped' order by id`)).map((r) => r.id);
}

export async function countDue(db: Db, stopped: readonly string[], days: number): Promise<{ due: number; all: number }> {
  const [r] = await db.execute<{ due: number; all: number }>(
    sql`select count(*) filter (where ${due(stopped, days)})::int as due, count(*)::int as "all" from subscribers s`,
  );
  return r;
}

/** Whether an address is still held past the days the notice promises. For the nightly checks. */
export async function promiseBroken(db: Db, state: ExpiryState | null, today: string): Promise<boolean> {
  return Boolean(state?.since) && (await countDue(db, stoppedFor(state!.stopped, PROMISED_DAYS, today), PROMISED_DAYS)).due > 0;
}

/**
 * Deletes the readers who are due and what we kept about them: their choices, what they were sent, which advert or site
 * a sign-up came from, and a monitor that was given and never paid for. Records of payments stay. All in one statement,
 * so someone who starts again as it runs is kept whole.
 */
export async function forget(db: Db, stopped: readonly string[], days: number): Promise<string[]> {
  const gone = await db.execute<{ id: string }>(sql`
    with gone as (delete from subscribers s where ${due(stopped, days)} returning s.id),
    sent as (delete from alert_log where subscriber_id in (select id from gone)),
    came_from as (delete from acquisition where stage = 'signup' and ref in (select id from gone)),
    given as (delete from monitors where stripe_subscription_id is null and subscriber_id in (select id from gone))
    select id from gone`);
  return gone.map((r) => r.id);
}
