/**
 * The status a meeting carries once the council has deleted it from its own
 * calendar (ModernGov's word). It is also marked cancelled, so it is left out
 * wherever cancelled meetings are, and it is left out of the meeting lists,
 * where a cancelled meeting still shows, and out of the open data API (agreed
 * with Edau, which drops a meeting it no longer sees). The record is kept.
 */
export const REMOVED_STATUS = "Deleted";
