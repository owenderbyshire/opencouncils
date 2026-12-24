import { describe, expect, it } from "vitest";
import { committeeName, placeOnCommittee, welshCommitteeName } from "./committees";

describe("committee names", () => {
  it("gives Full Council and other standard committees their Welsh names", () => {
    expect(welshCommitteeName("Council")).toBe("Cyngor llawn");
    expect(welshCommitteeName("County Council")).toBe("Cyngor llawn");
    expect(welshCommitteeName("Full Council")).toBe("Cyngor llawn");
    expect(welshCommitteeName("Annual Council")).toBe("Cyfarfod blynyddol y Cyngor");
    expect(welshCommitteeName("Cabinet")).toBe("Cabinet");
    expect(welshCommitteeName("Planning Committee")).toBe("Pwyllgor Cynllunio");
    expect(welshCommitteeName("Governance & Audit Committee")).toBe("Pwyllgor Llywodraethu ac Archwilio");
  });
  it("leaves council-specific names in English", () => {
    expect(welshCommitteeName("Economy & Culture Scrutiny Committee")).toBeNull();
    expect(welshCommitteeName("Planning, Taxi Licensing and Rights of Way Committee")).toBeNull();
    expect(committeeName("cy", "Economy & Culture Scrutiny Committee", null)).toEqual({ text: "Economy & Culture Scrutiny Committee", lang: "en" });
  });
  it("prefers the council's own Welsh name, and leaves English pages alone", () => {
    expect(committeeName("cy", "Council", "Cyngor Sir")).toEqual({ text: "Cyngor Sir" });
    expect(committeeName("cy", "Council", null)).toEqual({ text: "Cyngor llawn" });
    expect(committeeName("en", "Council", null)).toEqual({ text: "Council" });
  });
});

describe("placeOnCommittee", () => {
  const labels = { chair: "Chair", "vice-chair": "Vice-chair", member: "Member", substitute: "Substitute", observer: "Observer or co-opted member" };

  it("uses the site's word for an office, and says nothing of a plain member", () => {
    expect(placeOnCommittee("chair", "Convener", labels)).toEqual({ text: "Chair", own: false });
    expect(placeOnCommittee("substitute", "Standing Deputy", labels)).toEqual({ text: "Substitute", own: false });
    for (const plain of ["Committee Member", "Member", "Cabinet Member", "County Councillor", "", null]) expect(placeOnCommittee("member", plain, labels)).toBeNull();
  });

  it("gives the council's own word for anything else", () => {
    expect(placeOnCommittee("member", "Deputy  Mayor", labels)).toEqual({ text: "Deputy Mayor", own: true });
    expect(placeOnCommittee("member", "Cabinet Member for Housing", labels)).toEqual({ text: "Cabinet Member for Housing", own: true });
    expect(placeOnCommittee("observer", "Guest", labels)).toEqual({ text: "Guest", own: true });
    expect(placeOnCommittee("observer", null, labels)).toEqual({ text: "Observer or co-opted member", own: false });
  });
});
