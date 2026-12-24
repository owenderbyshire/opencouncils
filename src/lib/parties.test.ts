import { describe, expect, it } from "vitest";
import { atStart, partyName, partySubject } from "./parties";

const line = (id: string | null, label: string | null = null) => {
  const s = partySubject(id, label);
  return `${atStart(s.name)} ${s.plural ? "have" : "has"} a majority`;
};

describe("partySubject", () => {
  it("names a party the way a sentence does", () => {
    // The council pages said "Conservative has a majority" until 24 December 2026.
    expect(line("con")).toBe("The Conservatives have a majority");
    expect(line("ld")).toBe("The Liberal Democrats have a majority");
    expect(line("green")).toBe("The Green Party has a majority");
    expect(line("lab")).toBe("Labour has a majority");
    expect(line("reform")).toBe("Reform UK has a majority");
    expect(line("snp")).toBe("The SNP has a majority");
    expect(line("pc")).toBe("Plaid Cymru has a majority");
    expect(line("ind")).toBe("Independent councillors have a majority");
  });

  it("keeps a local group's own name", () => {
    expect(line(null, "Residents for Uttlesford")).toBe("Residents for Uttlesford has a majority");
    expect(partyName("en", null, "Aspire")).toBe("Aspire");
  });
});
