/**
 * Two rules that keep a page still while it loads. The planning pages, which are not open, are left out until they are
 * worked on again, and so is the planning guide, a site of its own at planning.edau.uk.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const src = join(__dirname, "..", "src");
const parked = /^(planning-guide\/|app\/\[lang\]\/(\[council\]\/)?planning\/|components\/planning(-decisions)?\.tsx$)/;
const files = readdirSync(src, { recursive: true, encoding: "utf8" }).filter((f) => /\.(tsx|css)$/.test(f) && !parked.test(f));
const filesWith = (pattern: RegExp) => files.filter((f) => pattern.test(readFileSync(join(src, f), "utf8")));

describe("a page holds still while it loads", () => {
  it("reads the pages", () => {
    expect(files.length).toBeGreaterThan(50);
  });

  // The ch unit goes by whatever font is showing, so lines broke in other places until our own fonts arrived. Text says
  // how wide it may run in em, through measure-62 in globals.css.
  it("no line length is set in ch", () => {
    expect(filesWith(/\d(?:\.\d+)?ch\b/)).toEqual([]);
  });

  // A part with nothing in its place until it comes pushes down whatever is under it: use <Arriving />.
  it("every part that arrives later has something in its place", () => {
    expect(filesWith(/fallback=\{null\}/)).toEqual([]);
  });
});
