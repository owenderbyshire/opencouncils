import { describe, expect, it } from "vitest";
import { isWard } from "./whole-area";

describe("isWard", () => {
  it("knows ModernGov's word for no ward, and the whole area written as a mayor's ward", () => {
    // How councils wrote them in December 2026.
    for (const [slug, council] of [
      ["no-ward", "doncaster"],
      ["no-ward", "cornwall"],
      ["all", "watford"],
      ["citywide", "leicester"],
      ["all-wards-directly-elected-mayor-for-the-city-of-salford", "salford"],
      ["middlesbrough", "middlesbrough"],
      ["", "birmingham"],
      [null, "birmingham"],
    ] as const)
      expect(isWard(slug, council), `${council}: ${slug}`).toBe(false);
  });

  it("leaves real wards alone, one named after its council too", () => {
    for (const [slug, council] of [
      ["allerton", "bradford"],
      ["all-saints", "wolverhampton"],
      ["allens-cross", "birmingham"],
      ["mayors-green", "salford"],
      ["newtown-north", "powys"],
      ["maldon", "maldon"],
    ] as const)
      expect(isWard(slug, council), `${council}: ${slug}`).toBe(true);
  });
});
