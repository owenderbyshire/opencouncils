/** Councillors and wards found by name. Everybody here is made up, at real councils so that each has its pages. */
import type { ReactNode } from "react";
import { beforeAll, describe, expect, it, vi } from "vitest";
import FindPage from "@/app/[lang]/find/page";
import { NamedPages } from "@/components/named-pages";
import { findNamed } from "@/data/names";
import * as schema from "@/db/schema";
import { nights } from "../pipeline/lib/nights.fixture";

const site = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
vi.mock("next/root-params", () => ({ lang: async () => "en" }));
vi.mock("@/db", () => ({ getDb: () => site.db }));
vi.mock("@/data/postcode", async (real) => ({ ...(await real<typeof import("@/data/postcode")>()), lookupPostcodeUk: async () => ({ ok: false, reason: "notFound" }) }));

/** Council, ward, names. A name can hold what councils write around one. */
const PEOPLE: Array<[string, string | null, string[]]> = [
  ["kent", "exampleton", ["Councillor Ann Example", "Siân O'Sample"]],
  ["sheffield", "sample-green", ["Example, Ann", "Mr Ben Test-Case OBE", "Vacancy", "Cara Example (Deceased)"]],
  ["bolton", "exampleton", ["Dev Green", "Élodie Example"]],
  ["watford", "all", ["Elected Mayor Eve Madeup"]],
  ["bedford", null, ["Mayor Ivy Notional (Deceased) MBE"]],
];

const html = async (el: Promise<ReactNode> | ReactNode) => {
  const { prerender } = await import("react-dom/static");
  return new Response((await prerender(await el)).prelude).text();
};
/** What a page says, line by line. */
const words = async (el: Promise<ReactNode> | ReactNode) => {
  const page = await html(el);
  return page.replace(/<script[^]*?<\/script>|<!--[^]*?-->/g, "").replace(/<\/(p|li|dt|dd|h1|h2|label)>/g, "\n").replace(/<[^>]+>/g, "").replaceAll("&#x27;", "'").replaceAll("&amp;", "&").split("\n").map((s) => s.trim()).filter(Boolean);
};

