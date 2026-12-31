import { absUrl } from "@/i18n/config";
import { SITE } from "@/lib/site";

/**
 * A short plain-text guide for AI tools: what the site is, where the main pages are
 * and where the figures come from. The convention is described at llmstxt.org.
 */
export function GET(): Response {
  const page = (path: string) => absUrl("en", path);
  const body = [
    `# ${SITE.name}`,
    "",
    "> Every council in the UK in one place: who runs it, what it is deciding and what the watchdogs say. Free to use, in English.",
    "",
    "Council details come from mySociety's register and each council's own published papers. Every fact links to the council's own documents. The site gives councils no score and does not say one is better than another.",
    "",
    "## Main pages",
    "",
    `- [Councils](${page("/councils")}): every principal council, with a page for each`,
    `- [Topics](${page("/topics")}): what councils are deciding, by subject`,
    `- [Latest](${page("/latest")}): recent meetings and decisions`,
    `- [Planning guide](${page("/planning")}): what gets planning permission and what gets refused, with a page for each council and national park`,
    `- [Compare](${page("/compare")}): councils side by side`,
    `- [Search](${page("/search")}): search council papers`,
    `- [How councils work](${page("/guide")}): a plain guide to councils, cabinets and committees`,
    `- [Data](${page("/data")}): sources, dates and downloads`,
    `- [About](${page("/about")}): who publishes the site`,
    "",
    "## Publisher",
    "",
    `Published by [${SITE.publisher.tradingName}](${SITE.publisher.url}), a trading name of ${SITE.publisher.legalName}, which also publishes OpenSenedd, OpenCouncil, OpenCharity and OpenEconomy.`,
    "",
  ].join("\n");
  return new Response(body, { headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
}
