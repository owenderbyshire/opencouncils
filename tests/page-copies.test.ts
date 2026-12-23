/**
 * Pages with many thousands of addresses are made when asked for, never saved one by one. A `generateStaticParams` on
 * one of these routes makes Vercel save, and bill, a copy of every address anyone opens (measured 20 to 23 December 2026).
 */
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const LONG_LISTS = ["meetings/[id]", "councillors/[id]", "committees/[id]", "wards/[slug]"];

describe("pages with many thousands of addresses", () => {
  it.each(LONG_LISTS)("%s is not saved one address at a time", (route) => {
    const page = readFileSync(join(__dirname, "..", "src/app/[lang]/[council]", route, "page.tsx"), "utf8");
    expect(page).not.toMatch(/export\s+(async\s+)?(function|const)\s+generateStaticParams/);
  });
});
