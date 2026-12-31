/**
 * Where an address that starts with a council's name leads when it isn't the council's page as we write it: typed
 * with capitals ("/Sheffield"), by the name people use ("/bristol"), or a council's page that is at the other of the two
 * places a council can have one. Councils we hold records for are at /<id>, the others at /councils/<id>.
 */
import { guidePath } from "./planning-projects";
import { CURRENT_COUNCILS, REGISTER, councilPath, registerEntry, type RegisterEntry } from "./register";
import { hasName, typedName } from "./typed-name";

const slug = (s: string) =>
  s
    .toLowerCase()
    .replace(/['’.]/g, "")
    .replace(/&/g, "and")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");

/** A council's name without its title: "Durham County Council" gives "Durham". */
const untitled = (name: string) => name.replace(/( (city|county|borough|district|metropolitan|and))* council$/i, "");

/** The towns in a longer name: "Brighton" and "Hove", "Stoke" in Stoke-on-Trent. */
const towns = (short: string) => short.replace(/[- ](?:(?:up)?on|under)[- ].*$/i, "").split(/,? and |, /i);

/**
 * Names people type that aren't an id: "bristol" for city-of-bristol, "brighton" for brighton-and-hove. One that fits two
 * councils fits neither, and a council that has the name whole comes before one that has it as a part.
 */
const BY_NAME = (() => {
  const known = REGISTER.filter((c) => c.current && c.kind !== "combined").map((c) => ({ ...c, short: c.short.replace(/\([^)]*\)/g, "") }));
  const pick = (names: (c: (typeof known)[number]) => string[]) => {
    const by = new Map<string, string | null>();
    for (const c of known) for (const n of new Set(names(c).map(slug))) if (n && !registerEntry(n)) by.set(n, by.has(n) && by.get(n) !== c.id ? null : c.id);
    return by;
  };
  return new Map([...pick((c) => towns(c.short).filter((n) => n.length > 3)), ...pick((c) => [c.short, c.also ?? c.short, untitled(c.name)])]);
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

/** The council that words typed into the search name, where they name one: "Manchester", "bristol city council". */
export const councilNamed = (words: string): string | null => councilId(slug(untitled(words)));

/** Every council with the words typed in the name people use for it, such as both Newcastles. The one they name comes first. */
export function councilsNamed(typed: string): RegisterEntry[] {
  const words = typedName(typed);
  const named = councilNamed(typed);
  if (!words.length) return [];
  const others = CURRENT_COUNCILS.filter((c) => c.id !== named && [c.short, c.also ?? ""].some((name) => hasName(words, name, "")));
  return [...CURRENT_COUNCILS.filter((c) => c.id === named), ...others.sort((a, b) => a.short.localeCompare(b.short, "en-GB"))];
}
