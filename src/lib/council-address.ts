/**
 * Where an address that starts with a council's name leads when it isn't the council's page as we write it: typed
 * with capitals ("/Sheffield"), by the name people use ("/bristol"), or a council's page that is at the other of the two
 * places a council can have one. Councils we hold records for are at /<id>, the others at /councils/<id>.
 */
import { guidePath } from "./planning-projects";
import { REGISTER, councilPath, registerEntry } from "./register";

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/['’.]/g, "")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** A council's name without its title: "Durham County Council" gives "Durham". */
const untitled = (name: string) => name.replace(/( (city|county|borough|district|metropolitan|and))* council$/i, "");

/** Names people type that aren't an id: "bristol" for city-of-bristol. One that fits two councils fits neither. */
const BY_NAME = (() => {
  const by = new Map<string, string | null>();
  for (const c of REGISTER) {
    if (!c.current || c.kind === "combined") continue;
    for (const n of new Set([c.short.replace(/\([^)]*\)/g, ""), c.also ?? c.short, untitled(c.name)].map(slug))) {
      if (n && !registerEntry(n)) by.set(n, by.has(n) && by.get(n) !== c.id ? null : c.id);
    }
  }
  return by;
})();

export interface CouncilRedirect {
  to: string;
  /** Whether it will always lead there. A council's page moves when we start or stop holding its records. */
  permanent: boolean;
}

/** The right address for one that names a council, or null when it is right already or names none. */
export function councilRedirect(pathname: string): CouncilRedirect | null {
  const [, first = "", second, ...rest] = pathname.split("/");
  // Under /councils the id comes second, and nothing follows it.
  if (first === "councils") {
    const id = councilId(second);
    if (!id || rest.length) return null;
    const to = councilPath(id);
    return to === pathname ? null : { to, permanent: false };
  }
  // So does a place in the planning guide. Those that aren't councils, such as national parks, are left to its own page.
  if (first === "planning") {
    if (!second || rest.length) return null;
    const to = guidePath(councilId(second) ?? second.toLowerCase());
    return to === pathname ? null : { to, permanent: true };
  }
  const id = councilId(first);
  if (!id) return null;
  if (second?.toLowerCase() === "planning" && !rest.length) return { to: guidePath(id), permanent: false };
  const home = councilPath(id);
  if (home !== `/${id}`) return { to: home, permanent: false };
  const to = ["", id, ...(second === undefined ? [] : [second.toLowerCase()]), ...rest].join("/");
  return to === pathname ? null : { to, permanent: true };
}

function councilId(segment: string | undefined): string | null {
  if (!segment) return null;
  const s = segment.toLowerCase();
  const known = registerEntry(s);
  if (known) return known.kind === "combined" ? null : known.id;
  return BY_NAME.get(s) ?? null;
}
