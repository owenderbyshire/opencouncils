import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";
import { InlineScript } from "@/components/inline-script";
import { figuresFor, PlaceGuide } from "@/components/planning-guide/place";
import { PlaceView } from "@/components/planning-guide/view";
import { planningPlace, planningPlaces } from "@/data/planning-guide";
import { absUrl } from "@/i18n/config";
import { planningGuideMessages } from "@/i18n/messages/planning-guide";
import { getLocale } from "@/i18n/server";
import { pageMetadata } from "@/lib/metadata";
import { atLeastOne } from "@/lib/params";
import { placeSays } from "@/lib/planning-pages";
import { placeSaid, type GuidePlace } from "@/lib/planning-places";
import { guidePath } from "@/lib/planning-projects";
import { jsonLd } from "@/lib/structured-data";

/** The councils whose decisions and reasons we read ourselves are made ahead of time, the other places as someone opens them. */
export async function generateStaticParams() {
  return atLeastOne((await planningPlaces()).filter((p) => p.reasons).map((p) => ({ place: p.id })), { place: "ashford" });
}

type Props = PageProps<"/[lang]/planning/[place]">;

/** The place that the address names, by its id or as people call it. */
async function placeFrom(params: Props["params"]): Promise<{ place: GuidePlace; places: GuidePlace[] }> {
  const [{ place: id }, places] = await Promise.all([params, planningPlaces()]);
  const place = places.find((p) => p.id === id);
  if (place) return { place, places };
  const meant = placeSaid(id, places);
  if (meant) permanentRedirect(guidePath(meant.id));
  notFound();
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const [locale, { place }] = await Promise.all([getLocale(), placeFrom(params)]);
  const { metaTitle, description } = placeSays(place, await planningPlace(place));
  return pageMetadata({ locale, path: guidePath(place.id), title: metaTitle, description });
}

/**
 * Said before the page shows: that its address asks for figures, which only the browser can know (view.tsx). The summary
 * stays out of sight until they are there, or for five seconds if they never come.
 */
const FIGURES_FIRST = `if(/^#(home|devel|check)(\\/|$)/.test(location.hash)){var d=document.documentElement;d.dataset.figures="";setTimeout(function(){delete d.dataset.figures},5000)}`;

/** One council's page in the planning guide, or a national park's or development corporation's. */
export default async function PlacePage({ params }: Props) {
  const [locale, { place, places }] = await Promise.all([getLocale(), placeFrom(params)]);
  const facts = await planningPlace(place);
  const crumbs = [
    { name: planningGuideMessages[locale].name, item: absUrl(locale, guidePath()) },
    { name: place.name, item: absUrl(locale, guidePath(place.id)) },
  ];
  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{ __html: jsonLd({ "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: crumbs.map((c, i) => ({ "@type": "ListItem", position: i + 1, ...c })) }) }}
      />
      <InlineScript html={FIGURES_FIRST} />
      <PlaceView {...figuresFor(place, facts, places)}>
        <PlaceGuide place={place} facts={facts} places={places} />
      </PlaceView>
    </>
  );
}
