import { absUrl, EN_ORIGIN, type Locale } from "@/i18n/config";
import { common } from "@/i18n/messages/common";
import { SITE } from "./site";

/**
 * Structured data for every page: what the site is and who publishes it, in the
 * form search engines and AI tools read. Names and descriptions come from the same
 * messages as the page, so they match what a reader sees.
 */
export function siteStructuredData(locale: Locale): Record<string, unknown> {
  const t = common[locale];
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        "@id": `${EN_ORIGIN}/#website`,
        name: t.siteName,
        url: absUrl(locale, "/"),
        description: t.description,
        inLanguage: locale === "cy" ? "cy-GB" : "en-GB",
        publisher: { "@type": "Organization", name: SITE.publisher.tradingName, legalName: SITE.publisher.legalName, url: SITE.publisher.url },
        isAccessibleForFree: true,
      },
    ],
  };
}

/** JSON for a script tag. A "<" is escaped so the data can never close the tag early. */
export function jsonLd(data: Record<string, unknown>): string {
  return JSON.stringify(data).replace(/</g, "\\u003c");
}
