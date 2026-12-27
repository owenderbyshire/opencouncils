import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageHeader, Section } from "@/components/page-header";
import { saleTermsMessages } from "@/i18n/messages/sale-terms";
import { getLocale } from "@/i18n/server";
import { BRIEFINGS_PAID } from "@/lib/briefings/config";
import { MONITORS_PAID } from "@/lib/monitors/access";
import { pageMetadata } from "@/lib/metadata";

export async function generateMetadata(): Promise<Metadata> {
  const locale = await getLocale();
  const t = saleTermsMessages[locale];
  return pageMetadata({ locale, path: "/follow/terms", title: t.title, description: t.description });
}

/** Terms of sale for council monitors, topic watches and briefing credits. Shown while either is switched on. */
export default async function SaleTermsPage() {
  if (!MONITORS_PAID && !BRIEFINGS_PAID) notFound();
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
                {p}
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
      {MONITORS_PAID ? part("monitors", t.monitorsTitle, t.monitors) : null}
      {BRIEFINGS_PAID ? part("briefings", t.briefingsTitle, t.briefings) : null}
    </div>
  );
}
