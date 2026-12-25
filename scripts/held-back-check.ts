/**
 * Before the site is built, checks each entry of RESULTS_HELD_BACK (src/lib/held-back.ts) against the results held,
 * and stops the build on an entry that matches no council, ward or day. Such an entry would change nothing on the
 * pages or in the lists, so a name in it would stay up without anyone seeing.
 *
 *   pnpm exec tsx scripts/held-back-check.ts        (scripts/vercel-build.mjs runs it before next build)
 *
 * Each entry says that someone objected, and this repository's logs are public, so nothing of one is ever printed,
 * logged or sent to the database. The results are read with queries that carry no value from the setting, and matched
 * here. Messages give an entry's number and nothing else, and an error from the database is never printed, because it
 * could carry the query.
 *
 * It does nothing with the setting empty, or without a database (a local build, which then says so). A database that
 * can't be read stops the build: try the build again.
 */
import postgres from "postgres";
import { heldFrom, numberedEntries, unmatchedEntries } from "../src/lib/held-back";

const SAY = "RESULTS_HELD_BACK";

/**
 * Every ward and the days of its results: the last ordinary result and the earlier ones kept with it, the wards with
 * none yet, earlier results from the archive, and every by-election. No parameters.
 */
const HELD_SQL = `
  select split_part(s.key, ':', 2) as council, w->>'ward' as ward,
    array[w->>'date'] || array(select e->>'date' from jsonb_array_elements(coalesce(s.value->'earlier'->(w->>'ward'), '[]'::jsonb)) e) as days
  from pipeline_state s, jsonb_array_elements(coalesce(s.value->'wards', '[]'::jsonb)) w
  where s.key like 'ward-results:%'
  union all
  select split_part(s.key, ':', 2), n, '{}'::text[]
  from pipeline_state s, jsonb_array_elements_text(coalesce(s.value->'newWards', '[]'::jsonb)) n
  where s.key like 'ward-results:%'
  union all
  select split_part(s.key, ':', 2), x.ward, array(select e->>'date' from jsonb_array_elements(x.results) e)
  from pipeline_state s, jsonb_each(s.value->'wards') as x(ward, results)
  where s.key like 'past-results:%' and jsonb_typeof(s.value->'wards') = 'object' and jsonb_typeof(x.results) = 'array'
  union all
  select r->>'council', r->>'ward', array[r->>'date']
  from pipeline_state s, jsonb_each(coalesce(s.value->'days', '{}'::jsonb)) as d(day, held), jsonb_array_elements(coalesce(d.held->'results', '[]'::jsonb)) r
  where s.key = 'ward-by-elections'`;

const databaseUrl = (env: Record<string, string | undefined>) =>
  env.DATABASE_URL_DIRECT || env.DATABASE_URL_UNPOOLED || env.STORAGE_DATABASE_URL_UNPOOLED || env.DATABASE_URL || env.STORAGE_DATABASE_URL;

export async function checkHeldBack(env: Record<string, string | undefined>, log: (line: string) => void): Promise<boolean> {
  let entries: ReturnType<typeof numberedEntries>;
  try {
    entries = numberedEntries(env[SAY]);
  } catch (e) {
    // Its message gives the entry's number only.
    log(e instanceof Error ? e.message : `${SAY}: an entry can't be read.`);
    return false;
  }
  if (!entries.length) return true;
  const url = databaseUrl(env);
  if (!url) {
    log(`${SAY}: ${entries.length} ${entries.length === 1 ? "entry" : "entries"} not checked: no database on this build.`);
    return true;
  }
  const client = postgres(url, { max: 1, onnotice: () => {} });
  let rows: { council: string; ward: string | null; days: (string | null)[] | null }[];
  try {
    rows = await client.unsafe(HELD_SQL);
  } catch {
    log(`${SAY}: the results held couldn't be read, so the entries weren't checked. Build again.`);
    return false;
  } finally {
    await client.end({ timeout: 5 }).catch(() => {});
  }
  const bad = unmatchedEntries(entries, heldFrom(rows));
  if (bad.length) {
    log(`${SAY}: ${bad.length === 1 ? "entry" : "entries"} ${bad.join(", ")} ${bad.length === 1 ? "matches" : "match"} no council, ward or day held, so ${bad.length === 1 ? "it" : "they"} would change nothing. Check each against /api/v1/wards for its council, and build again.`);
    return false;
  }
  log(`${SAY}: ${entries.length} ${entries.length === 1 ? "entry matches" : "entries match"} a result held.`);
  return true;
}

if (process.argv[1]?.endsWith("held-back-check.ts")) {
  checkHeldBack(process.env, (line) => console.log(line)).then(
    (ok) => process.exit(ok ? 0 : 1),
    () => {
      console.log(`${SAY}: the check stopped. Build again.`);
      process.exit(1);
    },
  );
}
