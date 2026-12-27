import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { JobContext } from "./job";
import type { Letter } from "./letter";

const settings = vi.hoisted(() => ({ canSend: true, sendEmail: vi.fn() }));
vi.mock("../../src/lib/email/send", () => ({ canSend: () => settings.canSend, EMAIL_SETTINGS: "the settings", sendEmail: settings.sendEmail }));

const { sendEach, sending } = await import("./mailing");

const readers = ["one", "two", "three"].map((id) => ({ id, email: `${id}@example.test` }));
const mail = (id: string): Letter => ({ subject: "This week", html: "<p>Hello</p>", text: "Hello", unsubscribe: "https://example.test/stop", shown: [`item:${id}`] });
let said: string[];
let ctx: JobContext;

beforeEach(() => {
  settings.canSend = true;
  settings.sendEmail.mockReset().mockResolvedValue({ ok: true });
  said = [];
  const stats: JobContext["stats"] = {};
  ctx = { args: {}, stats, log: (m: string) => said.push(m), warn: (m: string) => said.push(m), count: (k: string, by = 1) => void (stats[k] = (Number(stats[k]) || 0) + by) } as unknown as JobContext;
  for (const level of ["log", "warn", "error"] as const) vi.spyOn(console, level).mockImplementation((...a) => void said.push(a.join(" ")));
});
afterEach(() => vi.restoreAllMocks());

describe("whether a run sends its emails", () => {
  it("does once it has its settings, and says when it hasn't", () => {
    expect(sending(ctx)).toBe("send");
    expect(said).toEqual([]);
    settings.canSend = false;
    expect(sending(ctx)).toBe("off");
    expect(said).toEqual([expect.stringContaining("no emails can be sent")]);
  });
  it("sends none on a dry run", () => {
    ctx.args["dry-run"] = true;
    settings.canSend = false;
    expect(sending(ctx)).toBe("dry");
  });
});

describe("sending a run's emails", () => {
  const sent = () => settings.sendEmail.mock.calls.map(([m]) => m.to);

  it("records what each reader was shown once their email has gone, and that others had nothing new", async () => {
    const done = vi.fn(async () => {});
    const out = await sendEach(ctx, "send", readers, async (r) => (r.id === "two" ? null : mail(r.id)), done);
    expect(out).toEqual([]);
    expect(sent()).toEqual(["one@example.test", "three@example.test"]);
    expect(done.mock.calls).toEqual([[readers[0], ["item:one"]], [readers[1], []], [readers[2], ["item:three"]]]);
    expect(ctx.stats).toEqual({ sent: 2, nothingNew: 1 });
  });

  it("carries on when one reader's email can't be written, and keeps the reason out of the public log", async () => {
    const done = vi.fn(async () => {});
    const out = await sendEach(ctx, "send", readers, async (r) => {
      if (r.id === "one") throw new SyntaxError("Invalid regular expression: one@example.test watches for by-election");
      return mail(r.id);
    }, done);
    expect(sent()).toEqual(["two@example.test", "three@example.test"]);
    expect(done).toHaveBeenCalledTimes(2);
    expect(out).toEqual(["SyntaxError"]);
    expect(said).toEqual([]);
    expect(String(ctx.stats.firstError)).toContain("by-election");
  });

  it("carries on when one email is refused, without recording it as sent", async () => {
    settings.sendEmail.mockResolvedValueOnce({ ok: false, error: "422 validation_error", stop: false });
    const done = vi.fn(async () => {});
    const out = await sendEach(ctx, "send", readers, async (r) => mail(r.id), done);
    expect(out).toEqual(["422 validation_error"]);
    expect(done.mock.calls.map(([r]: unknown[]) => (r as { id: string }).id)).toEqual(["two", "three"]);
  });

  it("stops when the day's allowance is spent, so the rest can have theirs tomorrow", async () => {
    settings.sendEmail.mockResolvedValueOnce({ ok: true }).mockResolvedValueOnce({ ok: false, error: "429 daily_quota_exceeded", stop: true });
    const done = vi.fn(async () => {});
    const out = await sendEach(ctx, "send", readers, async (r) => mail(r.id), done);
    expect(out).toEqual(["429 daily_quota_exceeded"]);
    expect(sent()).toHaveLength(2);
    expect(done).toHaveBeenCalledTimes(1);
  });

  it("writes and sends nothing on a dry run, and records nothing", async () => {
    const done = vi.fn(async () => {});
    await sendEach(ctx, "dry", readers, async (r) => mail(r.id), done);
    expect(settings.sendEmail).not.toHaveBeenCalled();
    expect(done).not.toHaveBeenCalled();
    expect(ctx.stats).toEqual({ wouldSend: 3 });
  });
});
