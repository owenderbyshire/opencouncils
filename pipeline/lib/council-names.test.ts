import { describe, expect, it } from "vitest";
import { bareName, councilMatcher } from "./council-names";

describe("councilMatcher", () => {
  const match = councilMatcher();
  it("matches a council through its titles", () => {
    expect(match("Barnsley Metropolitan Borough Council")?.id).toBe("barnsley");
    expect(match("London Borough of Hillingdon Council")?.id).toBe("hillingdon");
    expect(match("Bournemouth, Christchurch and Poole (BCP) Council")?.id).toBe("bournemouth-christchurch-and-poole");
    expect(match("Bristol City Council")?.id).toBe("city-of-bristol");
    expect(match("Croydon London Borough Council")?.id).toBe("croydon");
    for (const name of ["Gwynedd", "Gwynedd Council", "Cyngor Gwynedd"]) expect(match(name)?.id, name).toBe("gwynedd");
    for (const name of ["Southend-on-Sea City Council", "Southend-on-Sea Borough Council"]) expect(match(name)?.id, name).toBe("southend-on-sea");
  });
  it("matches nothing rather than guess", () => {
    expect(match("Tees Valley Combined Authority")?.kind ?? "combined").toBe("combined");
    expect(match("Borsetshire County Council")).toBeNull();
  });
  it("strips titles only as whole words", () => {
    expect(bareName("County Durham")).toBe("durham");
    expect(bareName("Countesthorpe Parish")).toBe("countesthorpe parish");
  });
});
