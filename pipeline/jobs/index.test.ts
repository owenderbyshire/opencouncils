import { getTableColumns } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it } from "vitest";
import { searchItems } from "../../src/db/schema";
import { rowsToCheck } from "./index";

describe("the search index", () => {
  // The job writes only the rows that differ, so a column it never compared would never be brought up to date.
  it("looks at every column it keeps", () => {
    const { sql } = new PgDialect().sqlToQuery(rowsToCheck("cardiff", { since: new Date(0), wordForWord: false, every: false }));
    const columns = Object.values(getTableColumns(searchItems)).map((c) => c.name);
    expect(columns.length).toBeGreaterThan(12);
    // The database works out `tsv` from the others.
    expect(columns.filter((name) => name !== "tsv" && !sql.includes(`h.${name}`))).toEqual([]);
  });
});
