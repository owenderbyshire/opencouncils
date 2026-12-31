/**
 * The open list of planning applications holds only what we read from councils' own registers. UK PlanIt doesn't give out
 * its whole collection, and most rows that came from it don't say so in the row, so the list goes by council.
 */
import type { SQL } from "drizzle-orm";
import { PgDialect } from "drizzle-orm/pg-core";
import { describe, expect, it, vi } from "vitest";
import { apiPlanning } from "@/data/open-data";
import { GUIDE_COUNCILS } from "@/lib/planning-guide";

const asked = vi.hoisted(() => [] as SQL[]);
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
vi.mock("@/data/db", async () => {
  const { sql } = await import("drizzle-orm");
  const rows = async (query: SQL) => (asked.push(query), []);
  return { sql, rows, one: async (query: SQL) => (await rows(query))[0] ?? null, offsetFor: () => 0 };
});

describe("the open list of planning applications", () => {
  it("asks for the councils whose own registers we read, whichever council a reader names", async () => {
    const list = await apiPlanning("wiltshire", null, 1);
    const queries = asked.map((query) => new PgDialect().sqlToQuery(query));
    expect(queries).toHaveLength(3);
    for (const { sql, params } of queries) {
      expect(sql).toMatch(/where p\.planit_link is null and p\.authority in \((\$\d+(, )?)+\)/);
      expect(params).toEqual(expect.arrayContaining([...GUIDE_COUNCILS]));
    }
    // Those who read `type` find a certificate where it always was.
    expect(queries[0].sql).toContain("case p.app_type when 'Certificate' then 'Other' else p.app_type end as \"type\"");
    // A reader's own choice narrows that list and never adds to it.
    expect(queries[0].sql).toContain("and p.authority = $");
    expect(list.coverage).toEqual({ note: expect.stringContaining("UK PlanIt"), held: [] });
  });
});
