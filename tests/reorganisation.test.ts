/** The areas being reorganised (data/curated/reorganisation.json) are written by hand: these hold them to the register and to themselves. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import dots from "@data/curated/england-dots.json";
import { registerEntry } from "@data/curated/councils";
import { going, REORG, REORG_AREAS, reorgAreaOf, successorsOf, tally } from "@/lib/reorganisation";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));

const undecided = REORG_AREAS.filter((a) => a.stage !== "confirmed");

describe("the areas being reorganised", () => {
  it("are 21, with no council in two of them", () => {
    expect(REORG_AREAS).toHaveLength(21);
    expect(new Set(REORG_AREAS.map((a) => a.id)).size).toBe(21);
    const all = REORG_AREAS.flatMap((a) => a.councils);
    expect(new Set(all).size).toBe(all.length);
  });

  it("name only councils there now, with one county council and all its districts", () => {
    for (const a of REORG_AREAS) {
      const entries = a.councils.map((id) => registerEntry(id));
      expect(entries.every((c) => c?.current && c.nation === "England"), a.area).toBe(true);
      expect(entries.filter((c) => c!.kind === "county").map((c) => c!.id), a.area).toEqual([a.county]);
    }
    const inAreas = new Set(REORG_AREAS.flatMap((a) => a.councils));
    const twoLayers = Object.keys(dots.dots).filter((id) => ["county", "district"].includes(registerEntry(id)!.kind));
    expect(twoLayers.filter((id) => !inAreas.has(id))).toEqual([]);
  });

  it("have a dot on the map for every council", () => {
    expect(REORG_AREAS.flatMap((a) => a.councils).filter((id) => !(id in dots.dots))).toEqual([]);
  });

  it("give every council that would go a successor, and say which part goes where when it is split", () => {
    for (const a of REORG_AREAS.filter((x) => x.new.length)) {
      const covers = a.new.flatMap((n) => n.covers);
      expect(new Set(covers.map((c) => c.id)), a.area).toEqual(new Set(going(a).filter((id) => id !== a.county)));
      for (const c of covers) {
        const split = covers.filter((x) => x.id === c.id).length > 1;
        expect(Boolean(c.part), `${a.area}: ${c.id}`).toBe(split);
      }
    }
  });

  it("have dates in order, none later than the last announcement they were checked against", () => {
    for (const a of undecided) {
      if (a.stage === "proposed") {
        expect(a.new.length, a.area).toBeGreaterThan(0);
        expect(a.announced! <= REORG.lastAnnouncement && a.announced! < a.views!.by, a.area).toBe(true);
      } else {
        expect(a.new, a.area).toEqual([]);
        if (a.earlier) expect(a.earlier.decided < a.earlier.withdrawn && a.earlier.withdrawn <= REORG.lastAnnouncement, a.area).toBe(true);
      }
      expect([...a.sources.map((s) => s.url), ...(a.views ? [a.views.url] : [])].every((u) => u.startsWith("https://")), a.area).toBe(true);
    }
  });

  it("count the councils that go, not those left as they are", () => {
    const hampshire = REORG_AREAS.find((a) => a.id === "hampshire")!;
    expect(hampshire.councils).toHaveLength(15);
    expect(tally([hampshire])).toEqual({ now: 14, then: 4 });
  });
});

describe("the line on a council's page", () => {
  const line = async (councilId: string) => {
    const { ReorgLine } = await import("@/components/reorg-line");
    return renderToStaticMarkup(createElement(ReorgLine, { locale: "en", councilId })).replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'");
  };

  it("says what replaces it, when, and how settled that is", async () => {
    expect(await line("woking")).toMatch(/^West Surrey Council will replace this council on 1 April 2027\./);
    expect(await line("lewes")).toMatch(/^The government proposes to replace this council with 2 new councils, East Sussex Council and Brighton and Hove Council, in April 2029\. It has not made a final decision\./);
    // The new council can have the old one's name.
    expect(await line("brighton-and-hove")).toContain("replace this council with a new Brighton and Hove Council in April 2029.");
    expect(await line("gloucestershire")).toContain("replace this council with a new Gloucestershire Council in April 2029.");
    expect(await line("harlow")).toContain("a single council for West Essex");
    expect(await line("essex")).toContain("5 new councils");
    expect(await line("isle-of-wight")).toMatch(/would leave this council as it is\./);
    expect(await line("medway")).toMatch(/^The government is reviewing which councils should serve Kent and Medway\./);
  });

  it("is not there where nothing is planned", async () => {
    expect(reorgAreaOf("sheffield")).toBeNull();
    expect(await line("sheffield")).toBe("");
    expect(await line("cardiff")).toBe("");
  });

  it("gives a county council every new council in its area", () => {
    const surrey = reorgAreaOf("surrey")!;
    expect(successorsOf(surrey, "surrey").map((n) => n.id)).toEqual(["east-surrey", "west-surrey"]);
  });
});
