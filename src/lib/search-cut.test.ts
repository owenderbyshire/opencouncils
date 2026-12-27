import { drizzle } from "drizzle-orm/postgres-js";
import { sql } from "drizzle-orm";
import postgres from "postgres";
import { afterAll, describe, expect, it } from "vitest";
import { cutLine } from "./search-cut";

const url = process.env.TEST_DATABASE_URL;

describe.skipIf(!url)("a search result's line, cut from a longer text", () => {
  const client = postgres(url ?? "", { max: 1, onnotice: () => {} });
  const db = drizzle(client);
  afterAll(() => client.end());

  /** The line for a text, as the search asks for it. */
  const line = async (text: string, words: string) => {
    const options = 'StartSel=[[, StopSel=]], MaxWords=12, MinWords=5, ShortWord=2, MaxFragments=1';
    const t = sql`${text}::text`;
    const [row] = await db.execute<{ line: string }>(sql`select ${cutLine(t, sql`ts_headline('english', ${t}, websearch_to_tsquery('english', ${words}), ${options})`)} as line`);
    return row.line;
  };
  const LONG = "The committee considered a report of the director that sought approval for a new 20mph limit in the town centre. It asked for the figures again in the spring, and agreed to wait for them.";

  it("says at both ends where words are left out", async () => {
    const said = await line(LONG, "20mph");
    expect(said).toMatch(/^…\u00a0.*\[\[20mph\]\].*\u00a0…$/);
    expect(LONG).toContain(said.replace(/^…\s|\s…$|\[\[|\]\]/g, ""));
  });

  it("adds nothing where the text starts, or where it ends", async () => {
    expect(await line(LONG, "committee")).toMatch(/^The \[\[committee\]\].*\u00a0…$/);
    expect(await line(LONG, "wait")).toMatch(/^…\u00a0.*\[\[wait\]\] for them\.$/);
  });

  it("gives a short text whole, with its full stop", async () => {
    expect(await line("The new 20mph limit was approved.\n", "20mph")).toBe("The new [[20mph]] limit was approved.");
    expect(await line("Approved the 20mph limit", "20mph")).toBe("Approved the [[20mph]] limit");
  });

  it("puts back a word or two that Postgres drops at either end", async () => {
    expect(await line("A new 20mph limit was put to us", "20mph")).toBe("A new [[20mph]] limit was put to us");
  });

  it("gives the cut as it is where the text holds what Postgres leaves out", async () => {
    expect(await line("A <b>new</b> 20mph limit", "20mph")).not.toContain("…");
  });
});
