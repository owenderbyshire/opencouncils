/**
 * Active councils whose meetings cannot be read at the moment, and have not been for some time.
 *
 * The nightly `checks` job fails the run when an active council has held no meeting in the last 30 days, because
 * that usually means its ModernGov site moved or began refusing the pipeline. A council listed here has been looked
 * at and is known to be unreadable, so it is reported as a warning (with the date it was first noticed) and does
 * not fail the run. Any other council with no meetings still fails it. The pipeline never works round a refusal:
 * the council's last good data stays, with its date. Remove an entry when the council can be read again (the
 * check says when a listed council has meetings again).
 */
export const KNOWN_QUIET: Record<string, { since: string; reason: string }> = {
  bridgend: { since: "2026-11-28", reason: "no meetings read; its web pages could not be read either (robots.txt)" },
  caerphilly: { since: "2026-11-28", reason: "no meetings read; its web pages could not be read either (robots.txt)" },
  denbighshire: { since: "2026-11-28", reason: "no meetings read; its web pages could not be read either (robots.txt)" },
  flintshire: { since: "2026-11-28", reason: "no meetings read; its web pages could not be read either (robots.txt)" },
  wrexham: { since: "2026-11-28", reason: "no meetings read; its web pages could not be read either (robots.txt)" },
  anglesey: { since: "2026-11-28", reason: "no meetings read; its ModernGov site has moved or refuses the pipeline" },
  medway: { since: "2026-11-30", reason: "its meetings site gives us no answer (asked again on 27 and 29 December), and nothing of it is held" },
  "malvern-hills": { since: "2026-12-21", reason: "its meetings site gives us no answer, by http or https, and was last read on 10 December. The council's website still links to it" },
};
