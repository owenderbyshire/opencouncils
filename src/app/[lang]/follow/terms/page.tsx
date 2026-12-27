import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader, Section } from "@/components/page-header";
import { saleTermsMessages } from "@/i18n/messages/sale-terms";
import { getLocale } from "@/i18n/server";
import { BRIEFINGS_PAID } from "@/lib/briefings/config";
import { MONITORS_PAID } from "@/lib/monitors/access";
import { STRIPE_READY } from "@/lib/monitors/stripe";
import { pageMetadata } from "@/lib/metadata";

/** The terms are plain text, so the emails can carry them whole. On the page, a web address in them is a link. */
function withLinks(text: string) {
  return text.split(/(https:\/\/\S+[^\s.,;:])/).map((bit, i) => (i % 2 ? <a key={i} href={bit}>{bit.replace(/^https:\/\//, "")}</a> : bit));
}

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const t = saleTermsMessages[locale];
  return pageMetadata({ locale, path: "/follow/terms", title: t.title, description: t.description });
}

/**
 * Terms of sale for council monitors, topic watches and briefing credits. Shown while either is switched on, and while
 * Stripe is set up, so buyers can still read them after sales are switched off.
 */
export default async function SaleTermsPage() {
  if (!MONITORS_PAID && !BRIEFINGS_PAID && !STRIPE_READY) notFound();
  const locale = await getLocale();
  const t = saleTermsMessages[locale];
  const part = (id: "monitors" | "briefings", title: string, sections: typeof t.monitors) => (
    <Section id={id} title={title} className="border-t border-rule">
      <div className="prose-read">
        {sections.map((s) => (
          <div key={s.h}>
            <h3>{s.h}</h3>
            {s.p.map((p) => (
              <p key={p} className="whitespace-pre-line">
                {withLinks(p)}
              </p>
            ))}
          </div>
        ))}
      </div>
    </Section>
  );
  return (
    <div className="container-page">
      <PageHeader title={t.title} lede={t.updated} />
      {MONITORS_PAID || STRIPE_READY ? part("monitors", t.monitorsTitle, t.monitors) : null}
      {BRIEFINGS_PAID || STRIPE_READY ? part("briefings", t.briefingsTitle, t.briefings) : null}
    </div>
  );
}
