import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { readOds } from "./ods";

const cell = (text: string, attrs = "") => `<table:table-cell ${attrs}><text:p>${text}</text:p></table:table-cell>`;
const content = `<?xml version="1.0"?><office:document-content><office:body><office:spreadsheet>
<table:table table:name="Table 1" table:style-name="ta1">
<table:table-row><table:table-cell table:number-columns-repeated="2"><text:p>Band D</text:p></table:table-cell><table:table-cell table:number-columns-repeated="1020"/></table:table-row>
<table:table-row>${cell("Adur &amp; Worthing")}<table:table-cell office:value-type="float" office:value="2345.67"><text:p>2,345.67</text:p></table:table-cell><table:table-cell office:value-type="float" office:value="12"/></table:table-row>
<table:table-row table:number-rows-repeated="3"><table:table-cell/></table:table-row>
<table:table-row>${cell("A<text:s/>B<text:span>c</text:span>")}</table:table-row>
<table:table-row table:number-rows-repeated="1048000"><table:table-cell table:number-columns-repeated="1024"/></table:table-row>
</table:table>
<table:table table:name="Notes"><table:table-row>${cell("One")}${cell('<text:a xlink:href="https://example.org/a?b=1&amp;c=2">A page</text:a>')}</table:table-row></table:table>
<table:table table:name="'file:///C:/old/Form.xls'#DATA"><table:table-row>${cell("cached")}</table:table-row></table:table>
</office:spreadsheet></office:body></office:document-content>`;

describe("readOds", () => {
  const sheets = readOds(zipSync({ mimetype: strToU8("application/vnd.oasis.opendocument.spreadsheet"), "content.xml": strToU8(content) }));
  it("reads each sheet by name", () => {
    expect(sheets.map((s) => s.name)).toEqual(["Table 1", "Notes"]);
  });
  it("repeats repeated cells, keeps the text as shown and falls back to a stored number", () => {
    expect(sheets[0].rows[0]).toEqual(["Band D", "Band D"]);
    expect(sheets[0].rows[1]).toEqual(["Adur & Worthing", "2,345.67", "12"]);
  });
  it("keeps the address behind a linked cell and leaves out another workbook's cached sheets", () => {
    expect(sheets[1].rows[0]).toEqual(["One", "A page"]);
    expect(sheets[1].links).toEqual({ "0:1": "https://example.org/a?b=1&c=2" });
  });
  it("keeps blank rows inside the data and drops the padding after it", () => {
    expect(sheets[0].rows).toHaveLength(6);
    expect(sheets[0].rows[2]).toEqual([]);
    expect(sheets[0].rows[5]).toEqual(["A Bc"]);
  });
});
