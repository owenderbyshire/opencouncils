/**
 * A postcode comes back from postcodes.io with its council's official code of today. Barnsley's and Sheffield's changed on
 * 1 April 2025 and the register still holds the older ones, so every postcode there was "couldn't match it to a council".
 */
import { afterEach, describe, expect, it, vi } from "vitest";
import { councilWithCode, CURRENT_COUNCILS } from "@data/curated/councils";
import { lookupPostcodeUk } from "@/data/postcode";

vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
vi.mock("@/data/db", () => ({ sql: () => "", rows: async () => [{ slug: "exampleton", nameEn: "Exampleton", serving: true }] }));

afterEach(() => void vi.unstubAllGlobals());

const answering = (codes: Record<string, string>) =>
  vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ status: 200, result: { admin_ward: "Exampleton", ced: null, codes } })));

describe("the council a postcode is in", () => {
  it("is found by a code newer than the register's", async () => {
    for (const [code, councilId] of [["E08000038", "barnsley"], ["E08000039", "sheffield"], ["E08000017", "doncaster"]]) {
      answering({ admin_district: code, admin_county: "E99999999" });
      expect(await lookupPostcodeUk("S1 1AA")).toEqual({
        ok: true,
        postcode: "S1 1AA",
        councils: [{ councilId, onsWard: "Exampleton", wardSlug: "exampleton", held: true }],
      });
    }
  });

  it("is still found by every code in the register, and by no other", () => {
    for (const c of CURRENT_COUNCILS) expect(councilWithCode(c.gss)?.id).toBe(c.id);
    for (const none of [undefined, null, "", "E99999999"]) expect(councilWithCode(none)).toBeUndefined();
  });
});
