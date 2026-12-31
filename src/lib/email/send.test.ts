import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SITE } from "../site";
import { sendEmail } from "./send";

const email = { to: "someone@example.test", subject: "Hello", html: "<p>Hello</p>", text: "Hello" };
const says = (status: number, name?: string) => () => Promise.resolve(new Response(JSON.stringify({ name, message: "You can only send to owner@example.test" }), { status }));
const post = vi.fn(says(200));
const env = { ...process.env };

beforeEach(() => {
  Object.assign(process.env, { RESEND_API_KEY: "made-up", ALERTS_FROM: "", EMAIL_TOKEN_SECRET: "s".repeat(40) });
  vi.stubGlobal("fetch", post.mockReset().mockImplementation(says(200)));
  vi.useFakeTimers();
});
afterEach(() => {
  process.env = { ...env };
  vi.unstubAllGlobals();
  vi.useRealTimers();
});
async function send() {
  const result = sendEmail(email);
  await vi.runAllTimersAsync();
  return result;
}

/** The connection broke, or was never made. */
const lost = (code: string) => () => Promise.reject(Object.assign(new TypeError("fetch failed"), { cause: { code } }));
/** No answer in the time a try has. */
const silent = () => Promise.reject(Object.assign(new Error("too slow"), { name: "TimeoutError" }));
/** The key sent with each try. */
const keys = () => post.mock.calls.map((c) => new Headers((c as unknown as [string, RequestInit])[1].headers).get("idempotency-key"));
/** What the email service was last asked to send. */
const sent = () => JSON.parse(String((post.mock.calls.at(-1) as unknown as [string, RequestInit])[1].body));

describe("sending an email", () => {
  it("comes from us, unless another sender is set", async () => {
    await send();
    expect(sent().from).toBe("OpenCouncils <alerts@opencouncils.com>");
    process.env.ALERTS_FROM = "Someone <a@example.test>";
    await send();
    expect(sent().from).toBe("Someone <a@example.test>");
  });
  it("can be answered: a reply goes to the address we read", async () => {
    await send();
    expect(sent().reply_to).toBe(SITE.contactEmail);
  });
  it("waits its turn when the account is sending too fast", async () => {
    post.mockImplementationOnce(says(429, "rate_limit_exceeded")).mockImplementationOnce(says(429, "rate_limit_exceeded"));
    expect(await send()).toEqual({ ok: true });
    expect(post).toHaveBeenCalledTimes(3);
  });
  it("asks again when no answer comes or the service is at fault, with the same key, so that one email goes", async () => {
    for (const trouble of [silent, lost("ECONNRESET"), lost("ENOTFOUND"), says(500, "application_error"), says(503, "service_unavailable"), says(409, "concurrent_idempotent_requests")]) {
      post.mockClear().mockImplementationOnce(trouble);
      expect(await send()).toEqual({ ok: true });
      expect(keys()).toHaveLength(2);
      expect(keys()[0]).toMatch(/^[\w-]{36}$/);
      expect(keys()[1]).toBe(keys()[0]);
    }
  });
  it("gives each email a key of its own", async () => {
    await send();
    await send();
    expect(new Set(keys()).size).toBe(2);
  });
  it("gives up after four tries, and says whether the email may have gone all the same", async () => {
    // The last is a gateway's: the service's own faults have a name.
    const mayHaveGone = [silent, lost("ECONNRESET"), says(502)];
    for (const trouble of [...mayHaveGone, lost("ENOTFOUND"), lost("ECONNREFUSED"), says(500, "application_error")]) {
      post.mockClear().mockImplementation(trouble);
      const result = await send();
      expect(result).toMatchObject({ ok: false, stop: false });
      expect("unsure" in result).toBe(mayHaveGone.includes(trouble));
      expect(post).toHaveBeenCalledTimes(4);
    }
  });
  it("goes on asking after a try the service is slow with, since that one may send the email, but not for ever", async () => {
    /** Sends the email this long after it was first asked, and until then says that it is at work on it. */
    const slowBy = (ms: number) => {
      let first = 0;
      return () => {
        first ||= Date.now();
        return (Date.now() - first < ms ? says(409, "concurrent_idempotent_requests") : says(200))();
      };
    };
    for (const ms of [1_000, 7_000, 12_000, 18_000]) {
      post.mockClear().mockImplementation(slowBy(ms));
      expect(await send(), `${ms}`).toEqual({ ok: true });
      expect(new Set(keys()).size).toBe(1);
    }
    const started = Date.now();
    post.mockImplementation(says(409, "concurrent_idempotent_requests"));
    expect(await send()).toEqual({ ok: false, error: "409 concurrent_idempotent_requests", stop: false, unsure: true });
    expect(Date.now() - started).toBeLessThan(21_000);
  });
  it("is sure again once the service refuses it, and asks no more", async () => {
    post.mockImplementationOnce(silent).mockImplementation(says(422, "invalid_parameter"));
    expect(await send()).toEqual({ ok: false, error: "422 invalid_parameter", stop: false });
    expect(post).toHaveBeenCalledTimes(2);
    // An answer with no name isn't the service's own.
    post.mockReset().mockImplementationOnce(silent).mockImplementation(async () => new Response("<h1>Forbidden</h1>", { status: 403 }));
    expect(await send()).toEqual({ ok: false, error: "403", stop: true, unsure: true });
  });
  it("says when there is no use going on", async () => {
    for (const [status, name] of [[429, "daily_quota_exceeded"], [429, "monthly_quota_exceeded"], [401, "restricted_api_key"], [403, "validation_error"]] as const) {
      post.mockImplementation(says(status, name));
      expect(await send()).toEqual({ ok: false, error: `${status} ${name}`, stop: true });
    }
    post.mockImplementation(says(422, "invalid_to_address"));
    expect(await send()).toMatchObject({ stop: false });
  });
  it("never repeats the service's own words, which can hold the account owner's address", async () => {
    post.mockImplementation(says(403, "validation_error"));
    expect(JSON.stringify(await send())).not.toContain("owner@");
    post.mockImplementation(() => Promise.reject(new Error("connect to owner@example.test failed")));
    expect(JSON.stringify(await send())).not.toContain("owner@");
  });
  it("sends nothing without its settings", async () => {
    delete process.env.RESEND_API_KEY;
    expect(await send()).toMatchObject({ ok: false, stop: true });
    expect(post).not.toHaveBeenCalled();
  });
});
