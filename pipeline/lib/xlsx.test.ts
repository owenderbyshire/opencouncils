import { strToU8, zipSync } from "fflate";
import { describe, expect, it } from "vitest";
import { readXlsx } from "./xlsx";

const workbook = `<?xml version="1.0"?><workbook><sheets>
<sheet name="Band D &amp; all bands" sheetId="1" r:id="rId1"/>
<sheet name="Working" sheetId="2" state="hidden" r:id="rId2"/>
<sheet name="Notes" sheetId="3" r:id="rId3"/>
</sheets></workbook>`;
const rels = `<?xml version="1.0"?><Relationships>
<Relationship Id="rId1" Type="x/worksheet" Target="worksheets/sheet1.xml"/>
<Relationship Id="rId2" Type="x/worksheet" Target="worksheets/sheet2.xml"/>
<Relationship Id="rId3" Type="x/worksheet" Target="/xl/worksheets/sheet3.xml"/>
<Relationship Id="rId4" Type="x/sharedStrings" Target="sharedStrings.xml"/>
</Relationships>`;
const shared = `<?xml version="1.0"?><sst><si><t>Authority</t></si><si><r><t>Band </t></r><r><t>D</t></r></si><si><t>Isle of Anglesey</t></si><si/></sst>`;
const sheet1 = `<?xml version="1.0"?><worksheet><sheetData>
<row r="1"><c r="A1" t="s"><v>0</v></c><c r="C1" t="s"><v>1</v></c></row>
<row r="3"><c r="A3" t="s"><v>2</v></c><c r="B3"/><c r="C3"><v>1985.5</v></c><c r="D3" t="inlineStr"><is><t>[x] &amp; note</t></is></c></row>
<row r="4"><c r="A4" t="s"><v>3</v></c></row>
<row r="900"><c r="A900"><v>1</v></c></row>
</sheetData></worksheet>`;
const sheet = (text: string) => `<?xml version="1.0"?><worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>${text}</t></is></c></row></sheetData></worksheet>`;

describe("readXlsx", () => {
  const sheets = readXlsx(
    zipSync({
      "xl/workbook.xml": strToU8(workbook),
      "xl/_rels/workbook.xml.rels": strToU8(rels),
      "xl/sharedStrings.xml": strToU8(shared),
      "xl/worksheets/sheet1.xml": strToU8(sheet1),
      "xl/worksheets/sheet2.xml": strToU8(sheet("hidden")),
      "xl/worksheets/sheet3.xml": strToU8(sheet("One")),
    }),
  );
  it("reads the visible sheets by name, in order", () => {
    expect(sheets.map((s) => s.name)).toEqual(["Band D & all bands", "Notes"]);
    expect(sheets[1].rows).toEqual([["One"]]);
  });
  it("puts each cell in its column, from shared text, inline text or a stored number", () => {
    expect(sheets[0].rows[0]).toEqual(["Authority", "", "Band D"]);
    expect(sheets[0].rows[2]).toEqual(["Isle of Anglesey", "", "1985.5", "[x] & note"]);
  });
  it("keeps blank rows inside the data and stops at a long run of padding", () => {
    expect(sheets[0].rows).toHaveLength(3);
    expect(sheets[0].rows[1]).toEqual([]);
  });
});
