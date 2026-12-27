/**
 * For tests: a database that writes down what it is sent and refuses a save unless the transaction said it writes, as
 * the sites' own login does. `answers` gives the rows for a query, each as an array in the order of its columns.
 */
import { drizzle } from "drizzle-orm/postgres-js";
import type { Db } from "./client";
import * as schema from "./schema";

export function siteLogin(answers: (query: string) => unknown[] = () => []) {
  const sent: { query: string; params: unknown[] }[] = [];
  const client = (writes: { on: boolean }) => ({
    options: { parsers: {}, serializers: {} },
    unsafe: (query: string, params: unknown[] = []) => {
      sent.push({ query, params });
      if (query === "set transaction read write") writes.on = true;
      const refused = /^(insert|update|delete)/i.test(query) && !writes.on;
      const answer = () =>
        refused ? Promise.reject(new Error(`cannot execute ${query.split(" ")[0]!.toUpperCase()} in a read-only transaction`)) : Promise.resolve(answers(query));
      return { values: answer, then: (ok: (v: unknown) => unknown, no: (e: unknown) => unknown) => answer().then(ok, no) };
    },
    begin: (work: (c: unknown) => Promise<unknown>) => work(client({ on: false })),
  });
  return { sent, db: drizzle(client({ on: false }) as never, { schema }) as unknown as Db };
}
