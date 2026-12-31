/**
 * Sends one email through Resend. Shared by the website (confirmation
 * emails) and the pipeline (the weekly email and same-day alerts). Without
 * EMAIL_SETTINGS nothing is sent and the caller is told so.
 */
import { SITE } from "../site";

export interface Email {
  to: string;
  subject: string;
  html: string;
  text: string;
  unsubscribe?: string;
}

/** `stop`: the next email would fail too, because the key or the sender is refused or the account's allowance is spent. */
export type Sent = { ok: true } | { ok: false; error: string; stop: boolean };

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

/** Attempts at one email while the account is over its ten requests a second, which all our sites share. */
const TRIES = 4;

export async function sendEmail(m: Email): Promise<Sent> {
  if (!canSend()) return { ok: false, error: `email is not set up (${EMAIL_SETTINGS})`, stop: true };
  for (let n = 1; ; n++) {
    try {
      const res = await fetch("https://api.resend.com/emails", {
        method: "POST",
        headers: { authorization: `Bearer ${process.env.RESEND_API_KEY}`, "content-type": "application/json" },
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
        signal: AbortSignal.timeout(20_000),
      });
      if (res.ok) return { ok: true };
      const name = await errorName(res);
      if (name === "rate_limit_exceeded" && n < TRIES) {
        await new Promise((done) => setTimeout(done, 1000 * n));
        continue;
      }
      return { ok: false, error: `${res.status} ${name}`.trim(), stop: res.status === 401 || res.status === 403 || name.endsWith("_quota_exceeded") };
    } catch (err) {
      return { ok: false, error: (err as Error).name === "TimeoutError" ? "no answer from the email service in 20 seconds" : "the email service could not be reached", stop: false };
    }
  }
}
