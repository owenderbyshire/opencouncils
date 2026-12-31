/**
 * The day given with who runs a council. Its list of councillors is read every night and who sits on which committee one
 * night in three (pipeline/lib/committee-places.ts), so only the older of the two days is true of a Cabinet. Made-up people.
 */
import { describe, expect, it, vi } from "vitest";
import { allCabinets } from "@/data/cabinets";
import * as schema from "@/db/schema";
import { nights } from "../pipeline/lib/nights.fixture";

const site = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
vi.mock("@/db", () => ({ getDb: () => site.db }));

describe.skipIf(!process.env.TEST_DATABASE_URL)("the day a council's Cabinet was read", () => {
  const held = nights("cabinet_read_day_test");

  it("is the older of the days its councillors and its committees' members were read", async () => {
    const db = (site.db = held.db());
    const councils: Array<[id: string, listed: string, places: string | null | undefined, day: string]> = [
      ["kent", "2027-03-10", "2027-03-08", "2027-03-08"],
      ["bolton", "2027-03-10", "2027-03-10", "2027-03-10"],
      // Its site has been silent since.
      ["oldham", "2027-03-05", "2027-03-04", "2027-03-04"],
      // Nobody's committees have been read well yet by turns, and on CMIS one page gives both.
      ["dover", "2027-03-10", null, "2027-03-10"],
      ["luton", "2027-03-10", undefined, "2027-03-10"],
    ];
    for (const [councilId, listed, day] of councils) {
      await db.insert(schema.councillors).values({ councilId, id: 1, name: "Alex Example", updatedAt: new Date(`${listed}T14:00:00Z`) });
      if (day !== undefined) await db.insert(schema.pipelineState).values({ key: `committee-places:${councilId}`, value: { day, lists: "", unread: [] } });
    }
    const all = await allCabinets();
    for (const [councilId, , , day] of councils) expect([councilId, all.find((c) => c.councilId === councilId)?.readOn]).toEqual([councilId, day]);
    expect(all.find((c) => c.councilId === "leeds")).toBeUndefined();
    expect(all.find((c) => c.councilId === "hackney")?.readOn).toBeNull();
  });
});
