import { drizzle } from "drizzle-orm/postgres-js";
import postgres from "postgres";
import * as schema from "./schema";

export type Db = ReturnType<typeof createDb>["db"];

/**
 * Creates a Drizzle client. The web app uses a small pool (serverless-friendly);
 * the pipeline asks for a larger one. `prepare: false` keeps it compatible with
 * transaction-mode poolers such as Neon's or PgBouncer.
 */
export function createDb(url: string, opts: { max?: number; idleTimeout?: number; /** The part of the database that a table's bare name means. */ schema?: string } = {}) {
  const client = postgres(url, {
    max: opts.max ?? 5,
    idle_timeout: opts.idleTimeout ?? 20,
    connect_timeout: 15,
    prepare: false,
    // As an option, on every connection it opens: the database's host drops a bare search_path without a word (31 December 2026).
    ...(opts.schema ? { connection: { options: `-c search_path=${opts.schema}` } } : {}),
    onnotice: () => {},
  });
  const db = drizzle(client, { schema, casing: undefined });
  return { db, client };
}
