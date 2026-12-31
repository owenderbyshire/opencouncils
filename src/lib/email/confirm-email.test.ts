import { describe, expect, it, vi } from "vitest";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));

const { confirmEmail } = await import("./confirm-email");
const choices = { councils: ["oldham"], topics: ["housing"], keywords: ["a made-up phrase"], instant: true };

describe("the email that asks someone to confirm", () => {
  it("lists what was asked for, and never the words that were typed", () => {
    const { text, html } = confirmEmail("en", "r1", choices, false);
    expect(text).toContain("- Oldham\n- Housing\n- Words to watch for: 1\n- Alerts on the day we find a match\n");
    for (const s of [text, html]) expect(s).not.toContain("made-up phrase");
  });

  it("asks for our address to be added to their contacts, and says nothing of junk or spam", () => {
    const { text, html } = confirmEmail("en", "r1", choices, false);
    for (const s of [text, html]) {
      expect(s).toContain("add alerts@opencouncils.com to your contacts");
      expect(s).not.toMatch(/junk|spam/i);
    }
  });

  it("says when same-day alerts need a council monitor", () => {
    expect(confirmEmail("en", "r1", choices, true).text).toContain("- Alerts on the day we find a match, while you have a council monitor\n");
  });
});
