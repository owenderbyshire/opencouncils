/**
 * Where every address is known ahead of time (the front page, each council's own pages, each topic, a list with no
 * filter chosen), the page is made then, so every part of it is ready. React still sends what is inside <Suspense> at
 * the end of such a page, hidden until a script puts it in place, once the page is past about 12 KB. A reader that
 * runs no scripts can miss it, an AI assistant among them, and everyone else waits about 0.3 seconds for it (measured
 * on the live site, 24 December 2026).
 *
 * A page made on request is worse off: inside <Suspense> all of it came that way, however short, and without scripts it
 * said only "Loading". `instant = false` lets such a page wait for its words, and send them in their place.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { isUnfilteredList } from "@/lib/lists";
import { WALES_ONLY } from "@/lib/wales-only";

const app = join(__dirname, "..", "src/app/[lang]");
/** Each page's folder, as its address is written. */
const routes = readdirSync(app, { recursive: true, encoding: "utf8" })
  .filter((f) => /(^|\/)page\.tsx$/.test(f))
  .map((f) => f.replace(/\/?page\.tsx$/, ""));
const code = (route: string) => readFileSync(join(app, route, "page.tsx"), "utf8");
const address = (route: string) => `/${route.replace("[council]", "cardiff").replace("[slug]", "housing")}`;

/** Pages with one address each, one for each council or topic, or one for each council on the register. */
const known = routes.filter((r) => !r.replace(/^(\[council\]|councils\/\[id\]|topics\/\[slug\])/, "").includes("[") && !WALES_ONLY.test(address(r)));
/** Pages with too many addresses to make ahead of time, so each is made when somebody asks for it. */
const asked = routes.filter((r) => r.includes("[") && !known.includes(r) && !WALES_ONLY.test(address(r)) && !/export\s+(async\s+)?(function|const)\s+generateStaticParams/.test(code(r)));
const twins = routes.filter((r) => /(^|\/)unfiltered$/.test(r));
const lists = known.filter((r) => isUnfilteredList(address(r), "")).sort();

describe("a page made ahead of time comes whole", () => {
  it("reads the pages", () => {
    expect(known.length).toBeGreaterThan(25);
    expect(lists.length).toBe(10);
  });

  it("holds nothing back, but for what a filter or a search asks for", () => {
    const late = known.filter((r) => {
      const parts = code(r).match(/<Suspense\b[\s\S]*?<\/Suspense>/g) ?? [];
      return parts.some((part) => !part.includes("searchParams"));
    });
    expect(late).toEqual([]);
  });

  it("reads the address only at a list's own address, where the router can't take what it has to be right for any", () => {
    // The page of emails is one reader's own, so it is made when they ask for it.
    const reads = known.filter((r) => r !== "follow" && code(r).includes("searchParams")).sort();
    expect(reads).toEqual(lists);
    expect(reads.filter((r) => !/unfiltered \? (\{\} : await searchParams|\()/.test(code(r)))).toEqual([]);
  });

  it("gives each list a page for when nothing has been chosen", () => {
    expect(twins.map((r) => r.replace(/\/unfiltered$/, "")).sort()).toEqual(lists);
    expect(isUnfilteredList("/councils", "")).toBe(true);
    expect(isUnfilteredList("/councils", "?type=county")).toBe(false);
    expect(isUnfilteredList("/bolton/meetings/123", "")).toBe(false);
    expect(isUnfilteredList("/councils/leeds", "")).toBe(false);
  });
});

describe("a page made on request comes whole", () => {
  it("reads the pages", () => {
    expect([...asked].sort()).toEqual(["[...missing]", "[council]/committees/[id]", "[council]/councillors/[id]", "[council]/meetings/[id]", "[council]/wards/[slug]", "authorities/[id]/meetings/[meeting]"]);
  });

  it.each(asked)("%s holds nothing back", (route) => {
    expect(code(route)).toMatch(/^export const instant = false;$/m);
    expect(code(route)).not.toContain("<Suspense");
  });
});
