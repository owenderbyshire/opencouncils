import { describe, expect, it } from "vitest";
import { NextRequest } from "next/server";
import { proxy } from "@/proxy";
import { SITE } from "@/lib/site";

const HOST = new URL(SITE.url).host;
const ask = (path: string, host = HOST) => {
  const res = proxy(new NextRequest(new URL(path, `https://${host}`), { headers: { host } }));
  const to = res.headers.get("location");
  return { status: res.status, to: to && to.replace(`https://${host}`, "") };
};

describe("addresses that name a council", () => {
  it("lead to its page", () => {
    expect(ask("/leeds")).toEqual({ status: 307, to: "/councils/leeds" });
    expect(ask("/Sheffield/meetings?kind=policy")).toEqual({ status: 308, to: "/sheffield/meetings?kind=policy" });
    expect(ask("/edinburgh")).toEqual({ status: 308, to: "/city-of-edinburgh" });
  });
  it("stay as they are when they are right, or name no council", () => {
    for (const p of ["/", "/sheffield", "/sheffield/meetings/123", "/councils/leeds", "/councils", "/find", "/nowhere"]) expect(ask(p), p).toEqual({ status: 200, to: null });
  });
  it("belong to the planning guide on its own host", () => {
    expect(ask("/leeds", "planning.edau.uk").to).toBeNull();
    expect(ask("/leeds", "planning.edau.uk").status).toBe(200);
  });
});
