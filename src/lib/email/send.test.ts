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
