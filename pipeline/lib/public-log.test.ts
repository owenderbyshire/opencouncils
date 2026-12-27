import { describe, expect, it } from "vitest";
import { commonWordings, forPublicLog, publicLine } from "./public-log";

// Every person and address here is made up.
describe("publicLine", () => {
  it("takes out email addresses, postcodes and telephone numbers", () => {
    expect(publicLine("written to alex.example+council@example.gov.uk today")).toBe("written to [email address] today");
    expect(publicLine("1 High Street, Exampleton, EX1 2AB")).toBe("1 High Street, Exampleton, [postcode]");
    expect(publicLine("the-old-mill-exampleton-ex1-2ab")).toBe("the-old-mill-exampleton-[postcode]");
    expect(publicLine("EX12AB and w1a 0ax")).toBe("[postcode] and [postcode]");
    expect(publicLine("ring 01632 960123 or +44 (0)20 7946 0999 or 07700900123")).toBe("ring [telephone number] or [telephone number] or [telephone number]");
  });

  it("leaves counts, dates, record numbers, codes and web addresses as they are", () => {
    for (const line of [
      'adur: {"read":120,"from":"2026-06-15","partsLeft":0}',
      "summary: meeting 10482, item 1048212, 12:26:34, 51441891572",
      "ward E05015234 of E07000123, S13002936, N08000412, W05001480",
      "https://democracy.example.gov.uk/ieListDocuments.aspx?CId=148&MId=10482&Ver=4",
      "23/00123/FUL and AWDM/0456/26 and P26-0123",
      "0.123456789 of 1.0000000001, 0 to 100, 2026-12-25T08:45:34Z",
      "exampleton: turnout 37.4, share 0.2751, 1250.5 hectares",
    ])
      expect(publicLine(line)).toBe(line);
  });

  it("leaves out the values of a failed query and the start of a reply that couldn't be read", () => {
    expect(publicLine("Failed query: insert into people values ($1)\nparams: Alex Example,1 High Street")).toBe("Failed query: insert into people values ($1)\nparams: left out");
    expect(publicLine('SyntaxError: Unexpected token \'<\', "<p>Alex Example, 1 High"... is not valid JSON')).toBe("SyntaxError: Unexpected token '<', … is not valid JSON");
  });
});

describe("forPublicLog", () => {
  it("leaves out the rows a failed query was saving", () => {
    const err = new Error("Failed query: insert into x\nparams: 1 High Street", { cause: Object.assign(new Error("ON CONFLICT DO UPDATE command cannot affect row a second time"), { code: "21000" }) });
    expect(forPublicLog(err)).toBe("Failed query: 21000 ON CONFLICT DO UPDATE command cannot affect row a second time");
  });

  it("leaves out the value the database quotes back", () => {
    const err = new Error("Failed query: select 1\nparams: x", { cause: Object.assign(new Error('invalid input syntax for type integer: "Alex Example, 1 High Street"'), { code: "22P02" }) });
    expect(forPublicLog(err)).toBe('Failed query: 22P02 invalid input syntax for type integer: "…"');
  });

  it("keeps where a fault in our own code is, which holds no one's words", () => {
    const told = forPublicLog(new TypeError("Cannot read properties of undefined (reading 'date')"));
    expect(told).toContain("TypeError: Cannot read properties of undefined (reading 'date')");
    expect(told).toContain("public-log.test.ts");
  });

  it("checks what isn't an error too", () => {
    expect(forPublicLog("write to alex@example.org")).toBe("write to [email address]");
  });
});

describe("commonWordings", () => {
  it("shows a wording used often, and only counts the rest", () => {
    expect(commonWordings([["Granted", 40], ["Refused", 12], ["Granted", 3], ["Comments on 1 High Street", 1], ["Something else", 4]])).toBe("Granted: 43; Refused: 12; 2 wordings seen fewer than 10 times each: 5");
    expect(commonWordings([])).toBe("none");
  });
});
