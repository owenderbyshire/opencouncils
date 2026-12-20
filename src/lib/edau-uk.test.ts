import { describe, expect, it } from "vitest";
import { edauUkArea } from "./edau-uk";

describe("edauUkArea", () => {
  it("gives every council but a county or a combined authority its page", () => {
    expect(edauUkArea("cornwall", "unitary")).toBe("https://edau.uk/area/cornwall");
    expect(edauUkArea("adur", "district")).toBe("https://edau.uk/area/adur");
    expect(edauUkArea("kent", "county")).toBeNull();
    expect(edauUkArea("tees-valley", "combined")).toBeNull();
  });
});
