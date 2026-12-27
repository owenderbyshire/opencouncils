import { sql, type SQL } from "drizzle-orm";

/**
 * The part of a text that Postgres cut out around the words of a search, with "…" where it leaves words out before or
 * after, as OpenSenedd shows it. Without them "report of the Executive Director" reads like a sentence that lost its
 * start. A word or two left out at either end, such as "A", is put back instead, and so is the full stop that a cut drops.
 * The space beside each "…" doesn't break, so that none stands on a line of its own.
 *
 * `cut` is ts_headline's, with [[ and ]] around the matches. Where it can't be found in the text (ts_headline leaves out
 * anything that looks like a web page's code), it is given as it is. `offset 0` has Postgres make the cut once: without it
 * the cut is made again each time it is named, which took three times as long.
 */
export const cutLine = (text: SQL, cut: SQL): SQL => sql`(
  select case when found.at = 0 then line.cut else
      (case when found.at <= 13 then left(${text}, found.at - 1) else '…\u00a0' end) || line.cut ||
      (case when length(after.rest) <= 12 then regexp_replace(after.rest, '\\s+$', '') else '\u00a0…' end)
    end
  from (select ${cut} as cut offset 0) line
  cross join lateral (select replace(replace(line.cut, '[[', ''), ']]', '') as words) plain
  cross join lateral (select strpos(${text}, plain.words) as at offset 0) found
  cross join lateral (select btrim(substr(${text}, found.at + length(plain.words)), E'\\n\\r\\t') as rest) after)`;
