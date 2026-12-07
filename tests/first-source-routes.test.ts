import { describe, expect, it } from "vitest";
import { NextRequest, NextResponse } from "next/server";
import { GET as noSource } from "@/app/api/site/no-source/route";
import { rememberFirstSource } from "@/lib/remember-source";
import { readSource, SOURCE_COOKIE } from "@/lib/first-source";
import { SITE } from "@/lib/site";

/** The site's own host, wherever the tests run (CI may set NEXT_PUBLIC_SITE_URL). */
const HOST = new URL(SITE.url).host;

/** What the proxy answers, with the first source remembered as src/proxy.ts does after routing. */
function proxy(req: NextRequest, ...rest: unknown[]) {
  void rest;
  const res = NextResponse.next();
  rememberFirstSource(req, res);
  return Promise.resolve(res);
}
const event = undefined;

function visit(path: string, headers: Record<string, string> = {}) {
  return new NextRequest(new URL(path, `https://${HOST}`), { headers: { host: HOST, ...headers } });
}

describe("the proxy remembers where a visitor first came from", () => {
  it("sets the cookie on a tagged first visit", async () => {
    const res = await proxy(visit("/members?utm_source=facebook&utm_campaign=dec"), event);
    const set = res!.headers.getSetCookie().filter((c) => c.startsWith(`${SOURCE_COOKIE}=`));
    expect(set).toHaveLength(1);
    expect(set[0]).toMatch(/HttpOnly/i);
    expect(set[0]).toMatch(/Max-Age=7776000/);
    const value = set[0].split(";")[0].split("=")[1];
    expect(readSource(value)).toMatchObject({ utmSource: "facebook", utmCampaign: "dec", landingPath: "/members" });
  });

  it("never replaces a cookie, and sets none for a direct visit, the API or a prefetch", async () => {
    const has = async (r: NextRequest) => (await proxy(r, event))!.headers.getSetCookie().some((c) => c.startsWith(`${SOURCE_COOKIE}=`));
    expect(await has(visit("/?utm_source=x", { cookie: `${SOURCE_COOKIE}=none` }))).toBe(false);
    expect(await has(visit("/"))).toBe(false);
    expect(await has(visit("/api/health?utm_source=x"))).toBe(false);
    expect(await has(visit("/?utm_source=x", { rsc: "1" }))).toBe(false);
  });
});

describe("the opt-out", () => {
  it("sets the cookie to none and answers in Welsh when asked", async () => {
    const res = await noSource(new Request("https://opencouncils.com/api/site/no-source?lang=cy"));
    expect(res.headers.get("set-cookie")).toMatch(new RegExp(`^${SOURCE_COOKIE}=none;`));
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.text()).toContain("optio allan");
  });
});
