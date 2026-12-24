import { describe, expect, it } from "vitest";
import { wrongWards } from "./cmis";

// The places and addresses below are made up: this repository is public.
const LISTED = ["example-quay", "example-quay-north", "bishop-s-example", "ward-1-example"];
const held = (...names: string[]) => names.map((name) => ({ slug: name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), name }));

describe("wrongWards", () => {
  it("finds the wards with an address in their name, and the ward each one is", () => {
    const wrong = wrongWards(held("Example Quay Address: 1 Made Up Street, AB1 2CD", "Example Quay North Address: 2 Made Up Street", "Bishop's Example someone@council.example"), LISTED);
    expect([...wrong.values()]).toEqual(["example-quay", "example-quay-north", "bishop-s-example"]);
  });

  it("finds a name that ends with the first word of a label", () => {
    expect([...wrongWards(held("Example Quay North Work", "Bishop's Example Home"), LISTED)]).toEqual([
      ["example-quay-north-work", "example-quay-north"],
      ["bishop-s-example-home", "bishop-s-example"],
    ]);
  });

  it("leaves the council's own wards alone, and a former one with a proper name", () => {
    expect(wrongWards(held("Example Quay", "Example Quay North", "Ward 1 - Example", "Old Example", "Example Quay South"), LISTED).size).toBe(0);
  });

  it("says when no right ward can be told", () => {
    expect([...wrongWards(held("Old Example Address: 3 Made Up Street"), LISTED).values()]).toEqual([null]);
  });
});
