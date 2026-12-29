import { describe, expect, it } from "vitest";
import type { CouncilBriefContent, CouncilBriefSource } from "./council-brief";
import { councilOverview, withoutReorganisation } from "./reorg-claims";
import { BRIEF_SECTIONS, type BriefPoint, type TopicBriefContent } from "./topic-brief";

const WRITTEN = "2026-12-28";
const source = (id: string, kind: CouncilBriefSource["kind"], date: string | null = null): CouncilBriefSource => ({ id, kind, title: id, url: null, meetingId: null, date });
const SOURCES = [source("f1", "fact", WRITTEN), source("r1", "record", "2026-11-19"), source("u1", "upcoming", "2027-01-07"), source("w1", "web"), source("w2", "web")];
const point = (en: string, ...sources: string[]): BriefPoint => ({ en, cy: en, sources });
const overview = (summary: BriefPoint | null, ...watch: BriefPoint[]): CouncilBriefContent => ({ summary, priorities: [], recent: [], watch, sources: SOURCES, recordsFrom: "2026-09-29" });
/** What is left of one point at Preston, whose page has a line on reorganisation. */
const kept = (en: string, ...sources: string[]) => councilOverview("preston", overview(null, point(en, ...sources)), WRITTEN).watch.length === 1;

describe("what an overview says is to become of its council", () => {
  it("goes, whether decided, proposed or paused", () => {
    expect(kept("The government has decided on a four unitary proposal, and the council will cease in name.", "w1")).toBe(false);
    expect(kept("Reorganisation is due to bring it together with two councils from April 2028.", "w1", "r1")).toBe(false);
    expect(kept("The council's own page says reorganisation in the county is paused.", "w1")).toBe(false);
    expect(kept("The council expects a deficit before it enters a new Unitary Authority.", "w1")).toBe(false);
    expect(kept("The councils are due to be replaced in 2029.", "w1")).toBe(false);
    expect(kept("The council may be merged with its neighbours.", "w1")).toBe(false);
    expect(kept("The council will merge with two others.", "w1")).toBe(false);
    expect(kept("Elections to the shadow authority are due in May.", "w1")).toBe(false);
  });

  it("goes even when the council's own record says it", () => {
    expect(kept("On 19 November Cabinet agreed to plan for three new councils.", "r1")).toBe(false);
    expect(kept("On 19 November Cabinet set up a fund for local government reorganisation in April 2028.", "r1")).toBe(false);
  });

  it("isn't what the council did about it at its meetings", () => {
    expect(kept("On 19 November Full Council asked for the full cost of Local Government Reorganisation to date.", "r1")).toBe(true);
    expect(kept("On 7 January 2027 Full Council is due to agree its answer on local government reorganisation.", "u1")).toBe(true);
  });

  it("isn't what the council is already, or another kind of reorganisation", () => {
    expect(kept("It is a unitary council, so it runs every council service in the area.", "w1")).toBe(true);
    expect(kept("The plan covers school reorganisation and a reorganisation of waste rounds from 2028.", "w1")).toBe(true);
    expect(kept("Cabinet agreed a new council tax scheme, new council homes and a new council plan for 2027 to 2031.", "w1")).toBe(true);
    expect(kept("The council's leisure centre will be replaced, and the council will be asked to merge two funds.", "w1")).toBe(true);
  });

  it("goes with its whole point, and with the sources only it cited", () => {
    const budget = point("The council expects a gap of £4 million next year.", "w2");
    const out = councilOverview("preston", overview(null, point("Council tax is set to rise. Separately, the council will cease to exist.", "w1", "r1"), budget), WRITTEN);
    expect(out.watch).toEqual([budget]);
    expect(out.sources.map((s) => s.id)).toEqual(["w2"]);
  });

  it("leaves a summary with who runs the council, resting on our own count", () => {
    const first = "Labour is the largest group, with 23 of the 48 seats.";
    const out = councilOverview("preston", overview(point(`${first} The council says it will cease in name under local government reorganisation. It has five priorities.`, "f1", "w1")), WRITTEN);
    expect(out.summary).toEqual(point(first, "f1"));
    expect(councilOverview("preston", overview(point("Two new councils will take over from this one.", "w1")), WRITTEN).summary).toBeNull();
  });

  it("is left alone where the page has no line on reorganisation, and where nothing is said", () => {
    const says = overview(null, point("The council will cease to exist under local government reorganisation.", "w1"));
    expect(councilOverview("gateshead", says, WRITTEN)).toBe(says);
    const quiet = overview(point("Labour is the largest group, with 23 of the 48 seats.", "f1"), point("The budget is due in February 2027.", "u1"));
    expect(councilOverview("preston", quiet, WRITTEN)).toBe(quiet);
  });
});

describe("a topic's overview", () => {
  it("leaves the plans to the page on reorganisation, and keeps what a council said about its own work", () => {
    const own = point("Local government reorganisation affects planning for capital schemes, according to one council's scrutiny committee.", "r1");
    const c: TopicBriefContent = {
      summary: null,
      happening: [],
      issues: [own],
      policy: [point("In July 2026 the government decided on new councils for nine areas of England.", "w1")],
      sources: [{ id: "r1", kind: "record", title: "r1", url: null, councilId: "preston", meetingId: 1, date: "2026-11-19" }, { id: "w1", kind: "web", title: "w1", url: null, councilId: null, meetingId: null, date: null }],
      recordsFrom: "2026-11-15",
    };
    const out = withoutReorganisation(c, BRIEF_SECTIONS, "2026-12");
    expect(out.issues).toEqual([own]);
    expect(out.policy).toEqual([]);
    expect(out.sources.map((s) => s.id)).toEqual(["r1"]);
  });
});
