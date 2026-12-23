import { describe, expect, it } from "vitest";
import { refKey, refsIn } from "./planning-refs";

describe("planning references in committee papers", () => {
  it("reads each council's way of writing one", () => {
    expect(refsIn("PA/2025/0856 - Primrose Meadow")).toEqual(["PA/2025/0856"]);
    expect(refsIn("FINAL_PA20261719_Former Odeon_33 High Street")).toEqual(["PA/2026/1719"]);
    expect(refsIn("5bi - PA 2026 0543 - 2 Graymar Road - Panel Report")).toEqual(["PA/2026/0543"]);
    expect(refsIn("EPF/0052/26 - 84 The Plain, Epping")).toEqual(["EPF/0052/26"]);
    expect(refsIn("TIL - PL260783 - 5 Conwy Close")).toEqual(["PL/26/0783"]);
    expect(refsIn("APP/25/00174- The Ship Inn; APP/25/00176- Green Cottage")).toEqual(["APP/25/00174", "APP/25/00176"]);
    expect(refsIn("Application for 145583/FO/2026 - Land At Rochdale Road")).toEqual(["145583/FO/2026"]);
    expect(refsIn("Application: 25/00405/FUL - Land South Of Greenvale")).toEqual(["25/00405/FUL"]);
    expect(refsIn("26/0177 - Joiners Arms, Church Street")).toEqual(["26/0177"]);
    expect(refsIn("PLA-2026-000312 and 21/01933/AS")).toEqual(["PLA/2026/000312", "21/01933/AS"]);
  });
  it("leaves dates, plans and other numbers alone", () => {
    expect(refsIn("Minutes of 07/2026, 31.10.2026-30.11.2026, 09092026, 260610_TMSC, Corporate Plan 2026-2031, budget for 2026/2027 and 2027/2032, NO.27372_08_020_01, 2026-2027")).toEqual([]);
  });
  it("compares by letters and digits", () => {
    expect(refKey("PLA-2026-000312")).toBe(refKey("PLA/2026/000312"));
    expect(refKey("26/01")).toBeNull();
  });
});
