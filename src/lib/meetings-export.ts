/**
 * The bulk list of meetings (/api/v1/meetings): the pieces that need no database, so they can be tested alone.
 *
 * The list is read from start to end by a copy job (Edau UK's), a page at a time. Pages are cut by a cursor, the
 * council and id of the last meeting sent, so a meeting added while the list is being read never shifts a page and
 * none is sent twice or missed.
 */

/** Meetings a page holds unless fewer are asked for. */
export const EXPORT_PAGE = 100;
/** The most meetings one page holds, whatever is asked for. */
export const EXPORT_PAGE_MAX = 200;
/**
 * The most text one page carries, as JSON. A full Council meeting's minutes can pass 100,000 characters, so a page is
 * cut short of its row count once it is this heavy; it always holds at least one meeting.
 */
export const EXPORT_PAGE_CHARS = 2_000_000;

export type Cursor = { council: string; id: number };

/** The cursor in an `after` parameter ("cardiff/1234"), or null when it is missing or not one. */
export function parseCursor(after: string | null | undefined): Cursor | null {
  const m = /^([a-z0-9-]{1,80})\/(\d{1,9})$/.exec(after ?? "");
  return m ? { council: m[1], id: Number(m[2]) } : null;
}

export function cursorOf(row: { council: string; id: number }): string {
  return `${row.council}/${row.id}`;
}

/** A page size from the query: EXPORT_PAGE when missing or not a number, and never above EXPORT_PAGE_MAX. */
export function exportSize(size: string | null | undefined): number {
  const n = Number.parseInt(size ?? "", 10);
  return Number.isFinite(n) && n >= 1 ? Math.min(EXPORT_PAGE_MAX, n) : EXPORT_PAGE;
}

/**
 * The rows that fit one page: as many of `found` as stay inside `chars` of JSON, and always the first. `more` says
 * whether the list goes on after them: some rows were cut, or the query filled its page (`asked` rows came back).
 */
export function cutPage<T>(found: T[], asked: number, chars = EXPORT_PAGE_CHARS): { rows: T[]; more: boolean } {
  const rows: T[] = [];
  let used = 0;
  for (const row of found) {
    const weight = JSON.stringify(row).length;
    if (rows.length > 0 && used + weight > chars) break;
    rows.push(row);
    used += weight;
  }
  return { rows, more: rows.length < found.length || (found.length > 0 && found.length >= asked) };
}

/**
 * A moment from a `changedSince` parameter, as Postgres reads it ("2026-12-01T05:00:00.000Z"), or null when it is
 * missing or not a date. A bare day counts from its first second, UTC.
 */
export function changedMoment(since: string | null | undefined): string | null {
  if (!since || !/^\d{4}-\d{2}-\d{2}(T\d{2}:\d{2}(:\d{2}(\.\d{1,6})?)?(Z|[+-]\d{2}:\d{2}))?$/.test(since)) return null;
  const d = new Date(since.length === 10 ? `${since}T00:00:00Z` : since);
  return Number.isNaN(d.getTime()) || d.getUTCFullYear() < 2000 ? null : d.toISOString();
}

/** How far before `changedSince` a meeting's date may fall and still be sent: its calendar entry carries no stamp. */
export const CALENDAR_DAYS = 7;
