/**
 * Edau UK: the family's paid service for the UK, at edau.uk. The footer band (src/components/edau-uk-band.tsx) points
 * readers to its free Monday email and to what it offers teams. Its addresses live here, in one place. Safe to import
 * anywhere, including next.config.ts: nothing here needs Next or a path alias.
 */
export const EDAU_UK_URL = "https://edau.uk";

/**
 * Where the footer's Monday email form posts: Edau UK's open sign-up, the same one as on edau.uk/this-week. The content
 * security policy (next.config.ts, held by tests/payment-forms.test.ts) takes its host from here, so the form and the policy cannot drift apart.
 */
export const EDAU_UK_WEEK_SIGNUP = `${EDAU_UK_URL}/api/week-email/subscribe`;

/** Edau UK's page for teams: the plans behind it start from there. */
export const EDAU_UK_TEAMS = `${EDAU_UK_URL}/for-teams`;

/** The privacy notice for the email: Datblygu Cymru's, which covers Edau UK too. */
export const EDAU_UK_PRIVACY = "https://edau.wales/about/privacy";

/**
 * A council area's page on Edau UK: who runs what there, from the UK Government to the council, and who represents
 * it. Edau UK uses this site's council ids and has a page for every council except the counties, whose areas are
 * their districts'.
 */
export function edauUkArea(id: string, kind: string): string | null {
  return kind === "county" || kind === "combined" ? null : `${EDAU_UK_URL}/area/${encodeURIComponent(id)}`;
}
