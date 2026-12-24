import { describe, expect, it } from "vitest";
import { readableContent, readableDigits } from "./readable-digits";

describe("figures a font has turned into other characters", () => {
  it("puts Edinburgh's years back", () => {
    expect(readableDigits("Council Business Plan \u0370\u036e\u0370\u0371-\u0370\u036e\u0370\u0375 Our Future Council, Our Future City")).toBe("Council Business Plan 2023-2027 Our Future Council, Our Future City");
  });
  it("knows all ten", () => {
    expect(readableDigits("\u036e\u036f\u0370\u0371\u0372\u0373\u0374\u0375\u0376\u0377")).toBe("0123456789");
  });
  it("leaves everything else as it is", () => {
    const text = "Tŷ Cymru, Dùn Èideann, 2023 to 2027, £1.2m, 50%, naïve café, Ελλάδα";
    expect(readableDigits(text)).toBe(text);
  });
  it("reads through a stored record", () => {
    expect(readableContent({ sources: [{ title: "Plan \u0370\u036e\u0370\u0375", meetingId: null }] })).toEqual({ sources: [{ title: "Plan 2027", meetingId: null }] });
    expect(readableContent(null)).toBeNull();
  });
});
