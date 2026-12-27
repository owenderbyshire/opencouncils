import { describe, expect, it } from "vitest";
import { linksNamed } from "../jobs/page-outline";
import { maskWords, pageOutline, textOutline } from "./outline";

/** A made-up meeting page, with made-up people. */
const PAGE = `<!doctype html><html><head><title>Jo Bloggs</title></head><body>
<div id="wrap"><div class="inner"><h1>Cabinet &amp; Council</h1>
<script>var councillor = "Jo Bloggs";</script><input type="hidden" value="Jo Bloggs">
<ul class="items"><li><span class="no">4</span> Fees for Jo Bloggs, 01234 567890
  <a class="TitleLink" href="/live/Document.ashx?a=Jo%20Bloggs&amp;b=2">Report by J O&#39;Neil-Bloggs (281Kb)</a></li></ul>
<a href="/live/Councillors/ViewCMIS_Person/mid/1/id/4321/Default.aspx">Councillor Jo Bloggs</a>
<a href="mailto:jo.bloggs@example.org">jo.bloggs@example.org</a><p></p><div id="ctl00_empty"></div></div></div></body></html>`;

describe("maskWords", () => {
  it("masks every word but those a committee system uses for its own parts", () => {
    expect(maskWords("Item 4 - Fees for Jo Bloggs (281Kb)")).toBe("Item 9 - Xxxx for Xx Xxxxxx (999Xx)");
    expect(maskWords("Minutes of the meeting held on 7 October 2026")).toBe("Minutes of the meeting held on 9 Xxxxxxx 9999");
    expect(maskWords("Siân O’Neil-Bloggs, 12 Long Street, AB1 2CD")).toBe("Xxxx X’Xxxx-Xxxxxx, 99 Xxxx Xxxxxx, XX9 9XX");
  });
});

describe("pageOutline", () => {
  const lines = pageOutline(PAGE);

  it("shows what stands in what, with the text of each part", () => {
    expect(lines).toEqual([
      "body > div#wrap > div.inner",
      '  h1: Cabinet & Council',
      "  ul.items > li",
      "    span.no: 9",
      '    "Xxxx for Xx Xxxxxx, 99999 999999"',
      "    a.TitleLink -> /live/Document.ashx?(2): Report by X X'Xxxx-Xxxxxx (999Xx)",
      "  a -> /live/Councillors/ViewCMIS_Person/mid/1/id/999/Default.aspx: Councillor Xx Xxxxxx",
      "  a -> mailto: xx.xxxxxx@xxxxxxx.xxx",
      "  div#ctl00_empty",
    ]);
  });

  it("gives away no name, address or number, wherever it stands in the page", () => {
    expect(lines.join("\n")).not.toMatch(/bloggs|neil|567890|4321|example/i);
  });

  it("shows a page with no body of its own, as Warwick's reads", () => {
    expect(pageOutline('<div id="a">Documents</div><p>Jo Bloggs</p>')).toEqual(["page", "  div#a: Documents", "  p: Xx Xxxxxx"]);
  });

  it("shows one part of a page when asked", () => {
    expect(pageOutline(PAGE, ".items span")).toEqual(["span.no: 9"]);
  });
});

describe("textOutline", () => {
  it("keeps how the lines are set out, and one empty line of several", () => {
    expect(textOutline("4.   Fees\n\n\n     RESOLVED to pay Jo £5\n")).toEqual(["9.   Xxxx", "", "     RESOLVED to xxx Xx £9", ""]);
  });
});

describe("linksNamed", () => {
  it("finds the papers whose title has the words, hyphens standing for spaces", () => {
    expect(linksNamed(PAGE, "https://council.example/live/a.aspx", ["report-by"]).map((l) => l.url)).toEqual(["https://council.example/live/Document.ashx?a=Jo%20Bloggs&b=2"]);
    expect(linksNamed(PAGE, "https://council.example/live/a.aspx", ["bloggs@"])).toEqual([]);
  });
});
