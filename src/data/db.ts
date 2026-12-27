import "server-only";
import { sql, type SQL } from "drizzle-orm";
import { cacheLife } from "next/cache";
import { getDb } from "@/db";

export { getDb };

/**
 * Runs a raw SQL query and returns typed rows. Use `::int`, `::float8` and
 * `::text` casts in the SQL so counts, numerics and dates arrive as plain
 * numbers and strings (postgres.js returns bigint and numeric as strings and
 * dates as Date objects otherwise).
 */
export async function rows<T>(query: SQL): Promise<T[]> {
  const result = await getDb().execute(query);
  return Array.from(result as unknown as T[]);
}

export async function one<T>(query: SQL): Promise<T | null> {
  const r = await rows<T>(query);
  return r[0] ?? null;
}

/**
 * For a part that a page can do without: `await rows(...).catch(leftOut([]))`, inside "use cache". The page opens
 * without it and looks again within a minute. Kept as long as any other answer, one short fault would stand as "we
 * hold nothing" until the next nightly refresh, on the page and in the open data. The log gets the fault's code alone,
 * because a question to the database can hold what a reader typed.
 */
export function leftOut<N>(nothing: N): (error: unknown) => N {
  return (error) => {
    cacheLife("minutes");
    const e = error as { code?: string; cause?: { code?: string } } | null;
    console.error("A read failed, so its part was left out:", e?.cause?.code ?? e?.code ?? "no code given");
    return nothing;
  };
}

export { sql };

export const PAGE_SIZE = 30;

export function offsetFor(page: number, size = PAGE_SIZE) {
  return Math.max(0, (Math.max(1, Math.floor(page)) - 1) * size);
}
