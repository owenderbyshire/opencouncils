import { describe, expect, it } from "vitest";
import { leadOf, leadSubject } from "./composition";

const p = (partyId: string | null, seats: number, label = partyId ?? "Testshire First") => ({ label, partyId, seats });
const subject = (c: Parameters<typeof leadOf>[0]) => leadSubject(leadOf(c)!, "Independents and others");

describe("leadOf", () => {
  it("finds a majority, a largest party without one, and ties", () => {
    expect(leadOf({ seats: 10, parties: [p("lab", 6), p("con", 4)] })).toEqual({ partyId: "lab", group: null, seats: 6, majority: true });
    expect(leadOf({ seats: 10, parties: [p("lab", 5), p("con", 4), p(null, 1)] })).toEqual({ partyId: "lab", group: null, seats: 5, majority: false });
    expect(leadOf({ seats: 10, parties: [p("lab", 5), p("con", 5)] })).toBeNull();
    expect(leadOf({ seats: 0, parties: [] })).toBeNull();
  });

  it("counts each local group, and the independents, by itself", () => {
    // Six of ten between them, and neither has as many as the Conservatives.
    expect(leadOf({ seats: 10, parties: [p("ind", 3), p(null, 3), p("con", 4)] })).toEqual({ partyId: "con", group: null, seats: 4, majority: false });
    expect(leadOf({ seats: 10, parties: [p(null, 2, "Test Village"), p(null, 2), p("con", 4), p("ld", 2)] })?.partyId).toBe("con");
    expect(leadOf({ seats: 10, parties: [p("ind", 4), p("con", 4), p("lab", 2)] })).toBeNull();
  });

  it("names a local group that is ahead, and says when independents are", () => {
    expect(leadOf({ seats: 10, parties: [p(null, 6), p("ind", 4)] })).toEqual({ partyId: "other", group: "Testshire First", seats: 6, majority: true });
    expect(leadOf({ seats: 10, parties: [p("ind", 5), p("lab", 4)] })).toEqual({ partyId: "other", group: null, seats: 5, majority: false });
    expect(subject({ seats: 10, parties: [p(null, 6), p("ind", 4)] })).toEqual({ name: "Testshire First", plural: false });
    expect(subject({ seats: 10, parties: [p("ind", 5), p("lab", 4)] })).toEqual({ name: "Independents and others", plural: true });
    expect(subject({ seats: 10, parties: [p("con", 5), p("lab", 4)] })).toEqual({ name: "the Conservatives", plural: true });
  });

  it("gives an empty seat to nobody, and still counts it as a seat", () => {
    expect(leadOf({ seats: 10, parties: [p("lab", 5), p("con", 4), p(null, 1, "Vacant")] })).toEqual({ partyId: "lab", group: null, seats: 5, majority: false });
  });
});
