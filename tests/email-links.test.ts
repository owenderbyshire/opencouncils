/** The links in our emails: a page with a button for people, a plain answer for a mail program's own stop button. */
import { NextRequest } from "next/server";
import { afterAll, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));
vi.mock("@/db", () => ({ getDb: () => "the database" }));
const readers = vi.hoisted(() => ({ confirmReader: vi.fn(), stopReader: vi.fn() }));
vi.mock("@/lib/email/readers", () => readers);
const after = vi.hoisted(() => ({ pageAfterStop: vi.fn(), tellAfterOneClick: vi.fn() }));
vi.mock("@/lib/monitors/after-stop", () => after);
vi.mock("@/lib/after-response", () => ({ afterResponse: (work: () => Promise<void>) => void work() }));

const env = { ...process.env };
process.env.EMAIL_TOKEN_SECRET = "s".repeat(40);
afterAll(() => {
  process.env = { ...env };
});
beforeEach(() => {
  readers.confirmReader.mockReset().mockResolvedValue("saved");
  readers.stopReader.mockReset().mockResolvedValue("saved");
  after.pageAfterStop.mockReset().mockResolvedValue("stopped=1");
  after.tellAfterOneClick.mockReset().mockResolvedValue(undefined);
});

const { emailToken } = await import("@/lib/email/token");
const confirm = await import("@/app/api/email/confirm/route");
const stop = await import("@/app/api/email/stop/route");

const link = (what: "confirm" | "stop", token = emailToken(what === "stop" ? "digest" : "confirm", "r1")) => `https://www.opencouncils.com/api/email/${what}?u=r1&t=${token}&lang=en`;
const press = (url: string) => new NextRequest(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "" });
const mailProgram = (url: string) => new NextRequest(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: "List-Unsubscribe=One-Click" });
const goesTo = (res: Response) => `${res.status} ${new URL(res.headers.get("location") ?? "", "https://x").search}`;

describe("a link in an email", () => {
  it("does nothing until its button is pressed", async () => {
    const page = await stop.GET(new NextRequest(link("stop"))).text();
    expect(page).toContain("<button");
    expect(readers.stopReader).not.toHaveBeenCalled();
    expect(goesTo(await stop.POST(press(link("stop"))))).toBe("303 ?stopped=1");
    expect(readers.stopReader).toHaveBeenCalledWith("the database", "r1");
    expect(goesTo(await confirm.POST(press(link("confirm"))))).toBe(`303 ?u=r1&t=${emailToken("manage", "r1")}&confirmed=1`);
  });
  it("says so when nothing could be saved", async () => {
    readers.confirmReader.mockResolvedValue("failed");
    readers.stopReader.mockResolvedValue("failed");
    expect(goesTo(await confirm.POST(press(link("confirm"))))).toBe("303 ?error=save");
    expect(goesTo(await stop.POST(press(link("stop"))))).toBe("303 ?error=save");
  });
  it("says so when a list had no room for everything that was confirmed", async () => {
    readers.confirmReader.mockResolvedValue("full");
    expect(goesTo(await confirm.POST(press(link("confirm"))))).toBe(`303 ?u=r1&t=${emailToken("manage", "r1")}&confirmed=1&full=1`);
  });
  it("needs its own signature", async () => {
    expect(goesTo(await stop.POST(press(link("stop", emailToken("confirm", "r1")))))).toBe("303 ?error=link");
    expect(goesTo(await confirm.POST(press(link("confirm", "made-up"))))).toBe("303 ?error=link");
    expect(readers.stopReader).not.toHaveBeenCalled();
    expect(readers.confirmReader).not.toHaveBeenCalled();
  });
  it("calls an address we no longer hold stopped, and an old confirmation a link that didn't work", async () => {
    readers.confirmReader.mockResolvedValue("unknown");
    readers.stopReader.mockResolvedValue("unknown");
    expect(goesTo(await stop.POST(press(link("stop"))))).toBe("303 ?stopped=1");
    expect(goesTo(await confirm.POST(press(link("confirm"))))).toBe("303 ?error=link");
  });
});

describe("someone who pays for a plan", () => {
  it("is shown it after our stop button, and written to after a mail program's", async () => {
    after.pageAfterStop.mockResolvedValue("u=r1&t=x&stopped=1");
    expect(goesTo(await stop.POST(press(link("stop"))))).toBe("303 ?u=r1&t=x&stopped=1");
    expect(after.tellAfterOneClick).not.toHaveBeenCalled();
    await stop.POST(mailProgram(link("stop")));
    expect(after.tellAfterOneClick).toHaveBeenCalledWith("r1");
  });
  it("is told nothing when the emails haven't stopped", async () => {
    readers.stopReader.mockResolvedValue("failed");
    await stop.POST(mailProgram(link("stop")));
    expect(goesTo(await stop.POST(press(link("stop"))))).toBe("303 ?error=save");
    expect(after.pageAfterStop).not.toHaveBeenCalled();
    expect(after.tellAfterOneClick).not.toHaveBeenCalled();
  });
});

describe("a mail program's own stop button", () => {
  it("is answered without being sent elsewhere", async () => {
    const res = await stop.POST(mailProgram(link("stop")));
    expect(res.status).toBe(200);
    expect(readers.stopReader).toHaveBeenCalledWith("the database", "r1");
  });
  it("is told when it didn't work, so it can try again or say so", async () => {
    expect((await stop.POST(mailProgram(link("stop", "made-up")))).status).toBe(404);
    readers.stopReader.mockResolvedValue("failed");
    expect((await stop.POST(mailProgram(link("stop")))).status).toBe(503);
  });
});
