import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { councilMatcher } from "../lib/council-names";
import { councilPages, pageCouncil, parseCouncilNames, parseFigures } from "./ombudsman";

const page = (name: string) => readFileSync(new URL(`../fixtures/ombudsman-${name}.html`, import.meta.url), "utf8");
const said = (s: string) => `<h1>City of London</h1><p>Between 1 April 2025 to 31 March 2026, we dealt with ${s}</p>`;

describe("the ombudsman's page about a council", () => {
  it("reads a county's figures", () => {
    expect(pageCouncil(page("hants"))).toBe("Hampshire County Council");
    expect(parseFigures(page("hants"))).toEqual({
      from: "2025-04-01",
      to: "2026-03-31",
      dealtWith: 224,
      notForUs: 75,
      closed: 105,
      investigated: 44,
      upheld: 37,
      similarUpheld: 89,
      followedUp: { cases: 33, done: 33 },
    });
  });

  it("reads a district with a single investigation", () => {
    expect(parseFigures(page("adur"))).toMatchObject({ dealtWith: 17, notForUs: 8, closed: 8, investigated: 1, upheld: 1, similarUpheld: 74 });
  });

  it("reads a council with none investigated", () => {
    expect(parseFigures(said("5 complaints. Of these, 3 were not for us or not ready for us to investigate. We assessed and closed 2 complaints. We investigated 0 complaints."))).toMatchObject({ dealtWith: 5, investigated: 0, upheld: 0, similarUpheld: null, followedUp: null });
  });

  it("uses no figures that do not add up, or that leave out how many were upheld", () => {
    expect(parseFigures(said("9 complaints. Of these, 3 were not for us or not ready for us to investigate. We assessed and closed 2 complaints. We investigated 0 complaints."))).toBeNull();
    expect(parseFigures(said("9 complaints. Of these, 3 were not for us or not ready for us to investigate. We assessed and closed 2 complaints. We investigated 4 complaints."))).toBeNull();
    expect(parseFigures("<h1>Page not found</h1>")).toBeNull();
  });

  it("lists the councils and where their pages are", () => {
    expect(parseCouncilNames('var councils = { types: [ { Name: "Non County Councils", TableId: "x", Councils: [\n"Adur District Council",\n"Camden"\n] }, { Name: "County Councils", Councils: ["Kent County Council"] } ] };')).toEqual(["Adur District Council", "Camden", "Kent County Council"]);
    expect(councilPages("King's Lynn & West Norfolk Council", false)).toEqual(["https://www.lgo.org.uk/your-councils-performance/king-s-lynn-west-norfolk-council/statistics"]);
    expect(councilPages("Camden", true)[0]).toBe("https://www.lgo.org.uk/your-councils-performance/london-borough-of-camden/statistics");
    expect(councilPages("City of London", true)).toEqual(["https://www.lgo.org.uk/your-councils-performance/city-of-london/statistics"]);
  });
});

it("matches a name written with an apostrophe to the register's", () => {
  expect(councilMatcher()("King's Lynn & West Norfolk Council")?.id).toBe("kings-lynn-and-west-norfolk");
});
