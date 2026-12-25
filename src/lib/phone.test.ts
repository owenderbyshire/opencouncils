import { describe, expect, it } from "vitest";
import { dialled } from "./phone";

// The forms are councils' own, from their pages on 25 December 2026. The numbers are Ofcom's, kept for made-up uses.
describe("dialled", () => {
  it.each([
    ["01632 960000", "01632960000"],
    ["020 7946 0000", "02079460000"],
    ["(01632) 960000", "01632960000"],
    ["07700-900000", "07700900000"],
    ["+44 (0)20 7946 0000", "+442079460000"],
    ["020 7946 0000 (Members' Team)", "02079460000"],
    ["01632 960000 (office hours)", "01632960000"],
    ["0113 496 0000 Members Support", "01134960000"],
    ["0113 496 0000/0113 496 0001", "01134960000"],
    ["01632 960000 07700 900000", "01632960000"],
    ["Office: 01632 960000", "01632960000"],
  ])("%s", (text, number) => expect(dialled(text)).toBe(number));
  it("makes no link of text that holds no whole number", () => {
    for (const text of ["", "Ext. 1234", "960000", "Contact Democratic Services"]) expect(dialled(text), text).toBeNull();
  });
});
