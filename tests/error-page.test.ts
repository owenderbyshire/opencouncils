/**
 * The page a reader sees when the data can't be fetched. Next gives it two functions: `retry` asks the server again,
 * `reset` only draws the same failure once more, so a "Try again" button that calls `reset` does nothing.
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const page = readFileSync(join(__dirname, "..", "src/app/[lang]/error.tsx"), "utf8");

describe("the error page", () => {
  it("asks the server again when a reader presses Try again", () => {
    expect(page).toMatch(/onClick=\{\(\) => retry\(\)\}/);
    expect(page).not.toMatch(/reset\(/);
  });

  it("names the tab, which would otherwise be blank", () => {
    expect(page).toContain("<title>");
  });
});
