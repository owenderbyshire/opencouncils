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

/** The privacy notice for that email: Edau UK's own. */
export const EDAU_UK_PRIVACY = `${EDAU_UK_URL}/privacy`;

/**
 * A council area's page on Edau UK: who runs what there, from the UK Government to the council, and who represents
 * it. Edau UK uses this site's council ids and has a page for every council except the counties, whose areas are
 * their districts'.
 */
export function edauUkArea(id: string, kind: string): string | null {
  return kind === "county" || kind === "combined" ? null : `${EDAU_UK_URL}/area/${encodeURIComponent(id)}`;
}

/**
 * Edau UK's topics that each of this site's topics leads to: edau.uk/topic/<its slug>, a free page on all four nations.
 * From Edau UK's own list (data/curated/uk/topics.ts in the edau repository); each address was opened on 1 January 2027.
 * A topic that Edau UK has nothing on isn't here, and its page has no link.
 */
const EDAU_UK_TOPICS = {
  budget: ["taxes"],
  housing: ["housing"],
  schools: ["schools"],
  planning: ["planning"],
  "social-care": ["social-care"],
  transport: ["roads", "buses"],
  waste: ["waste-and-recycling"],
  climate: ["environment-and-farming"],
  economy: ["economic-development"],
  "community-safety": ["policing", "fire-and-rescue"],
} as const;

export type EdauUkTopic = (typeof EDAU_UK_TOPICS)[keyof typeof EDAU_UK_TOPICS][number];

/** Edau UK's pages on a topic of this site, by its address here. */
export function edauUkTopics(slug: string): Array<{ topic: EdauUkTopic; href: string }> {
  const topics: readonly EdauUkTopic[] = (EDAU_UK_TOPICS as Record<string, readonly EdauUkTopic[]>)[slug] ?? [];
  return topics.map((topic) => ({ topic, href: `${EDAU_UK_URL}/topic/${topic}` }));
}
