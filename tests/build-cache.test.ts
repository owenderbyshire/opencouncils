/**
 * The production build compiles from the sources every time (next.config.ts). With the compiler's saved work
 * restored, a build served the previous commit's stylesheet on 20 December 2026.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

describe("the build", () => {
  it("does not reuse the compiler's saved work from an earlier build", () => {
    const config = readFileSync(join(__dirname, "..", "next.config.ts"), "utf8");
    expect(config).toMatch(/experimental:\s*\{[^}]*turbopackFileSystemCacheForBuild:\s*false/);
  });
});
