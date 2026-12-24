/**
 * Two of Next's defaults are off (next.config.ts). The production build compiles from the sources every time: with
 * the compiler's saved work restored, a build served the previous commit's stylesheet on 20 December 2026. And a page
 * carries its data once: Next's second copy was about a third of each meeting, councillor and ward page.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("the build", () => {
  const config = readFileSync(join(__dirname, "..", "next.config.ts"), "utf8");

  it("does not reuse the compiler's saved work from an earlier build", () => {
    expect(config).toMatch(/experimental:\s*\{[^}]*turbopackFileSystemCacheForBuild:\s*false/);
  });

  it("does not put a second copy of the data in each page", () => {
    expect(config).toMatch(/experimental:\s*\{[^}]*cachedNavigations:\s*false/);
  });
});
