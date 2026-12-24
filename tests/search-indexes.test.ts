/**
 * A search finds title matches through two indexes on an expression. Postgres uses such an index only where a query
 * writes the expression the same way. Written differently the search still answers, but reads the whole table to do it.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(join(__dirname, "..", path), "utf8");

describe("the title indexes a search uses", () => {
  it.each(["TITLE_STEMS", "TITLE_WORDS"])("%s is written as its index is", (name) => {
    const written = read("src/data/search.ts").match(new RegExp(`const ${name} = sql\`(.+)\`;`))?.[1].replaceAll("i.", "");
    expect(written).toMatch(/^to_tsvector\(/);
    expect(read("src/db/schema.ts")).toContain(`sql\`${written}\``);
    expect(read("drizzle/0026_search_titles.sql")).toContain(`(${written})`);
  });
});
