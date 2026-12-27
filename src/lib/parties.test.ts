import { describe, expect, it } from "vitest";
import { atStart, partyName, partySubject, tidyParty } from "./parties";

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

  it("keeps a local group's own name, and speaks of its people as many", () => {
    expect(line(null, "Aspire")).toBe("Aspire has a majority");
    expect(line(null, "The People's Independent Party")).toBe("The People's Independent Party has a majority");
    expect(line(null, "Rother Association of Independent Councillors")).toBe("Rother Association of Independent Councillors has a majority");
    // "Ashfield Independents has a majority" until 25 December 2026.
    expect(line(null, "Ashfield Independents")).toBe("Ashfield Independents have a majority");
    expect(line(null, "Residents Associations of Epsom and Ewell")).toBe("Residents Associations of Epsom and Ewell have a majority");
    expect(line(null, "Residents for Uttlesford")).toBe("Residents for Uttlesford have a majority");
  });
});

describe("partyName", () => {
  it("gives a group's name in the page's language where a council gives both", () => {
    for (const [label, en, cy] of [
      ["Grŵp Annibynnol Cyntaf Conwy/Conwy First Independent Group", "Conwy First Independent Group", "Grŵp Annibynnol Cyntaf Conwy"],
      ["Gwynedd yn Gyntaf / Gwynedd First", "Gwynedd First", "Gwynedd yn Gyntaf"],
      ["Heb ei Alinio / Non-aligned", "Non-aligned", "Heb ei Alinio"],
      ["Plaid Cymru, Green Party, Common Ground / Plaid Cymru, Plaid Werdd, Tir Cyffredin", "Plaid Cymru, Green Party, Common Ground", "Plaid Cymru, Plaid Werdd, Tir Cyffredin"],
    ]) {
      expect(partyName("en", null, label)).toBe(en);
      expect(partyName("cy", null, label)).toBe(cy);
    }
  });

  it("leaves any other name as the council writes it", () => {
    for (const label of ["Aspire", "No Group / Unaffiliated", "Plaid Cymru a’r Blaid Werdd", "Brighton & Hove Independents"]) expect(partyName("en", null, label)).toBe(label);
    expect(partyName("en", null, null)).toBe("No party recorded");
  });
});

describe("tidyParty", () => {
  it("takes off brackets around the whole name, and a full stop after it", () => {
    expect(tidyParty(" (Restore Britain) ")).toBe("Restore Britain");
    expect(tidyParty("(Conservative - unaligned)")).toBe("Conservative - unaligned");
    expect(tidyParty("Independent.")).toBe("Independent");
    expect(tidyParty("Community Campaign (Hart)")).toBe("Community Campaign (Hart)");
    expect(tidyParty("(A) or (B)")).toBe("(A) or (B)");
  });
});