describe.skipIf(!process.env.TEST_DATABASE_URL)("councillors and wards by name", () => {
  const night = nights("names_test");
  beforeAll(async () => {
    const db = night.db();
    site.db = db;
    await db.insert(schema.wards).values([
      { councilId: "kent", slug: "exampleton", nameEn: "Exampleton" },
      { councilId: "sheffield", slug: "sample-green", nameEn: "Sample Green" },
      { councilId: "bolton", slug: "exampleton", nameEn: "Exampleton" },
      { councilId: "watford", slug: "all", nameEn: "All Exampleton" },
      // Adur and Worthing share a site, so each holds the other's wards. Nobody serves for this one in Worthing.
      { councilId: "adur", slug: "south-exampleton", nameEn: "South Exampleton" },
      { councilId: "worthing", slug: "south-exampleton", nameEn: "South Exampleton" },
    ]);
    const all = [...PEOPLE, ["adur", "south-exampleton", ["Finn Sample"]] as (typeof PEOPLE)[number]];
    await db.insert(schema.councillors).values(
      all.flatMap(([councilId, wardSlug, names], c) => names.map((name, i) => ({ councilId, id: 10 * c + i + 1, name, wardSlug, partyId: "lab", partyLabel: "Labour", current: true }))),
    );
    await db.insert(schema.councillors).values({ councilId: "kent", id: 99, name: "Gus Example", wardSlug: "exampleton", partyId: "lab", current: false });
  });
  const found = async (typed: string, council?: string) => {
    const r = (await findNamed(typed, council))!;
    return [...r.councillors.map((p) => `${p.name}, ${p.wardEn ?? (p.mayor ? "mayor" : "no ward")}, ${p.councilId}`), ...r.wards.map((w) => `${w.nameEn}, ${w.councilId}`)];
  };

  it("are those serving now, however the council or the reader writes the name", async () => {
    expect(await found("ann example")).toEqual(["Ann Example, Exampleton, kent", "Ann Example, Sample Green, sheffield"]);
    expect(await found("Cllr Ann Example Sheffield")).toEqual(["Ann Example, Sample Green, sheffield"]);
    expect(await found("example")).toEqual(["Ann Example, Exampleton, kent", "Ann Example, Sample Green, sheffield", "Élodie Example, Exampleton, bolton"]);
    expect(await found("sian osample")).toEqual(["Siân O'Sample, Exampleton, kent"]);
    expect(await found("elodie")).toEqual(["Élodie Example, Exampleton, bolton"]);
    expect(await found("test-case")).toEqual(["Mr Ben Test-Case OBE, Sample Green, sheffield"]);
    expect(await found("eve madeup")).toEqual(["Eve Madeup, mayor, watford"]);
    expect(await found("Mayor Madeup")).toEqual(["Eve Madeup, mayor, watford"]);
    for (const nobody of ["vacancy", "cara", "gus", "ivy notional", "housing", "a"]) expect(await found(nobody), nobody).toEqual([]);
  });

  it("have the ward called exactly that first, once, and none that isn't a ward", async () => {
    expect(await found("exampleton")).toEqual(["Exampleton, bolton", "Exampleton, kent", "South Exampleton, adur"]);
    expect(await found("exampleton", "kent")).toEqual(["Exampleton, kent"]);
    expect(await found("green")).toEqual(["Dev Green, Exampleton, bolton", "Sample Green, sheffield"]);
  });

  it("stand above what a search finds, with where each one is", async () => {
    expect(await words(NamedPages({ locale: "en", q: "exampleton" }))).toEqual(["Go to a page", "Wards", "Exampleton (Bolton)", "Exampleton (Kent)", "South Exampleton (Adur)"]);
    expect(await words(NamedPages({ locale: "en", q: "leeds" }))).toEqual(["Go to a page", "Councils", "Leeds City Council"]);
    expect(await words(NamedPages({ locale: "en", q: "housing" }))).toEqual(["Go to a page", "Topics", "Housing"]);
    expect(await words(NamedPages({ locale: "en", q: "eve madeup" }))).toEqual(["Go to a page", "Councillors", "Eve Madeup (Elected mayor, Watford)"]);
    expect(await words(NamedPages({ locale: "en", q: "potholes" }))).toEqual([]);
  });

  const find = (typed: { name?: string; postcode?: string; council?: string }) => FindPage({ params: Promise.resolve({ lang: "en" }), searchParams: Promise.resolve(typed) });
  /** What the page says under its two forms. */
  const under = async (typed: Parameters<typeof find>[0]) => (await words(find(typed))).join("\n").split("by name\n")[1].replace(/^Find\n?/, "").split("\n");

  it("are listed on the page that finds councillors, with party, ward and council", async () => {
    expect(await under({ name: "ann example" })).toEqual([
      "With the name “ann example”: 2 councillors.",
      "Councillors",
      "Ann ExampleLabour, Exampleton, Kent",
      "Ann ExampleLabour, Sample Green, Sheffield",
    ]);
    expect(await under({ name: "exampleton", council: "kent" })).toEqual(["With the name “exampleton” in Kent: 1 ward. Look in every council.", "Wards", "ExampletonKent"]);
    expect(await under({ name: "nobodyatall" })).toEqual(["We hold no council, councillor or ward with the name “nobodyatall”. We don't have every council's councillors: see the councils we do."]);
    expect(await under({ name: "the" })).toEqual(["Type a surname, a full name, or the name of a council or a ward."]);
  });

  it("are found from either box, and so are councils and postcodes", async () => {
    for (const typed of [{ name: "newcastle" }, { postcode: "newcastle" }])
      expect(await under(typed)).toEqual(["With the name “newcastle”: 2 councils.", "Councils", "Newcastle City Council", "Newcastle-under-Lyme Borough Council"]);
    for (const typed of [{ postcode: "zz1 1zz" }, { name: "zz1 1zz" }]) expect(await under(typed)).toEqual(["We couldn't find that postcode. Check it and try again."]);
  });

  it("are said not to have been looked for when they couldn't be read, whether or not a council has the name", async () => {
    const [db, log] = [site.db, vi.spyOn(console, "error").mockImplementation(() => {})];
    site.db = { execute: () => Promise.reject(Object.assign(new Error("made up"), { code: "57014" })) };
    try {
      expect(await under({ name: "ann example" })).toEqual(["We couldn't look that name up just now. Try again in a moment."]);
      expect(await under({ name: "leeds" })).toEqual(["With the name “leeds”: 1 council.", "We couldn't look for councillors and wards just now. Try again in a moment.", "Councils", "Leeds City Council"]);
      expect(log.mock.calls).toEqual([["Names couldn't be read:", "57014"], ["Names couldn't be read:", "57014"]]);
    } finally {
      site.db = db;
      log.mockRestore();
    }
  });

  it("make no link of what a reader typed", async () => {
    for (const name of ["[prize](https://example.org)", "[prize](https://example.org) ann example"]) {
      const page = await html(find({ name }));
      expect(page).toContain("[prize](https://example.org)");
      expect(page).not.toContain('href="https://example.org');
    }
  });

  it("are counted, not named, where too many have a word", async () => {
    const db = night.db();
    await db.insert(schema.councillors).values(Array.from({ length: 6 }, (_, i) => ({ councilId: "bury", id: 500 + i, name: `${"ABCDEF"[i]} Commonname`, wardSlug: null, partyId: "con", current: true })));
    expect(await words(NamedPages({ locale: "en", q: "commonname" }))).toEqual(["Go to a page", "Councillors", "See the 6 with this name"]);
  });
});
