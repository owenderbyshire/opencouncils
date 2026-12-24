/**
 * Where every address is known ahead of time (the front page, each council's own pages, each topic), the page is made
 * then, so every part of it is ready. React still sends what is inside <Suspense> at the end of such a page, hidden
 * until a script puts it in place, once the page is past about 12 KB. A reader that runs no scripts can miss it, an AI
 * assistant among them, and everyone else waits about 0.3 seconds for it (measured on the live site, 24 December
 * 2026). So only a part that depends on what the reader chose, the filters, comes late.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { WALES_ONLY } from "@/lib/wales-only";

const app = join(__dirname, "..", "src/app/[lang]");
/** Each page's folder, as its address is written. */
const routes = readdirSync(app, { recursive: true, encoding: "utf8" })
  .filter((f) => /(^|\/)page\.tsx$/.test(f))
  .map((f) => f.replace(/\/?page\.tsx$/, ""));

/** Routes with one address each, one for each council or topic, or one for each council on the register. */
const known = (route: string) => !route.replace(/^(\[council\]|councils\/\[id\]|topics\/\[slug\])/, "").includes("[");
const served = (route: string) => !WALES_ONLY.test(`/${route.replace("[council]", "cardiff")}`);

describe("a page made ahead of time comes whole", () => {
  it("reads the pages", () => {
    expect(routes.filter((r) => known(r) && served(r)).length).toBeGreaterThan(15);
  });

  it("sends whatever does not depend on the filters in the page itself", () => {
    const late = routes.filter((r) => {
      if (!known(r) || !served(r)) return false;
      const code = readFileSync(join(app, r, "page.tsx"), "utf8");
      return (code.match(/<Suspense\b[\s\S]*?<\/Suspense>/g) ?? []).some((part) => !part.includes("searchParams"));
    });
    expect(late).toEqual([]);
  });
});
