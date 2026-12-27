import type { Metadata } from "next";
import { absUrl, type Locale } from "@/i18n/config";
import { shareMessages } from "@/i18n/messages/share";
import { liveCouncil } from "./councils";
import { councilPath, registerEntry, type RegisterEntry } from "./register";
import { SITE } from "./site";

/** The council a page is about, from its address: "/kent/meetings", or "/councils/barnsley" for one whose records we don't read. All its pages share its picture. */
function councilOf(path: string): RegisterEntry | undefined {
  const [first, second] = path.split("/").slice(1);
  const c = registerEntry(first === "councils" ? second : first);
  return c?.current && (first === "councils" || liveCouncil(c.id)) ? c : undefined;
}

/**
 * Metadata for one page: its title and description, the canonical URL, and
 * the matching page in the other language (hreflang).
 */
export function pageMetadata({
  locale,
  path,
  title,
  whole = false,
  description,
  noindex = false,
  shareImage = false,
}: {
  locale: Locale;
  path: string;
  title?: string;
  /** The title names the site already, as the front page's does, so " | OpenCouncils" is not added. */
  whole?: boolean;
  description?: string;
  noindex?: boolean;
  /** The page has its own picture (an opengraph-image route beside it). */
  shareImage?: boolean;
}): Metadata {
  const canonical = absUrl(locale, path);
  // A page's own opengraph-image file does not replace an images list set
  // here (checked on OpenCouncil Wales, 7 December 2026), so name it outright.
  const council = councilOf(path);
  const image = {
    ...(shareImage
      ? { url: `${canonical}/opengraph-image`, alt: title ?? SITE.name }
      : council
        ? { url: `${absUrl(locale, councilPath(council.id))}/opengraph-image`, alt: shareMessages[locale].councilPictureAlt.replace("{council}", council.name) }
        : { url: absUrl(locale, "/site-card"), alt: SITE.name }),
    width: 1200,
    height: 630,
    type: "image/png",
  };
  return {
    // Leave the key out when there is no title: Next.js reads `title: undefined`
    // as an empty title and drops the layout's default, so the page has no <title>.
    ...(title ? { title: whole ? { absolute: title } : title } : {}),
    description,
    alternates: {
      canonical,
      languages: { "en-GB": absUrl("en", path), "x-default": absUrl("en", path) },
    },
    openGraph: {
      title: title ?? SITE.name,
      description,
      url: canonical,
      siteName: SITE.name,
      locale: locale === "cy" ? "cy_GB" : "en_GB",
      type: "website",
      images: [image],
    },
    twitter: { card: "summary_large_image" },
    robots: noindex ? { index: false, follow: true } : undefined,
  };
}

/** Trims text to a sentence-ish length for meta descriptions. */
export function excerpt(text: string | null | undefined, max = 180): string | undefined {
  if (!text) return undefined;
  const clean = text.replace(/\s+/g, " ").trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max);
  return `${cut.slice(0, Math.max(cut.lastIndexOf(" "), max - 20)).replace(/[,;:.\s]+$/, "")}…`;
}
