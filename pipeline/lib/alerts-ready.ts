/**
 * Whether the email alerts would work for someone who signs up today, and whether what the site sells would be sent. The
 * website has its own database login and its own settings, so it is asked: whether it can save a sign-up and send the
 * link that confirms it, what it sells, and what a mail program's stop button gets. The nightly checks use this
 * (pipeline/jobs/checks.ts).
 */
import { BRIEFINGS_PAID } from "../../src/lib/briefings/config";
import { canSend, EMAIL_SETTINGS } from "../../src/lib/email/send";
import { MONITORS_PAID } from "../../src/lib/monitors/access";
import { stopLink } from "./letter";

type Answer = { signUps?: { saves?: boolean; sends?: boolean }; sells?: { monitors?: boolean; briefings?: boolean } };

/** No reader has this name, so stopping their emails changes nothing. */
const NOBODY = "nightly-check";

/** Asks once more if the site doesn't answer, so that one lost connection isn't taken for a fault. */
async function ask(url: string, init: RequestInit): Promise<Response | null> {
  for (let tries = 2; tries; tries--) {
    const res = await fetch(url, { method: "POST", redirect: "manual", ...init, signal: AbortSignal.timeout(20_000) }).catch(() => null);
    if (res) return res;
  }
  return null;
}

/** What would go wrong, in words for the public log. Empty when all is well. */
export async function alertsProblems(): Promise<string[]> {
  const site = process.env.SITE_URL?.replace(/\/$/, "");
  const secret = process.env.REVALIDATE_SECRET;
  if (!site || !secret) return ["the website can't be asked (SITE_URL or REVALIDATE_SECRET is not set)"];
  const problems = canSend() ? [] : [`this job has no email settings (${EMAIL_SETTINGS})`];

  const res = await ask(`${site}/api/revalidate`, {
    headers: { "content-type": "application/json", authorization: `Bearer ${secret}` },
    body: JSON.stringify({ tags: [], signUps: true }),
  });
  const answer = res?.ok ? ((await res.json().catch(() => null)) as Answer | null) : null;
  const said = answer?.signUps;
  if (!said) problems.push(`the website didn't say whether it can take sign-ups (${res ? `answered ${res.status}` : "no answer"})`);
  else {
    if (!said.saves) problems.push("the website can't save a sign-up: its database login may not write");
    if (!said.sends) problems.push(`the website has no email settings (${EMAIL_SETTINGS})`);
  }
  // The site and this job have settings of their own, and someone who pays gets nothing while this job's are off.
  if (answer?.sells?.monitors && !MONITORS_PAID) problems.push("the website sells council monitors, and this job wouldn't send what they pay for (MONITORS_PAID is not set here)");
  if (answer?.sells?.briefings && !BRIEFINGS_PAID) problems.push("the website sells briefings, and this job wouldn't write one (BRIEFINGS_PAID is not set here)");

  const stop = await ask(stopLink("en", NOBODY), { body: new URLSearchParams({ "List-Unsubscribe": "One-Click" }) });
  if (!stop) problems.push("a mail program's stop button gets no answer");
  else if (stop.status === 404) problems.push("the website doesn't accept links signed by this job: EMAIL_TOKEN_SECRET differs between the two");
  else if (stop.status >= 300 && stop.status < 400) problems.push("a mail program's stop button is sent on to another address: SITE_URL must be the one the site answers at");
  else if (!stop.ok) problems.push(`a mail program's stop button gets an error (${stop.status})`);
  return problems;
}
