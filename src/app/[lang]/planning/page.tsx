import type { Metadata } from "next";
import { PageHeader } from "@/components/page-header";
import { GuideFront } from "@/components/planning-guide/front";
import { planningFront, planningPlaces } from "@/data/planning-guide";
import { formatNumber } from "@/i18n/format";
import { planningGuideMessages } from "@/i18n/messages/planning-guide";
import { getLocale } from "@/i18n/server";
import { fill } from "@/lib/fill";
import { pageMetadata } from "@/lib/metadata";
import { guidePath } from "@/lib/planning-projects";

export async function generateMetadata(): Promise<Metadata> {
  const [locale, places] = await Promise.all([getLocale(), planningPlaces()]);
  const t = planningGuideMessages[locale].front;
  const count = (has: "official" | "reasons") => formatNumber(locale, places.filter((p) => p[has]).length);
  return pageMetadata({ locale, path: guidePath(), title: t.metaTitle, description: fill(t.description, { official: count("official"), reading: count("reasons") }) });
}

/** The planning guide: national figures, and the way to each council's own page (./[place]). */
export default async function PlanningGuidePage() {
  const [locale, facts, places] = await Promise.all([getLocale(), planningFront(), planningPlaces()]);
  if (facts) return <GuideFront facts={facts} places={places} />;
  const t = planningGuideMessages[locale];
  return (
    <div className="container-page">
      <PageHeader title={t.name} lede={t.front.none} />
    </div>
  );
}
