/**
 * Two kinds of question are answered through an index on an expression: a search's title matches, and the agenda items that
 * name a councillor. Postgres uses such an index only where a query writes the expression the same way. Written differently
 * the page still answers, but reads the whole table to do it, or every agenda the council has.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const read = (path: string) => readFileSync(join(__dirname, "..", path), "utf8");

describe("the indexes on the words of a text", () => {
  it.each([
    ["TITLE_STEMS", "src/data/search.ts", "drizzle/0026_search_titles.sql"],
    ["TITLE_WORDS", "src/data/search.ts", "drizzle/0026_search_titles.sql"],
    ["ITEM_WORDS", "src/data/council.ts", "drizzle/0029_names_in_agendas.sql"],
  ])("%s is written as its index is", (name, query, migration) => {
    const written = read(query).match(new RegExp(`const ${name} = sql\`(.+)\`;`))?.[1].replace(/\b[ai]\./g, "");
    expect(written).toMatch(/^to_tsvector\(/);
    expect(read("src/db/schema.ts")).toContain(`sql\`${written}\``);
    expect(read(migration)).toContain(`(${written})`);
  });
});
