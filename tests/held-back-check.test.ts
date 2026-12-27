import postgres from "postgres";
import { describe, expect, it } from "vitest";
import { heldFrom, numberedEntries, unmatchedEntries } from "@/lib/held-back";
import { checkHeldBack } from "../scripts/held-back-check";

// Made-up councils, wards and people.
const held = heldFrom([
  { council: "testshire", ward: "mill-hill", days: ["2026-05-07", "2022-05-05"] },
  { council: "testshire", ward: "river-side", days: [] },
  { council: "testshire", ward: "mill-hill", days: ["2025-10-16"] },
  { council: "otherton", ward: null, days: null },
]);

describe("the setting's entries, numbered", () => {
  it("numbers each by its line, blank lines counted", () => {
    expect(numberedEntries("testshire\n\ntestshire/mill-hill/2026-05-07: Ann Archer").map((e) => e.n)).toEqual([1, 3]);
  });

  it("gives an entry that can't be read by its number, and nothing of its words", () => {
    expect(() => numberedEntries("testshire\ntestshire/mill-hill: Ann Archer")).toThrow(/entry 2 can't be read/);
    try {
      numberedEntries("testshire\ntestshire/mill-hill: Ann Archer");
    } catch (e) {
      expect(String(e)).not.toMatch(/Ann Archer|mill-hill/);
    }
  });
});

describe("entries that match nothing held", () => {
  it("passes a council, a ward and a day that are held, the day of an earlier vote or a by-election included", () => {
    const entries = numberedEntries("testshire;otherton;testshire/mill-hill;testshire/river-side;testshire/mill-hill/2026-05-07;testshire/mill-hill/2022-05-05;testshire/mill-hill/2025-10-16: Ann Archer");
    expect(unmatchedEntries(entries, held)).toEqual([]);
  });

  it("gives the number of a council, a ward or a day that isn't held", () => {
    const entries = numberedEntries("nowhereshire\ntestshire/mill-hil\ntestshire/mill-hill/2026-05-08\ntestshire/river-side/2026-05-07: Ann Archer\ntestshire/mill-hill");
    expect(unmatchedEntries(entries, held)).toEqual([1, 2, 3, 4]);
  });
});

describe("the check before the build", () => {
  const lines = () => {
    const said: string[] = [];
    return { said, log: (l: string) => said.push(l) };
  };

  it("passes with the setting empty, and without a database says it hasn't checked", async () => {
    expect(await checkHeldBack({}, () => {})).toBe(true);
    const { said, log } = lines();
    expect(await checkHeldBack({ RESULTS_HELD_BACK: "testshire/mill-hill" }, log)).toBe(true);
    expect(said).toEqual(["RESULTS_HELD_BACK: 1 entry not checked: no database on this build."]);
  });

  it("stops on an entry that can't be read", async () => {
    const { said, log } = lines();
    expect(await checkHeldBack({ RESULTS_HELD_BACK: "testshire/2026-05-07" }, log)).toBe(false);
    expect(said.join("\n")).not.toMatch(/testshire/);
  });

  it("stops on a database it can't read, and prints nothing of the entries or the error", async () => {
    const { said, log } = lines();
    expect(await checkHeldBack({ RESULTS_HELD_BACK: "testshire/mill-hill: Ann Archer", DATABASE_URL: "postgres://nobody:secret@127.0.0.1:1/none" }, log)).toBe(false);
    expect(said.join("\n")).not.toMatch(/testshire|Ann Archer|secret|127\.0\.0\.1/);
  });
});

// Runs where a test database is given (TEST_DATABASE_URL), as on a machine of our own.
const url = process.env.TEST_DATABASE_URL;
describe.skipIf(!url)("the check against a database", () => {
  it("reads every ward and day held, and gives only the numbers of entries that match none", async () => {
    const admin = postgres(url!, { max: 1, onnotice: () => {} });
    await admin`drop database if exists held_back_check`;
    await admin`create database held_back_check`;
    const at = new URL(url!);
    at.pathname = "/held_back_check";
    const sql = postgres(at.toString(), { max: 1, onnotice: () => {} });
    await sql`create table pipeline_state (key text primary key, value jsonb not null)`;
    const put = (key: string, value: unknown) => sql`insert into pipeline_state values (${key}, ${sql.json(value as postgres.JSONValue)})`;
    await put("ward-results:testshire", { wards: [{ ward: "mill-hill", date: "2026-05-07" }], newWards: ["river-side"], earlier: { "mill-hill": [{ date: "2024-05-02" }] } });
    await put("past-results:testshire", { wards: { "mill-hill": [{ date: "2018-05-03" }] }, elections: [] });
    await put("ward-by-elections", { days: { "2025-10-16": { results: [{ council: "otherton", ward: "low-end", date: "2025-10-16" }] } } });
    await sql.end();
    const { said, log } = (() => {
      const s: string[] = [];
      return { said: s, log: (l: string) => s.push(l) };
    })();
    const good = "testshire\ntestshire/mill-hill/2026-05-07: Ann Archer\ntestshire/mill-hill/2024-05-02\ntestshire/mill-hill/2018-05-03\ntestshire/river-side\notherton/low-end/2025-10-16";
    expect(await checkHeldBack({ RESULTS_HELD_BACK: good, DATABASE_URL: at.toString() }, log)).toBe(true);
    expect(await checkHeldBack({ RESULTS_HELD_BACK: `${good}\ntestshire/mill-hill/2026-05-08: Bill Baker\nnowhereshire`, DATABASE_URL: at.toString() }, log)).toBe(false);
    expect(said.at(-1)).toMatch(/^RESULTS_HELD_BACK: entries 7, 8 match no council/);
    expect(said.join("\n")).not.toMatch(/testshire|otherton|Ann Archer|Bill Baker|mill-hill/);
    await admin`drop database held_back_check`;
    await admin.end();
  });
});
