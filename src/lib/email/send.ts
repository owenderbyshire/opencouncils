/**
 * Sends one email through Resend. Shared by the website (confirmation
 * emails) and the pipeline (the weekly email and same-day alerts). Without
 * EMAIL_SETTINGS nothing is sent and the caller is told so.
 */
import { randomUUID } from "node:crypto";
import { SITE } from "../site";

export interface Email {
  to: string;
  subject: string;
  html: string;
  text: string;
  unsubscribe?: string;
}

/**
 * `stop`: the next email would fail too, because the key or the sender is refused or the account's allowance is spent.
 * `unsure`: the service was asked and never said what became of it, so the email may be on its way.
 */
export type Sent = { ok: true } | { ok: false; error: string; stop: boolean; unsure?: true };

/** What an email needs, in the settings of the nightly job and of the website (docs/DEPLOYMENT.md). */
export const EMAIL_SETTINGS = "RESEND_API_KEY and EMAIL_TOKEN_SECRET";

/** Who our emails come from. Resend sends for this address once its records are on the domain. */
export const sender = (): string => process.env.ALERTS_FROM || "OpenCouncils <alerts@opencouncils.com>";

/** The address in it, for a reader to look for: "alerts@opencouncils.com". */
export const senderAddress = (): string => /<([^>]+)>/.exec(sender())?.[1] ?? sender();

export function canSend(): boolean {
  // Without a token secret the confirm and stop links in every email would be broken.
  return Boolean(process.env.RESEND_API_KEY && (process.env.EMAIL_TOKEN_SECRET || process.env.REVALIDATE_SECRET));
}

/**
 * Resend's short name for an error, such as "daily_quota_exceeded". Its message is left out: one of them gives the
 * account owner's own address, and the pipeline's logs are public.
 */
async function errorName(res: Response): Promise<string> {
  const body = (await res.json().catch(() => null)) as { name?: unknown } | null;
  return typeof body?.name === "string" && /^[a-z_]{1,60}$/.test(body.name) ? body.name : "";
}

/** Tries at one email, and how long each waits for an answer. Someone signing up waits for them all: 26 seconds at most. */
const TRIES = 4;
const ANSWER_MS = 5_000;
/** How long we go on asking after a try that the service is still dealing with. It may well send the email, so it isn't given up as another try. */
const WORKING_MS = 18_000;

/** Whether a request failed before it could leave, so that the service can't have the email. */
function neverLeft(err: unknown): boolean {
  const code = (err as { cause?: { code?: unknown } }).cause?.code;
  return ["ENOTFOUND", "EAI_AGAIN", "ECONNREFUSED", "ENETUNREACH", "EHOSTUNREACH", "UND_ERR_CONNECT_TIMEOUT"].includes(String(code));
}

export async function sendEmail(m: Email): Promise<Sent> {
  if (!canSend()) return { ok: false, error: `email is not set up (${EMAIL_SETTINGS})`, stop: true };
  const request = {
    method: "POST",
    headers: {
      authorization: `Bearer ${process.env.RESEND_API_KEY}`,
      "content-type": "application/json",
      // The same on every try, so that one the service had after all isn't sent twice.
      "idempotency-key": randomUUID(),
    },
    body: JSON.stringify({
      from: sender(),
      to: m.to,
      // Our own domain receives no email, so an answer goes to the address we read.
      reply_to: SITE.contactEmail,
      subject: m.subject,
      html: m.html,
      text: m.text,
      ...(m.unsubscribe
        ? { headers: { "List-Unsubscribe": `<${m.unsubscribe}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } }
        : {}),
    }),
  };
  let error = "";
  let unsure = false;
  let working = false;
  const until = Date.now() + WORKING_MS;
  for (let n = 1; n <= TRIES || (working && Date.now() < until); n++) {
    if (n > 1) await new Promise((done) => setTimeout(done, 1000 * Math.min(n - 1, 3)));
    working = false;
    try {
      const res = await fetch("https://api.resend.com/emails", { ...request, signal: AbortSignal.timeout(ANSWER_MS) });
      if (res.ok) return { ok: true };
      const name = await errorName(res);
      error = `${res.status} ${name}`.trim();
      // An answer with no name comes from something in front of the service, which may have the email all the same.
      // Worth another try: a fault at their end, the ten requests a second that all our sites share, or our last try still being dealt with.
      working = name === "concurrent_idempotent_requests";
      if (res.status < 500 && name !== "rate_limit_exceeded" && !working)
        return { ok: false, error, stop: res.status === 401 || res.status === 403 || name.endsWith("_quota_exceeded"), ...(unsure && !name ? { unsure: true as const } : {}) };
      unsure ||= working || (res.status >= 500 && !name);
    } catch (err) {
      error = (err as Error).name === "TimeoutError" ? "no answer from the email service" : "the email service could not be reached";
      unsure ||= !neverLeft(err);
    }
  }
  return { ok: false, error, stop: false, ...(unsure ? { unsure: true as const } : {}) };
}
