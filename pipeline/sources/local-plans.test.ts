import { describe, expect, it } from "vitest";
import { plansByAuthority } from "./local-plans";

const AUTHORITIES = "entity,end-date,statistical-geography\n1,,E07000001\n2,2023-03-31,E07000002\n3,,E07000003";
const HEAD = "organisation-entity,name,adopted-date,period-end-date,documentation-url,end-date\n";

describe("plansByAuthority", () => {
  it("puts adopted plans newest first, and leaves out a draft that has since been adopted", () => {
    const got = plansByAuthority(`${HEAD}1,Core Strategy,2011-03-01,2026-01-01,,\n1,Local Plan,2023-03-06,2033-01-01,https://example.gov.uk/plan,\n1,Draft Local Plan 2016,,2033-01-01,,`, AUTHORITIES).get("E07000001")!;
    expect(got.adopted.map((p) => p.name)).toEqual(["Local Plan", "Core Strategy"]);
    expect(got.adopted[0]).toEqual({ name: "Local Plan", adopted: "2023-03-06", until: 2033, url: "https://example.gov.uk/plan" });
    expect(got.coming).toBeNull();
  });
  it("lists a plan once when it is there under two names, and keeps different plans of one day", () => {
    const got = plansByAuthority(`${HEAD}1,London Borough of Example Local Plan 2019,2019-01-16,2034-01-01,,\n1,Example Local Plan,2019-01-16,,,\n1,Example Local Plan Part 2: Sites,2019-01-16,,,`, AUTHORITIES).get("E07000001")!;
    expect(got.adopted.map((p) => p.name)).toEqual(["Example Local Plan", "Example Local Plan Part 2: Sites"]);
  });
  it("shows a new plan that runs further ahead, and leaves out councils that no longer exist", () => {
    const got = plansByAuthority(`${HEAD}3,Local Plan,2019-02-01,2030-01-01,,\n3,New Local Plan,,2042-01-01,javascript:x,\n2,Old Plan,2010-01-01,2026-01-01,,`, AUTHORITIES);
    expect(got.get("E07000003")!.coming).toEqual({ name: "New Local Plan", adopted: null, until: 2042, url: null });
    expect(got.has("E07000002")).toBe(false);
  });
});
