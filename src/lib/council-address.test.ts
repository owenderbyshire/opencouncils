import { readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { councilNamed, councilRedirect, councilsNamed } from "./council-address";
import { LIVE_COUNCILS } from "./councils";
import { REGISTER, councilPath, registerEntry } from "./register";

const live = LIVE_COUNCILS.find((c) => c.id === "sheffield")!;
const other = REGISTER.find((c) => c.current && c.kind !== "combined" && councilPath(c.id) === `/councils/${c.id}`)!;

describe("councilRedirect", () => {
  it("leaves every council's own address alone", () => {
    for (const c of REGISTER) if (c.kind !== "combined") expect(councilRedirect(councilPath(c.id)), c.id).toBeNull();
    expect(councilRedirect(`/${live.id}/meetings/123`)).toBeNull();
  });
  it("sends a council without full pages to its page, whatever was asked for under its name", () => {
    expect(councilRedirect(`/${other.id}`)).toEqual({ to: `/councils/${other.id}`, permanent: false });
    expect(councilRedirect(`/${other.id}/meetings`)).toEqual({ to: `/councils/${other.id}`, permanent: false });
    // One that no longer exists still has its page.
    expect(councilRedirect("/cumbria")).toEqual({ to: "/councils/cumbria", permanent: false });
  });
  it("sends a council with full pages from the list's address to its own", () => {
    expect(councilRedirect(`/councils/${live.id}`)).toEqual({ to: `/${live.id}`, permanent: false });
  });
  it("reads capitals", () => {
    expect(councilRedirect("/Sheffield")).toEqual({ to: "/sheffield", permanent: true });
    expect(councilRedirect("/Sheffield/Meetings/123")).toEqual({ to: "/sheffield/meetings/123", permanent: true });
    expect(councilRedirect("/sheffield/Meetings")).toEqual({ to: "/sheffield/meetings", permanent: true });
    expect(councilRedirect(`/councils/${other.id.toUpperCase()}`)).toEqual({ to: `/councils/${other.id}`, permanent: false });
  });
  it("knows a council by the name people use", () => {
    for (const [typed, id] of [
      ["bristol", "city-of-bristol"],
      ["edinburgh", "city-of-edinburgh"],
      ["hull", "kingston-upon-hull"],
      ["durham", "county-durham"],
      ["scottish-borders", "the-scottish-borders"],
      ["dorset", "dorset-council"],
      ["newcastle", "newcastle-upon-tyne"],
      ["london-borough-of-hackney", "hackney"],
    ])
      expect(councilRedirect(`/${typed}`)?.to, typed).toBe(councilPath(id));
  });
  it("says nothing about what isn't a council", () => {
    for (const p of ["/", "/councils", "/councils/nowhere", "/nowhere", "/nowhere/meetings", "/london", "/greater-manchester", `/councils/${other.id}/more`]) expect(councilRedirect(p), p).toBeNull();
  });
  it("never takes one of the site's own pages for a council", () => {
    const pages = readdirSync(new URL("../app/[lang]", import.meta.url), { withFileTypes: true }).filter((d) => d.isDirectory() && !d.name.startsWith("["));
    expect(pages.length).toBeGreaterThan(15);
    for (const d of pages) expect(councilRedirect(`/${d.name}`), d.name).toBeNull();
  });
  it("leads to an address that needs no other", () => {
    for (const c of REGISTER) {
      for (const p of [`/${c.id}`, `/councils/${c.id}`, `/${c.id.toUpperCase()}`]) {
        const first = councilRedirect(p);
        if (first) expect(councilRedirect(first.to), p).toBeNull();
      }
    }
    expect(registerEntry("sheffield")).toBeDefined();
  });
});

describe("councilNamed", () => {
  it.each([
    ["Manchester", "manchester"],
    ["bristol city council", "city-of-bristol"],
    ["Kent County Council", "kent"],
    ["City of York Council", "york"],
    ["King's Lynn", "kings-lynn-and-west-norfolk"],
    ["Brighton & Hove", "brighton-and-hove"],
    ["Hove", "brighton-and-hove"],
    ["Stoke", "stoke-on-trent"],
    ["Newcastle", "newcastle-upon-tyne"],
    ["Perth council", "perth-and-kinross"],
    ["Gwynedd Council", "gwynedd"],
    ["Cyngor Gwynedd", "gwynedd"],
  ])("%s", (words, id) => {
    expect(councilNamed(words)).toBe(id);
  });
  it("says nothing about a search for something else", () => {
    for (const words of ["potholes", "council tax", "council", "local plan", "Manchester airport", "London", "mid", ""]) expect(councilNamed(words), words).toBeNull();
  });
});

it("councilsNamed gives every council with the words in its name, the one they name first", () => {
  const ids = (typed: string) => councilsNamed(typed).map((c) => c.id);
  expect(ids("Newcastle")).toEqual(["newcastle-upon-tyne", "newcastle-under-lyme"]);
  expect(ids("sussex")).toEqual(["east-sussex", "mid-sussex", "west-sussex"]);
  expect(ids("hove")).toEqual(["brighton-and-hove"]);
  expect(ids("derby council")).toEqual(["derby"]);
  for (const typed of ["potholes", "council tax", "council", "local plan", ""]) expect(ids(typed), typed).toEqual([]);
});
