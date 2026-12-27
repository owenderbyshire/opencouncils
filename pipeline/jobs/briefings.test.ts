import { describe, expect, it, vi } from "vitest";
import { assemble, checkPoint } from "./briefings";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));

const src = (id: string, text: string) => ({ id, kind: "record" as const, title: id, url: null, date: "2026-10-01", council: "cardiff", text });
const sources = [src("r1", "cabinet meeting, 2026-10-01: Budget. Agreed savings of £4.2m."), src("u1", "on the agenda of a council meeting, 2026-12-10: Council tax"), src("r2", "scrutiny meeting: Libraries review.")];
const byId = new Map(sources.map((s) => [s.id, s]));
const base = { kind: "council" as const, subject: "Cardiff Council", question: null, from: "2026-09-01", to: "2026-11-30", until: "2027-01-25" };

describe("briefing checks", () => {
  it("keeps a point whose figures appear in a record it cites", () => {
    expect(checkPoint({ text: "The Cabinet agreed savings of £4.2m.", sources: ["r1", "r1"] }, byId)).toEqual({ text: "The Cabinet agreed savings of £4.2m.", sources: ["r1"] });
  });
  it("keeps a point about a meeting early in a month", () => {
    expect(checkPoint({ text: "On 1 October the Cabinet agreed savings of £4.2m.", sources: ["r1"] }, byId)).not.toBeNull();
  });
  it("drops invented figures, unknown records and em dashes", () => {
    expect(checkPoint({ text: "The Cabinet agreed savings of £5m.", sources: ["r1"] }, byId)).toBeNull();
    expect(checkPoint({ text: "The Cabinet agreed savings this autumn.", sources: ["x9"] }, byId)).toBeNull();
    expect(checkPoint({ text: "The Cabinet agreed savings — a lot.", sources: ["r1"] }, byId)).toBeNull();
  });
  it("lists only the records still cited, in the order first cited", () => {
    const c = assemble(
      base,
      {
        summary: { text: "The council is setting council tax in December.", sources: ["u1"] },
        decided: [{ text: "The Cabinet agreed savings of £4.2m in October.", sources: ["r1"] }, { text: "An invented point about 99 libraries.", sources: ["r2"] }],
        coming: [],
        answer: [{ text: "This should be left out as no question was asked.", sources: ["r2"] }],
      },
      sources,
    );
    expect(c?.decided).toHaveLength(1);
    expect(c?.answer).toEqual([]);
    expect(c?.sources.map((s) => s.id)).toEqual(["u1", "r1"]);
    expect(c?.sources[0]).not.toHaveProperty("text");
  });
  it("drops a point that leans on one it has dropped", () => {
    const c = assemble(
      base,
      {
        summary: { text: "The council is setting council tax in December.", sources: ["u1"] },
        decided: [{ text: "An invented point about 99 libraries.", sources: ["r2"] }, { text: "The same meeting reviewed libraries.", sources: ["r2"] }, { text: "The Cabinet agreed savings of £4.2m.", sources: ["r1"] }],
        coming: [],
        answer: [],
      },
      sources,
    );
    expect(c?.decided.map((p) => p.text)).toEqual(["The Cabinet agreed savings of £4.2m."]);
  });
  it("gives nothing when no decided or coming point survives", () => {
    expect(assemble(base, { summary: { text: "A summary that stands alone here.", sources: ["r1"] }, decided: [], coming: [], answer: [] }, sources)).toBeNull();
  });
});
