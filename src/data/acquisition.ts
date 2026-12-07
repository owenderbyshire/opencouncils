import "server-only";
import { cookies } from "next/headers";
import { acquisition } from "@/db/schema";
import { readSource, SOURCE_COOKIE, writeSource, type FirstSource } from "@/lib/first-source";
import { getDb } from "@/db";

/**
 * Saves where people first came from (src/lib/first-source.ts) at each step that matters to an advert: a newsletter
 * sign-up, a Checkout opened, and the payment, trial or donation Stripe confirms. Nothing here is cached. A failure is
 * logged and swallowed: bookkeeping never stops a sign-up or a payment.
 */

export type Stage = "signup" | "checkout" | "paid";
export type Product = "weekly" | "monitor" | "briefings";

/** The first source of the browser making this request, or null. */
export async function requestSource(): Promise<FirstSource | null> {
  try {
    return readSource((await cookies()).get(SOURCE_COOKIE)?.value);
  } catch {
    return null;
  }
}

/** Stripe metadata that carries the source to the webhook (one short key; tags only, nothing about the person). */
export function sourceMetadata(source: FirstSource | null): { src?: string } {
  return source ? { src: writeSource(source) } : {};
}

/** The source a Checkout session or subscription carried in its metadata. */
export function sourceOfMetadata(meta: Record<string, string> | null | undefined): FirstSource | null {
  return readSource(meta?.src);
}

/** Records one step once (a repeat of the same step and ref is ignored). True when this call saved it. */
export async function recordStep(stage: Stage, product: Product, ref: string, source: FirstSource | null): Promise<boolean> {
  try {
    const saved = await getDb()
      .insert(acquisition)
      .values({
        stage,
        product,
        ref,
        utmSource: source?.utmSource ?? null,
        utmMedium: source?.utmMedium ?? null,
        utmCampaign: source?.utmCampaign ?? null,
        utmContent: source?.utmContent ?? null,
        referrerHost: source?.referrerHost ?? null,
        landingPath: source?.landingPath ?? null,
        firstSeen: source?.firstSeen ?? null,
      })
      .onConflictDoNothing()
      .returning({ id: acquisition.id });
    return saved.length > 0;
  } catch (e) {
    console.error(`acquisition ${stage} not saved: ${e instanceof Error ? e.message : String(e)}`);
    return false;
  }
}
