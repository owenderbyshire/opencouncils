/** The sign-up form and the site's answer to the nightly check, on a database that behaves as the site's own login does. */
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { siteLogin } from "@/db/site-login.fixture";

const state = vi.hoisted(() => ({ answers: (() => []) as (query: string) => unknown[], sent: [] as { to: string }[] }));
vi.mock("server-only", () => ({}));
vi.mock("next/root-params", () => ({ lang: async () => "en" }));
vi.mock("next/cache", () => ({ revalidateTag: vi.fn() }));
vi.mock("next/navigation", () => ({
  redirect: (to: string) => {
    throw new Error(`went to ${to}`);
  },
}));
vi.mock("@/db", () => ({ getDb: () => siteLogin((q) => state.answers(q)).db }));
vi.mock("@/lib/after-response", () => ({ afterResponse: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers() }));

const { subscribeAction, saveChoicesAction } = await import("@/app/[lang]/follow/actions");
const { POST } = await import("@/app/api/revalidate/route");
const { emailToken } = await import("@/lib/email/token");

const form = (fields: Record<string, string>) => {
  const f = new FormData();
  for (const [k, v] of Object.entries({ lang: "en", ...fields })) f.set(k, v);
  return f;
};
const good = { email: "one@example.test", council: "oldham" };

beforeEach(() => {
  state.answers = (q) => (/count\(\*\)/.test(q) ? [[0]] : /has_table_privilege/.test(q) ? [{ ok: true }] : []);
  state.sent = [];
  for (const k of ["RESEND_API_KEY", "EMAIL_TOKEN_SECRET", "REVALIDATE_SECRET"]) vi.stubEnv(k, "made-up");
  vi.stubGlobal("fetch", async (_: string, init: RequestInit) => {
    state.sent.push(JSON.parse(String(init.body)));
    return Response.json({ id: "1" });
  });
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("the sign-up form", () => {
  it("sends the link and says so on a page of its own", async () => {
    await expect(subscribeAction(null, form(good))).rejects.toThrow("went to /follow?sent=1");
    expect(state.sent.map((m) => m.to)).toEqual(["one@example.test"]);
  });

  it("says what needs changing beside its button, so that nothing typed is lost", async () => {
    expect(await subscribeAction(null, form({ ...good, keywords: "ab", scripted: "1" }))).toContain("at least three letters");
    expect(await subscribeAction(null, form({ email: "one@example.test", scripted: "1" }))).toContain("Choose at least one");
    expect(await subscribeAction(null, form({ ...good, email: "one", scripted: "1" }))).toContain("email address");
    expect(state.sent).toEqual([]);
  });

  it("says when it can't tell whether the email went, and that it didn't when it surely didn't, and can be sent again at once", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    vi.useFakeTimers();
    const asked: string[] = [];
    state.answers = (q) => (asked.push(q), /count\(\*\)/.test(q) ? [[0]] : []);
    const told = async (answer: () => Promise<Response>) => {
      vi.stubGlobal("fetch", answer);
      const said = subscribeAction(null, form({ ...good, scripted: "1" }));
      await vi.runAllTimersAsync();
      expect(asked.at(-1)).toMatch(/^update "subscribers" set "confirm_sent_at"/);
      return said;
    };
    expect(await told(() => Promise.reject(new Error("no answer")))).toContain("If it isn't there, sign up again.");
    expect(await told(async () => Response.json({ name: "invalid_parameter" }, { status: 422 }))).toContain("We couldn't send");
    vi.useRealTimers();
    vi.stubEnv("RESEND_API_KEY", "");
    expect(await subscribeAction(null, form({ ...good, scripted: "1" }))).toContain("We couldn't send");
    expect(log.mock.calls.map((c) => c[0])).toEqual([
      "confirmation email: the email service could not be reached",
      "confirmation email: 422 invalid_parameter",
      "sign-up: email is not set up (RESEND_API_KEY and EMAIL_TOKEN_SECRET)",
    ]);
    log.mockRestore();
  });

  it("says it on a new page when the form was sent before the page's scripts had run", async () => {
    await expect(subscribeAction(null, form({ ...good, keywords: "ab" }))).rejects.toThrow("went to /follow?error=words");
    const mine = { u: "r1", t: emailToken("manage", "r1")! };
    await expect(saveChoicesAction(null, form({ ...mine, council: "oldham", keywords: "ab" }))).rejects.toThrow(`went to /follow?u=r1&t=${mine.t}&error=words`);
  });

  it("answers a program that fills in the hidden field as if it had worked", async () => {
    await expect(subscribeAction(null, form({ ...good, website: "x" }))).rejects.toThrow("sent=1");
    expect(state.sent).toEqual([]);
  });
});

describe("the site's answer to the nightly check", () => {
  const ask = async (body: object, secret = "made-up", post = POST) => {
    const res = await post(new NextRequest("https://example.test/api/revalidate", { method: "POST", headers: { authorization: `Bearer ${secret}` }, body: JSON.stringify(body) }));
    return { status: res.status, body: await res.json() };
  };

  it("says whether it can save a sign-up and send its email, and what it sells, to the nightly run alone", async () => {
    const sells = { monitors: false, briefings: false };
    expect((await ask({ tags: [], signUps: true })).body).toEqual({ revalidated: [], signUps: { saves: true, sends: true }, sells });
    state.answers = () => [{ ok: false }];
    vi.stubEnv("RESEND_API_KEY", "");
    expect((await ask({ tags: [], signUps: true })).body).toEqual({ revalidated: [], signUps: { saves: false, sends: false }, sells });
    expect(await ask({ tags: [], signUps: true }, "guess")).toEqual({ status: 401, body: { error: "unauthorised" } });
  });

  it("sells nothing while new sales are stopped, so the jobs' own switches can wait until sales open", async () => {
    for (const k of ["MONITORS_PAID", "BRIEFINGS_PAID"]) vi.stubEnv(k, "1");
    for (const k of ["STRIPE_SECRET_KEY", "STRIPE_WEBHOOK_SECRET"]) vi.stubEnv(k, "made-up");
    const sells = async (stopped: string) => {
      vi.stubEnv("NEW_SALES_OFF", stopped);
      vi.resetModules();
      return (await ask({ tags: [], signUps: true }, "made-up", (await import("@/app/api/revalidate/route")).POST)).body.sells;
    };
    expect(await sells("1")).toEqual({ monitors: false, briefings: false });
    expect(await sells("")).toEqual({ monitors: true, briefings: true });
  });

  it("says nothing of it when only refreshing pages", async () => {
    expect((await ask({ tags: ["meetings"] })).body).toEqual({ revalidated: ["meetings"] });
  });
});
