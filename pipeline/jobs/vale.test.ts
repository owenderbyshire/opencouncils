import { describe, expect, it } from "vitest";
import { valeId, valePaperId } from "./vale";

describe("the IDs of the Vale's papers", () => {
  const meeting = { url: "https://www.valeofglamorgan.gov.uk/agendas/cabinet/2026/26-11-19.aspx", date: "2026-11-19" };

  it("come from the address alone for a meeting's own papers and for those with no date in their address", () => {
    for (const url of ["https://www.valeofglamorgan.gov.uk/Documents/Cabinet/2026/26-11-19/Budget.pdf", "https://www.valeofglamorgan.gov.uk/Documents/Constitution/Section-4.pdf"])
      expect(valePaperId(url, meeting)).toBe(valeId(url));
  });

  it("keep a paper at both of the meetings that link it", () => {
    const url = "https://www.valeofglamorgan.gov.uk/Documents/Scrutiny-Place/2026/26-11-17/Local-Plan.pdf";
    const scrutiny = { url: "https://www.valeofglamorgan.gov.uk/agendas/Scrutiny-Place/2026/26-11-17.aspx", date: "2026-11-17" };
    expect(valePaperId(url, scrutiny)).toBe(valeId(url));
    expect(valePaperId(url, meeting)).not.toBe(valeId(url));
    expect(valePaperId(url, meeting)).toBe(valePaperId(url, { ...meeting }));
  });
});
