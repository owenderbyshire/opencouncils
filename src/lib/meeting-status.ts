/**
 * The status a meeting carries once the council has deleted it from its own
 * calendar (ModernGov's word). It is also marked cancelled, so it is left out
 * wherever cancelled meetings are, and it is left out of the meeting lists,
 * where a cancelled meeting still shows. The record itself is kept.
 */
export const REMOVED_STATUS = "Deleted";
