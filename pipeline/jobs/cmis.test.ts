import { describe, expect, it } from "vitest";
import { listedTwice, setUpAgain, wrongWards } from "./cmis";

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

describe("listedTwice", () => {
  const person = (id: number, name: string, ward: string | null, read = true) => ({ id, name, ward, read });

  it("finds one person under two numbers, and keeps the entry with a ward", () => {
    expect([...listedTwice([person(1, "Ann Example", "Example Quay"), person(2, "Ann example", null), person(3, "Bob Example", null)])]).toEqual([[2, 1]]);
  });

  it("keeps two people who share a name, and anyone whose page could not be read", () => {
    expect(listedTwice([person(1, "Ann Example", "Example Quay"), person(2, "Ann Example", "Example North")]).size).toBe(0);
    expect(listedTwice([person(1, "Ann Example", "Example Quay"), person(2, "Ann Example", null, false)]).size).toBe(0);
    expect(listedTwice([person(1, "Ann Example", "Example Quay"), person(2, "Ann Example", "Example North"), person(3, "Ann Example", null)]).size).toBe(0);
  });
});

describe("setUpAgain", () => {
  const committee = (id: number, name: string, first: string, last: string) => ({ id, name, first, last });

  it("finds last year's committees beside this year's", () => {
    const list = [committee(137, "Cabinet", "2025-06-18", "2026-04-22"), committee(148, "Cabinet", "2026-06-17", "2027-03-10"), committee(121, "cabinet ", "2024-06-19", "2025-04-16"), committee(149, "Audit Committee", "2026-07-21", "2027-04-14")];
    expect([...setUpAgain(list)].sort()).toEqual([121, 137]);
  });

  it("leaves two of one name that meet side by side", () => {
    expect(setUpAgain([committee(1, "Appeals Panel", "2026-01-10", "2026-09-01"), committee(2, "Appeals Panel", "2026-05-01", "2027-01-10")]).size).toBe(0);
    expect(setUpAgain([committee(1, "Appeals Panel", "2026-01-10", "2026-05-01"), committee(2, "Appeals Panel", "2026-05-01", "2027-01-10")]).size).toBe(0);
  });
});
