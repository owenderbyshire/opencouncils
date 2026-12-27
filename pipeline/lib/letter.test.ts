import { afterEach, describe, expect, it, vi } from "vitest";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));

/** The addresses in an email come from its settings, which are read once. */
async function letters(site = "https://www.opencouncils.com/") {
  vi.resetModules();
  vi.stubEnv("SITE_URL", site);
  vi.stubEnv("EMAIL_TOKEN_SECRET", "made-up secret for tests, long enough");
  return import("./letter");
}

afterEach(() => vi.unstubAllEnvs());

const entry = (n: number, more = {}) => ({ key: `item:leeds:${n}:agenda`, order: n, label: `Label ${n}`, head: `Heading ${n}`, url: `https://www.opencouncils.com/leeds/meetings/${n}`, ...more });
const parts = (sections: object[], more = {}) => ({ subject: "Leeds", title: "Leeds City Council", under: "13 to 19 December", groups: [{ title: "Your subjects", sections }], ...more }) as never;

describe("an email", () => {
  it("says the same in plain text as in its designed copy", async () => {
    const { letter } = await letters();
    const m = letter("en", "r1", parts([{ title: "Housing", note: "A note", total: 1, entries: [entry(1, { body: ["Damp & mould <report>"] })] }], { quiet: "Nothing new this week: Parks." }));
    for (const said of ["Leeds City Council", "13 to 19 December", "Housing", "A note", "Label 1", "Heading 1", "https://www.opencouncils.com/leeds/meetings/1", "Nothing new this week: Parks.", "Change what you get", "Stop all emails"]) {
      expect(m.text).toContain(said);
      expect(m.html).toContain(said);
    }
    expect(m.text).toContain("Damp & mould <report>");
    expect(m.html).toContain("Damp &amp; mould &lt;report&gt;");
    expect(m.html).not.toContain("<report>");
  });

  it("labels what AI wrote, and explains it only when there is some", async () => {
    const { letter } = await letters();
    const plain = letter("en", "r1", parts([{ title: "Housing", total: 1, entries: [entry(1)] }]));
    const ai = letter("en", "r1", parts([{ title: "Housing", total: 2, entries: [entry(1), entry(2, { ai: true })] }]));
    expect(plain.text).not.toContain("AI");
    expect(ai.text).toContain("Label 1\n");
    expect(ai.text).toContain("Label 2 (AI summary)");
    expect(ai.text).toContain("can contain mistakes");
  });

  it("shows the word a reader watches for in bold, whatever is around it", async () => {
    const { letter } = await letters();
    const { jsPattern } = await import("./alerts");
    const found = (word: string, text: string) => letter("en", "r1", parts([{ title: word, total: 1, mark: jsPattern(word), entries: [entry(1, { body: [text] })] }])).html;
    expect(found("damp", "…<b>Damp</b> & mould, then dampness and damp…")).toMatch(/…&lt;b&gt;<strong[^>]*>Damp<\/strong>&lt;\/b&gt; &amp; mould, then dampness and <strong[^>]*>damp<\/strong>…/);
    expect(found("Queen's Road", "at Queen’s Road")).toMatch(/at <strong[^>]*>Queen’s Road<\/strong>/);
    expect(found("damp", "no such word")).not.toContain("<strong");
  });

  it("says how many more there are, with where to see them", async () => {
    const { letter } = await letters();
    const more = { url: "https://www.opencouncils.com/topics/housing", text: "See more on Housing" };
    const m = letter("en", "r1", parts([{ title: "Housing", total: 1240, more, entries: [entry(1), entry(2)] }]));
    expect(m.text).toContain("And 1,238 more.\nSee more on Housing: https://www.opencouncils.com/topics/housing");
    expect(letter("en", "r1", parts([{ title: "Housing", total: 2, more, entries: [entry(1), entry(2)] }])).text).not.toContain("more on");
  });

  it("stays short enough for Gmail to show whole, and counts as told only what it shows", async () => {
    const { letter } = await letters();
    const long = (s: number) => ({ title: `Subject ${s}`, total: 40, entries: Array.from({ length: 8 }, (_, n) => entry(s * 100 + n, { order: 8 - n, body: ["word ".repeat(80)] })) });
    const m = letter("en", "r1", parts(Array.from({ length: 30 }, (_, s) => long(s))));
    expect(Buffer.byteLength(m.html)).toBeLessThan(100_000);
    expect(m.html).toContain("Stop all emails");
    const told = m.shown.length / 30;
    expect(told).toBeGreaterThanOrEqual(1);
    expect(told).toBeLessThan(8);
    // The most important first: entry 0 of every subject is shown before entry 7 of any.
    expect(m.shown).toContain("item:leeds:0:agenda");
    expect(m.shown).not.toContain("item:leeds:7:agenda");
    expect(m.text).toContain(`And ${40 - told} more.`);
  });

  it("gives up lists of meetings before decisions when someone follows very many councils", async () => {
    const { letter } = await letters();
    const council = (n: number) => ({ title: `Council ${n}`, sections: [
      { title: "Decided", total: 3, entries: [entry(n, { body: ["word ".repeat(100)] })] },
      { title: "Coming up", lines: true, total: 5, entries: Array.from({ length: 5 }, (_, i) => entry(1000 + n * 10 + i)) },
    ] });
    const m = letter("en", "r1", { subject: "s", title: "t", under: "u", groups: Array.from({ length: 50 }, (_, n) => council(n)) });
    expect(Buffer.byteLength(m.html)).toBeLessThan(100_000);
    expect(m.shown).toHaveLength(50);
    expect(m.text).toContain("COUNCIL 49\n\nDecided\n\nLabel 49");
    expect(m.text).toContain("Coming up\n\n5 in the next fortnight.");
  });

  it("puts what more there is to say of a coming meeting under its name", async () => {
    const { letter } = await letters();
    const m = letter("en", "r1", parts([{ title: "Coming up", lines: true, total: 2, entries: [entry(1), entry(2, { body: ["Budget meeting"] })] }]));
    expect(m.text).toContain("Label 1: Heading 1\nhttps");
    expect(m.text).toContain("Label 2: Heading 2\nBudget meeting\nhttps");
    expect(m.html).toMatch(/Heading 2<\/a><span[^>]*>Budget meeting<\/span><\/td>/);
  });

  it("links straight to the site's own address, so a mail program's stop button isn't sent on", async () => {
    const { letter, page } = await letters();
    expect(page("en", "/leeds")).toBe("https://www.opencouncils.com/leeds");
    const m = letter("en", "r1", parts([{ title: "Housing", total: 1, entries: [entry(1)] }]));
    expect(m.unsubscribe).toMatch(/^https:\/\/www\.opencouncils\.com\/api\/email\/stop\?u=r1&t=[\w-]{43}&lang=en$/);
    expect(m.html).not.toContain("https://opencouncils.com");
  });
});
