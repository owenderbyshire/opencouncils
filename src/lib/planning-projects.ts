/**
 * Addresses in the planning guide: its front page, each place's own, and there the figures for each kind of project a
 * reader can open: /planning/ashford#home/loft. The part after the "#" never reaches the server, so all of them share
 * the council's one saved page.
 */

/** The guide's front page, or a place's own. */
export const guidePath = (id?: string): string => (id ? `/planning/${id}` : "/planning");

export const PROJECTS = {
  home: ["extension", "loft", "outbuilding"],
  devel: ["new-homes", "major", "change-of-use"],
} as const;

export type Audience = keyof typeof PROJECTS;
export type ProjectId = (typeof PROJECTS)[Audience][number];

export const projectsFor = (audience: Audience): readonly ProjectId[] => PROJECTS[audience];

/** The address of one kind of project's figures on the page. */
export const partOf = (project: ProjectId): string => `#${projectsFor("home").includes(project) ? "home" : "devel"}/${project}`;

/** The permission check stands among a home's figures, and has an address of its own. */
export const CHECK = "check";

/**
 * What an address asks for: "home/loft" a home's loft, "devel" a development of any kind, "check" the permission check.
 * Null when it asks for no figures, and so for the council's page itself.
 */
export function askedFor(part: string): { audience: Audience; project: ProjectId | null } | null {
  const [first, second] = part.split("/");
  if (first === CHECK) return { audience: "home", project: null };
  if (first !== "home" && first !== "devel") return null;
  return { audience: first, project: projectsFor(first).find((p) => p === second) ?? null };
}
