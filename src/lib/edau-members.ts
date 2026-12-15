/**
 * Edau UK plans include OpenCouncils' council monitors (Owen, 15 December 2026, the same rule as Edau Wales and
 * OpenSenedd): Edau UK Personal includes a monitor of one council; Team and Organisation include a monitor of up to five
 * councils. The topic watch and briefing credits stay on sale here. OpenCouncils keeps selling its own monitors.
 *
 * Edau UK sends this site its whole member list once a night (Edau's pipeline/jobs/open-members.ts, whose
 * src/lib/open-members.ts this file copies: change both together) to /api/edau/members. No readable address is sent:
 * each member comes as a keyed hash of their address, made with a secret only Edau and OpenCouncils hold
 * (EDAU_MEMBERS_SECRET here, OPENCOUNCILS_MEMBERS_SECRET in Edau's GitHub Actions). This site hashes the addresses of its
 * confirmed email readers the same way and gives the matches a monitor with source "edau". Hashes that match no reader
 * are not kept; the next night's list picks up anyone who signs up meanwhile.
 *
 * A monitor paid through Stripe or given by hand that is still running is never touched. An Edau monitor whose member
 * is no longer on the list ends today.
 *
 * Off unless EDAU_MEMBERS=1 and monitors are on (MONITORS_PAID=1). Kept free of database and server imports so the
 * tests can use it.
 */
import { createHmac, timingSafeEqual } from "node:crypto";

type Env = Record<string, string | undefined>;

export type MemberTier = "personal" | "team" | "organisation";
export type Member = { k: string; tier: MemberTier; until: string };

/** A secret shorter than this is treated as not set. */
export const MIN_SECRET_LENGTH = 32;

export function edauMembersOn(env: Env = process.env): boolean {
  return env.EDAU_MEMBERS === "1";
}

export function secretFrom(env: Env, name: string): string | null {
  const v = env[name];
  return v && v.length >= MIN_SECRET_LENGTH ? v : null;
}

/**
 * Whether this site takes Edau UK's member list, and so whether a page may say that an Edau UK plan includes a monitor:
 * the same test as /api/edau/members, so the promise and the thing that keeps it switch on together.
 */
export function edauPlansIncluded(env: Env = process.env): boolean {
  return env.MONITORS_PAID === "1" && edauMembersOn(env) && secretFrom(env, "EDAU_MEMBERS_SECRET") !== null;
}

/** The keyed hash a site matches against its own accounts' addresses. */
export function emailKey(secret: string, email: string): string {
  return createHmac("sha256", secret).update(`edau-member-email:${email.trim().toLowerCase()}`).digest("hex");
}

/** The signature over a request's time (unix seconds) and body. */
export function signList(secret: string, time: string, body: string): string {
  return createHmac("sha256", secret).update(`edau-member-list:${time}\n${body}`).digest("hex");
}

/** Checks a signature in constant time, and that the request is no more than ten minutes from now. */
export function verifyList(secret: string, time: string | null, body: string, signature: string | null, nowMs: number = Date.now()): boolean {
  if (!time || !signature || !/^\d{9,11}$/.test(time) || !/^[0-9a-f]{64}$/.test(signature)) return false;
  if (Math.abs(nowMs / 1000 - Number(time)) > 600) return false;
  const want = Buffer.from(signList(secret, time, body), "hex");
  const got = Buffer.from(signature, "hex");
  return want.length === got.length && timingSafeEqual(want, got);
}

/** The monitor plan an Edau UK tier gives (src/lib/monitors/plans.ts): one council for Personal, five for the others. */
export function planFor(tier: MemberTier): "one" | "five" {
  return tier === "personal" ? "one" : "five";
}

/** The members in a request body, or null when it is not a well-formed list. */
export function parseMembers(body: string): Member[] | null {
  let raw: unknown;
  try {
    raw = JSON.parse(body);
  } catch {
    return null;
  }
  if (!raw || typeof raw !== "object" || !Array.isArray((raw as { members?: unknown }).members)) return null;
  const list = (raw as { members: unknown[] }).members;
  if (list.length > 100_000) return null;
  const out: Member[] = [];
  for (const m of list) {
    if (!m || typeof m !== "object") return null;
    const { k, tier, until } = m as Record<string, unknown>;
    if (typeof k !== "string" || !/^[0-9a-f]{64}$/.test(k)) return null;
    if (tier !== "personal" && tier !== "team" && tier !== "organisation") return null;
    if (typeof until !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(until)) return null;
    out.push({ k, tier, until });
  }
  return out;
}

/** A reader of the Saturday email: only confirmed readers (status "active") can be matched. */
export type Reader = { id: string; email: string; status: string; councils: readonly string[] };
/** A monitor already held. `paidUntil` is an ISO moment or null (no end). */
export type HeldMonitor = { subscriberId: string; source: string | null; status: string; paidUntil: string | null };
export type Grant = { subscriberId: string; plan: "one" | "five"; councils: string[]; until: string };

/**
 * What to write: a monitor for each confirmed reader whose address matches a member, unless that reader already has a
 * running monitor from Stripe or a hand grant; and an end for each Edau monitor whose reader no longer matches. A new
 * monitor starts on the councils the reader already follows, cut to the plan's limit; a held Edau monitor keeps the
 * councils its reader chose. `today` is a UK date; `now` is the moment to judge running monitors at.
 */
export function planChanges(
  secret: string,
  members: Member[],
  readers: Reader[],
  held: HeldMonitor[],
  today: string,
  now: Date,
  limits: Record<"one" | "five", number>,
): { grants: Grant[]; ends: string[] } {
  const byKey = new Map(members.filter((m) => m.until >= today).map((m) => [m.k, m]));
  const heldBy = new Map(held.map((h) => [h.subscriberId, h]));
  const grants: Grant[] = [];
  const granted = new Set<string>();
  for (const r of readers) {
    if (r.status !== "active" || !r.email) continue;
    const m = byKey.get(emailKey(secret, r.email));
    if (!m) continue;
    const h = heldBy.get(r.id);
    const running = h && h.status !== "cancelled" && (h.paidUntil === null || Date.parse(h.paidUntil) > now.getTime());
    if (h && h.source !== "edau" && running) continue;
    const plan = planFor(m.tier);
    granted.add(r.id);
    grants.push({ subscriberId: r.id, plan, councils: [...new Set(r.councils)].slice(0, limits[plan]), until: m.until });
  }
  const ends = held
    .filter((h) => h.source === "edau" && !granted.has(h.subscriberId) && h.status === "granted")
    .map((h) => h.subscriberId);
  return { grants, ends };
}
