import { describe, expect, it } from "vitest";
import { withoutTrailingBlanks } from "./pdf";

describe("the blanks at the ends of a document's lines", () => {
  it("go, and nothing else does", () => {
    expect(withoutTrailingBlanks("  Item 1 \t \n\n   \n\fItem 2\r \nThe end  ")).toBe("  Item 1\n\n\n\fItem 2\r\nThe end  ");
  });

  it("go as the plain rule for them has it, whatever the text", () => {
    // The same made-up texts each time.
    let n = 1;
    const any = (of: number) => (n = (n * 48271) % 2147483647) % of;
    for (let i = 0; i < 2000; i++) {
      const text = Array.from({ length: any(60) }, () => " \t \n a\f\r\u00a0"[any(10)]).join("");
      expect(withoutTrailingBlanks(text)).toBe(text.replace(/[ \t]+\n/g, "\n"));
    }
  });

  it("don't hold a run up on a drawing, where a word can come after a million of them", () => {
    const began = performance.now();
    const text = `${" ".repeat(1_000_000)}North\n`.repeat(3);
    expect(withoutTrailingBlanks(text)).toBe(text);
    expect(performance.now() - began).toBeLessThan(1000);
  });
});
