"use server";

import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { recordStep, requestSource } from "@/data/acquisition";
import { getDb } from "@/db";
import { href, isLocale, type Locale } from "@/i18n/config";
import { followMessages } from "@/i18n/messages/follow";
import { afterResponse } from "@/lib/after-response";
import { sendConversion } from "@/lib/conversion-events";
import { liveCouncil } from "@/lib/councils";
import { EMAIL_PATTERN, readChoices, type Wrong } from "@/lib/email/choices";
import { confirmEmail } from "@/lib/email/confirm-email";
import { askToFollow, linkNotSent, saveChoices } from "@/lib/email/readers";
import { canSend, sendEmail } from "@/lib/email/send";
import { checkEmailToken } from "@/lib/email/token";
import { TOPIC_BY_SLUG } from "@/lib/topics";

/** What needs changing, in words for the form to show; null while nothing does. When a form is right the reader is sent on to a page that says so. */
export type FormError = string | null;
type Fault = keyof (typeof followMessages)["en"]["errors"];

const KNOWN = { council: (id: string) => Boolean(liveCouncil(id)), topic: (slug: string) => TOPIC_BY_SLUG.has(slug) };
const WRONG = {
  "nothing chosen": "choose",
  "too many councils": "tooManyCouncils",
  "too many words": "tooManyWords",
  "a word we can't watch for": "words",
} as const satisfies Record<NonNullable<Wrong>, Fault>;

function localeOf(form: FormData): Locale {
  const l = String(form.get("lang") ?? "en");
  return isLocale(l) ? l : "en";
}

/**
 * Says what needs changing: beside the button when the page's scripts sent the form (src/components/keeping-form.tsx),
 * and at the top of a fresh page when they hadn't run yet.
 */
function tell(form: FormData, fault: Fault, back = ""): string {
  const locale = localeOf(form);
  if (form.has("scripted")) return followMessages[locale].errors[fault];
  redirect(`${href(locale, "/follow")}?${back}error=${fault}`);
}

/** Sign up: stores the address with its choices waiting and sends the confirmation link. */
export async function subscribeAction(_: FormError, form: FormData): Promise<FormError> {
  const locale = localeOf(form);
  const sentPage = `${href(locale, "/follow")}?sent=1`;
  // A field people can't see; bots fill it in.
  if (String(form.get("website") ?? "")) redirect(sentPage);
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  if (!EMAIL_PATTERN.test(email) || email.length > 254) return tell(form, "email");
  const { choices, wrong } = readChoices(form, KNOWN);
  if (wrong) return tell(form, WRONG[wrong]);
  if (!canSend()) return tell(form, "send");

  const asked = await askToFollow(getDb(), email, choices, locale);
  if (asked === "busy") return tell(form, "busy");
  if (asked === "failed") return tell(form, "save");
  if (asked === "sent already") redirect(sentPage);
  const sent = await sendEmail({ to: email, ...confirmEmail(locale, asked.send, choices) });
  if (!sent.ok) {
    console.error(`confirmation email: ${sent.error}`);
    await linkNotSent(getDb(), asked.send);
    return tell(form, "send");
  }
  if (asked.isNew) {
    // Where this new reader first came from, for judging adverts (src/data/acquisition.ts). Tags only, never the address.
    const source = await requestSource();
    const ua = (await headers()).get("user-agent");
    afterResponse(async () => {
      if (await recordStep("signup", "weekly", asked.send, source)) await sendConversion("Sign up", source, ua);
    });
  }
  redirect(sentPage);
}

/** Changes choices from the link in an email (signed, so no confirmation needed). */
export async function saveChoicesAction(_: FormError, form: FormData): Promise<FormError> {
  const locale = localeOf(form);
  const id = String(form.get("u") ?? "");
  const token = String(form.get("t") ?? "");
  if (!id || id.length > 100 || !checkEmailToken("manage", id, token)) redirect(`${href(locale, "/follow")}?error=link`);
  const mine = `u=${encodeURIComponent(id)}&t=${token}&`;
  const { choices, wrong } = readChoices(form, KNOWN);
  if (wrong) return tell(form, WRONG[wrong], mine);
  const saved = await saveChoices(getDb(), id, choices, locale);
  if (saved === "failed") return tell(form, "save", mine);
  redirect(`${href(locale, "/follow")}?${saved === "unknown" ? "error=link" : `${mine}saved=1`}`);
}
