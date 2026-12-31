/**
 * The company, for the footer and the foot of emails. Owen's choice of 30 December 2026: no address here until the company's registered office has moved.
 * The privacy notice and the terms of sale give the address, because a company's website has to (SI 2015/17, regulations 24
 * and 25).
 */
const REGISTERED = "Datblygu Cyf is registered in England and Wales, company number 08107845.";

/** Site-wide settings that aren't secrets. Change them here, not in components. */
export const SITE = {
  name: "OpenCouncils",
  /**
   * The address in the open data, the short one. Edau keeps it with each record, and would store every record again if
   * it changed. Links for readers use EN_ORIGIN or absUrl (src/i18n/config.ts).
   */
  url: "https://opencouncils.com",
  contactEmail: "feedback@datblygu.cymru",
  /**
   * Who publishes the site. Commons&Co is a trading name of Datblygu Cyf, not a company (Owen, 30 December 2026): never
   * write "Ltd" after it. `name` is how a page says it; search engines are given the trading name and the company apart.
   * Datblygu Cyf stays the seller and the data controller: the terms and the privacy notice name it themselves.
   */
  publisher: {
    name: "Commons&Co, a trading name of Datblygu Cyf",
    tradingName: "Commons&Co",
    legalName: "Datblygu Cyf",
    url: "https://commonsandco.com",
    registered: REGISTERED,
  },
  /** opencouncil.wales, the Welsh sister site whose data OpenCouncils reuses for Wales. */
  sister: { name: "OpenCouncil", url: "https://opencouncil.wales" },
};

export type FamilyId = "opensenedd" | "opencouncil" | "opencharity" | "openeconomy";

/**
 * The four free Open sites from Datblygu Cymru, in the order the family footer
 * lists them on every one of them (docs/family-design.md). `welsh` is true
 * where the site serves Welsh pages under /cy. Names and descriptions are in
 * the common messages.
 */
export const FAMILY: Array<{ id: FamilyId; url: string; welsh: boolean }> = [
  { id: "opensenedd", url: "https://opensenedd.com", welsh: true },
  { id: "opencouncil", url: "https://opencouncil.wales", welsh: true },
  { id: "opencharity", url: "https://opencharity.wales", welsh: true },
  { id: "openeconomy", url: "https://openeconomy.wales", welsh: true },
];

/** This site's place in the family. */
export const FAMILY_SELF: FamilyId = "opencouncil";

/** The address of a family site, in the reader's language where it has Welsh pages. */
export function familyUrl(id: FamilyId, locale: "en" | "cy"): string {
  const site = FAMILY.find((f) => f.id === id)!;
  return locale === "cy" && site.welsh ? `${site.url}/cy` : site.url;
}

/** Edau, the data store beneath the Open sites. The family footer is the only place that links to it. */
export const EDAU_URL = "https://edau.wales";

/** The line that closes our emails: who publishes the site, and the company's registered details. */
export const PUBLISHED_BY = `${SITE.name} is published by ${SITE.publisher.name}. ${SITE.publisher.registered}`;
