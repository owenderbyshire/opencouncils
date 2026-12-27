/** The meetings sites settled by hand (data/curated/records-sites.ts), held to the register and to the list of councils we read. */
import { describe, expect, it } from "vitest";
import { isOwnAddress } from "../../pipeline/jobs/census";
import { CLEAR_NO } from "../../pipeline/lib/refusal";
import { CURRENT_COUNCILS, RECORD_COUNCILS, councilConfig, platformOf, registerEntry } from "./councils";
import { CLOSED_WEBSITES, RECORDS_SITES } from "./records-sites";

/** Their addresses go by a name the register doesn't have: the supplier's short one, or a domain of their own beside their website's. */
const OTHER_NAMES = ["babergh", "barnsley", "central-bedfordshire", "mid-suffolk", "derry-city-and-strabane", "kingston-upon-hull"];

const sites = Object.entries(RECORDS_SITES);
const read = new Set(RECORD_COUNCILS.map((c) => c.id));

describe("meetings sites settled by hand", () => {
  it("names councils there are today, each once", () => {
    const current = new Set(CURRENT_COUNCILS.map((c) => c.id));
    const ids = [...Object.keys(RECORDS_SITES), ...Object.keys(CLOSED_WEBSITES)];
    expect(ids.filter((id) => !current.has(id))).toEqual([]);
    expect(ids.filter((id, i) => ids.indexOf(id) !== i)).toEqual([]);
  });

  it("reads each one that answers, and none that said no or stayed silent", () => {
    for (const [id, s] of sites) expect([id, read.has(id)]).toEqual([id, s.answer === "open" && s.system !== "other"]);
    for (const id of Object.keys(CLOSED_WEBSITES)) expect([id, read.has(id)]).toEqual([id, false]);
    for (const answer of Object.values(CLOSED_WEBSITES)) expect(CLEAR_NO.has(answer)).toBe(true);
  });

  it("goes before what the census wrote", () => {
    expect(councilConfig("barnsley")).toMatchObject({ system: "moderngov", moderngovBase: "https://barnsleymbc.moderngov.co.uk", active: true });
    expect(councilConfig("luton")).toMatchObject({ system: "cmis", moderngovBase: null, recordsUrl: "https://democracy.luton.gov.uk/cmis5public", active: true });
    expect(councilConfig("leeds")).toMatchObject({ system: "none", recordsUrl: "https://democracy.leeds.gov.uk", active: false });
    expect(platformOf("west-northamptonshire")?.website).toBe("https://www.westnorthants.gov.uk");
  });

  it("gives the roots of sites, each clearly the council's own but for six checked by hand", () => {
    for (const [id, s] of sites) expect([id, s.url]).toEqual([id, expect.stringMatching(/^https:\/\/[a-z0-9.-]+(?:\/[A-Za-z0-9_-]+)*\/?$/)]);
    const other = sites.filter(([id, s]) => !isOwnAddress(s.url, platformOf(id)?.website ?? null, registerEntry(id)!)).map(([id]) => id);
    expect(other).toEqual(OTHER_NAMES);
  });
});

