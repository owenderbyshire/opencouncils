import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));

type Answers = { site?: () => Response; stop?: () => Response };
const signUps = (saves: boolean, sends: boolean) => () => Response.json({ revalidated: [], signUps: { saves, sends } });
const asked: { url: string; init: RequestInit }[] = [];

/** The check, with the website answering as given. An answer left out is a website that can't be reached. */
async function problems({ site, stop }: Answers) {
  vi.resetModules();
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    asked.push({ url, init });
    const answer = url.endsWith("/api/revalidate") ? site : stop;
    if (!answer) throw new TypeError("fetch failed");
    return answer();
  });
  return (await import("./alerts-ready")).alertsProblems();
}

const well = { site: signUps(true, true), stop: () => new Response("Stopped.") };

beforeEach(() => {
  asked.length = 0;
  for (const [k, v] of Object.entries({ SITE_URL: "https://www.example.test", REVALIDATE_SECRET: "made-up", RESEND_API_KEY: "made-up", EMAIL_TOKEN_SECRET: "" })) vi.stubEnv(k, v);
});
afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

describe("whether the email alerts would work", () => {
  it("is a yes when the site saves, sends and takes a mail program's stop", async () => {
    expect(await problems(well)).toEqual([]);
    expect(asked[0]).toMatchObject({ url: "https://www.example.test/api/revalidate", init: { headers: { authorization: "Bearer made-up" }, body: '{"tags":[],"signUps":true}' } });
    expect(asked[1].url).toMatch(/^https:\/\/www\.example\.test\/api\/email\/stop\?u=nightly-check&t=[\w-]{43}&lang=en$/);
    expect(asked[1].init).toMatchObject({ method: "POST", redirect: "manual" });
    expect(String(asked[1].init.body)).toBe("List-Unsubscribe=One-Click");
  });

  it("names what is missing on the website", async () => {
    expect(await problems({ ...well, site: signUps(false, true) })).toEqual([expect.stringContaining("can't save a sign-up")]);
    expect(await problems({ ...well, site: signUps(true, false) })).toEqual([expect.stringContaining("website has no email settings")]);
    // A site not yet carrying this change answers without a word on sign-ups.
    expect(await problems({ ...well, site: () => Response.json({ revalidated: [] }) })).toEqual([expect.stringContaining("didn't say")]);
  });

  it("names what is missing here", async () => {
    vi.stubEnv("RESEND_API_KEY", "");
    expect(await problems(well)).toEqual([expect.stringContaining("this job has no email settings")]);
    vi.stubEnv("SITE_URL", "");
    expect(await problems(well)).toEqual([expect.stringContaining("SITE_URL")]);
  });

  it("says when the site sells what this job wouldn't send", async () => {
    const selling = (monitors: boolean, briefings: boolean) => () => Response.json({ revalidated: [], signUps: { saves: true, sends: true }, sells: { monitors, briefings } });
    vi.stubEnv("MONITORS_PAID", "");
    vi.stubEnv("BRIEFINGS_PAID", "");
    expect(await problems({ ...well, site: selling(true, true) })).toEqual([expect.stringContaining("MONITORS_PAID"), expect.stringContaining("BRIEFINGS_PAID")]);
    expect(await problems({ ...well, site: selling(false, false) })).toEqual([]);
    vi.stubEnv("MONITORS_PAID", "1");
    vi.stubEnv("BRIEFINGS_PAID", "1");
    expect(await problems({ ...well, site: selling(true, true) })).toEqual([]);
  });

  it.each([
    [404, "doesn't accept links signed by this job"],
    [308, "sent on to another address"],
    [503, "gets an error (503)"],
  ])("tells what a stop button answered with %i means", async (status, said) => {
    expect(await problems({ ...well, stop: () => new Response(null, { status }) })).toEqual([expect.stringContaining(said)]);
  });

  it("asks twice before it says the site doesn't answer", async () => {
    expect(await problems({})).toEqual([expect.stringContaining("no answer"), expect.stringContaining("gets no answer")]);
    expect(asked).toHaveLength(4);
  });
});
