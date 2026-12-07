import { describe, expect, it } from "vitest";
import {
  cleanHost,
  cleanTag,
  cookieValue,
  eventProps,
  OPTED_OUT,
  readSource,
  referrerHostOf,
  sourceCookieOn,
  sourceOfVisit,
  writeSource,
} from "@/lib/first-source";

const OWN = ["opencouncils.com"];
const AT = new Date("2026-12-07T10:00:00Z");

describe("first source of a visit", () => {
  it("keeps the UTM tags, the referring host, the landing path and the day", () => {
    const s = sourceOfVisit(new URL("https://opencouncils.com/councils?utm_source=linkedin&utm_medium=paid&utm_campaign=dec-launch&utm_content=card-1&x=1"), "https://www.linkedin.com/feed/", OWN, AT);
    expect(s).toEqual({ utmSource: "linkedin", utmMedium: "paid", utmCampaign: "dec-launch", utmContent: "card-1", referrerHost: "linkedin.com", landingPath: "/councils", firstSeen: "2026-12-07" });
  });

  it("remembers nothing for a direct visit or one from the site itself", () => {
    expect(sourceOfVisit(new URL("https://opencouncils.com/"), null, OWN, AT)).toBeNull();
    expect(sourceOfVisit(new URL("https://opencouncils.com/members"), "https://opencouncils.com/", OWN, AT)).toBeNull();
    expect(sourceOfVisit(new URL("https://opencouncils.com/members"), "https://www.opencouncils.com/", OWN, AT)).toBeNull();
  });

  it("counts a sister site as a source", () => {
    expect(sourceOfVisit(new URL("https://opencouncils.com/"), "https://edau.wales/", OWN, AT)?.referrerHost).toBe("edau.wales");
  });

  it("keeps only the host of a referring address, never its path or query", () => {
    expect(referrerHostOf("https://www.google.com/search?q=someone%40example.com", OWN)).toBe("google.com");
    expect(referrerHostOf("not a url", OWN)).toBeNull();
  });

  it("strips anything from a tag that could carry more than a tag", () => {
    expect(cleanTag("<script>alert(1)</script>")).toBe("scriptalert1script");
    expect(cleanTag("someone@example.com")).toBe("someoneexample.com");
    expect(cleanTag("a".repeat(300))).toHaveLength(100);
    expect(cleanTag("   ")).toBeNull();
    expect(cleanHost("WWW.Example.COM")).toBe("example.com");
    expect(cleanHost("javascript:alert(1)")).toBeNull();
  });
});

describe("the cookie", () => {
  it("reads back what it wrote", () => {
    const s = sourceOfVisit(new URL("https://opencouncils.com/councils?utm_source=google&utm_campaign=x"), null, OWN, AT)!;
    expect(readSource(writeSource(s))).toEqual(s);
  });

  it("reads the opt-out, an empty or a broken value as no source", () => {
    expect(readSource(OPTED_OUT)).toBeNull();
    expect(readSource("")).toBeNull();
    expect(readSource(null)).toBeNull();
    expect(readSource(btoa("p=/councils&d=2026-12-07"))).toBeNull();
    expect(readSource("s=google")).toBeNull();
  });

  it("finds one cookie in a header", () => {
    expect(cookieValue("a=1; oc_src=czpnb29nbGU; b=2", "oc_src")).toBe("czpnb29nbGU");
    expect(cookieValue("a=1", "oc_src")).toBeNull();
  });

  it("is on unless switched off", () => {
    expect(sourceCookieOn({})).toBe(true);
    expect(sourceCookieOn({ SOURCE_COOKIE: "0" })).toBe(false);
  });
});

describe("event properties", () => {
  it("carry the source and campaign and nothing else", () => {
    expect(eventProps(null)).toEqual({ source: "direct", campaign: "none" });
    const s = readSource(btoa("r=edau.wales").replace(/=+$/, ""))!;
    expect(eventProps(s)).toEqual({ source: "edau.wales", campaign: "none" });
    expect(Object.keys(eventProps(readSource(btoa("s=google&c=launch").replace(/=+$/, ""))!))).toEqual(["source", "campaign"]);
  });
});
