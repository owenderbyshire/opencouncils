import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { PUBLISHED_BY, SITE } from "../src/lib/site";
import { KEPT_DAYS, PROMISED_DAYS } from "../pipeline/lib/expire-subscribers";

const deleting = vi.hoisted(() => ({ since: null as string | null }));
vi.mock("next/root-params", () => ({ lang: async () => "en" }));
vi.mock("@/data/privacy", () => ({ oldAddressesDeletedSince: async () => deleting.since }));

/** The page's words, with one line for each paragraph, point and heading. */
async function words(): Promise<string> {
  const { default: PrivacyPage } = await import("@/app/[lang]/privacy/page");
  return renderToStaticMarkup(await PrivacyPage())
    .replace(/<\/(h1|h2|p|li|div)>/g, "\n")
    .replace(/<[^>]+>/g, "")
    .replace(/&#x27;/g, "'")
    .replace(/&quot;/g, '"')
    .replace(/&amp;/g, "&")
    .replace(/\n+/g, "\n");
}

describe("the privacy notice", () => {
  beforeEach(() => {
    deleting.since = null;
  });

  it("says who we are and how to reach us", async () => {
    const said = await words();
    expect(said).toContain("OpenCouncils is run by Datblygu Cyf, trading as Commons&Co, which is the data controller.");
    expect(said).toContain("Email edau@datblygu.cymru or phone 0800 955 1282.");
    expect(said).toContain("Last updated: 31 December 2026");
  });

  it("says that addresses are kept until we're asked, until the job that deletes them has done it once", async () => {
    const said = await words();
    expect(said).toContain("until you ask us to delete them. Stopping the emails doesn't delete them yet");
    expect(said).not.toContain("we delete these within");
  });

  it("gives the promise once it has, with the day that changed, and nothing else changes", async () => {
    const before = (await words()).split("\n");
    deleting.since = "2027-01-10";
    const after = (await words()).split("\n");
    const changed = after.filter((line, i) => line !== before[i]);
    expect(changed).toEqual([
      "Last updated: 10 January 2027",
      `Email alerts, and any record of the advert or site that brought you here: until you stop the emails. If you stop them, or never confirm your sign-up, we delete these within ${PROMISED_DAYS} days.`,
    ]);
    expect(KEPT_DAYS).toBeLessThan(PROMISED_DAYS);
  });

  it("leaves no link without an address", async () => {
    expect(await words()).not.toMatch(/\]\(|\{\w+\}|\*\*/);
    const { NOTICE_LINKS, privacyMessages } = await import("@/i18n/messages/privacy");
    const named = [...JSON.stringify(privacyMessages.en).matchAll(/\]\((\w+)\)/g)].map((m) => m[1]);
    expect(new Set(named)).toEqual(new Set(Object.keys(NOTICE_LINKS)));
  });
});

describe("who publishes the site", () => {
  it("is Commons&Co, a trading name of Datblygu Cyf, never called a company", () => {
    expect(PUBLISHED_BY).toBe(
      "OpenCouncils is published by Commons&Co, a trading name of Datblygu Cyf. Datblygu Cyf is registered in England and Wales, company number 08107845. Registered office: Wild Meadow Cottage, Bonvilston, Vale of Glamorgan, CF5 6TQ.",
    );
    expect(SITE.publisher.legalName).toBe("Datblygu Cyf");
  });
});
