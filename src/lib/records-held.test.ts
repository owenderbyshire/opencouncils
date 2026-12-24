import { describe, expect, it, vi } from "vitest";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));

import { ukMessages } from "@/i18n/messages/uk";
import { countHeld, heldWords, type RecordsHeld } from "./records-held";

const say = (...held: RecordsHeld[]) => heldWords(ukMessages.en.index.held, countHeld(held), String);
const many = (n: number, held: RecordsHeld) => Array.from({ length: n }, () => held);

describe("heldWords", () => {
  it("counts the councils whose records we hold, and those whose decisions we can read", () => {
    expect(say(...many(203, "decisions"), ...many(15, "meetings"), ...many(164, "none"))).toBe(
      "218 have their meetings and councillors here, read from each council's own site. We can read what was decided at 203 of them. The other 164 have a page of basic facts.",
    );
  });

  it("says it once where every council held has its decisions too", () => {
    expect(say(...many(16, "decisions"), ...many(6, "none"))).toBe(
      "16 have their meetings, decisions and councillors here, read from each council's own site. The other 6 have a page of basic facts.",
    );
    expect(say("decisions", "decisions")).toBe("Each has its meetings, decisions and councillors here, read from the council's own site.");
  });

  it("speaks of one council as one", () => {
    expect(say("decisions", ...many(10, "none"))).toBe("One has its meetings, decisions and councillors here, read from its own site. The other 10 have a page of basic facts.");
    expect(say("decisions")).toBe("Its meetings, decisions and councillors are here, read from its own site.");
    expect(say("none")).toBe("It has a page of basic facts. We hold no meetings or decisions for it yet.");
    expect(say("decisions", "meetings")).toBe("Each has its meetings and councillors here, read from the council's own site. We can read what was decided at one of them.");
    expect(say("meetings", "meetings", "none")).toBe(
      "2 have their meetings and councillors here, read from each council's own site. We can't read what was decided yet. The other has a page of basic facts.",
    );
  });

  it("promises nothing where nothing is held", () => {
    expect(say("none", "none")).toBe("Each has a page of basic facts. We hold no meetings or decisions for them yet.");
  });
});
