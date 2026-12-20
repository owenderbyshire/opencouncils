import { beforeEach, describe, expect, it, vi } from "vitest";

const permission = vi.fn();
vi.mock("../lib/robots", () => ({ permission: (url: string) => permission(url) }));

import { getTableColumns } from "drizzle-orm";
import { planningApplications } from "../../src/db/schema";
import { ARCUS_FIELDS } from "../sources/arcus";
import { DAILY_SEQUENCE } from "../sequences";
import { ARCUS_AUTHORITIES, arcusCountry, arcusPermission } from "./arcus";
import { inBox, UK_BOX, WALES_BOX } from "./idox";

const ENGLAND = ["ashford", "bracknell-forest", "bromley", "burnley", "cumberland", "epping-forest", "erewash", "folkestone-and-hythe", "haringey", "havant", "manchester", "reading", "rochdale", "salford"];

describe("the Arcus registers", () => {
  it("lists the English councils whose own websites link to an Arcus register", () => {
    expect(ARCUS_AUTHORITIES.filter((a) => a.country === "england").map((a) => a.id).sort()).toEqual(ENGLAND);
  });

  it("gives each register its own id, name and secure address", () => {
    expect(new Set(ARCUS_AUTHORITIES.map((a) => a.id)).size).toBe(ARCUS_AUTHORITIES.length);
    expect(new Set(ARCUS_AUTHORITIES.map((a) => a.planitName)).size).toBe(ARCUS_AUTHORITIES.length);
    expect(new Set(ARCUS_AUTHORITIES.map((a) => a.site)).size).toBe(ARCUS_AUTHORITIES.length);
    for (const a of ARCUS_AUTHORITIES) {
      expect(a.site).toMatch(/^https:\/\/[^/]+(\/[^/]+)?$/);
      expect(a.page).toMatch(/^\/s(\/|$)/);
      expect(a.record).toMatch(/^\/s\/[a-z-]+\/$/);
    }
  });
});

describe("robots.txt", () => {
  const a = ARCUS_AUTHORITIES.find((x) => x.id === "reading")!;
  beforeEach(() => permission.mockReset());

  it("checks the page and the data address a read uses", async () => {
    permission.mockResolvedValue("allowed");
    expect(await arcusPermission(a)).toBe("allowed");
    expect(permission.mock.calls.map((c) => c[0])).toEqual([`${a.site}${a.page}`, `${a.site}/s/sfsites/aura`]);
  });

  it("stays out when either is closed", async () => {
    permission.mockResolvedValueOnce("allowed").mockResolvedValueOnce("closed");
    expect(await arcusPermission(a)).toBe("closed");
  });

  it("stays out when the rules can't be read", async () => {
    permission.mockResolvedValueOnce("unknown").mockResolvedValueOnce("allowed");
    expect(await arcusPermission(a)).toBe("unknown");
  });
});

/**
 * The register holds what was applied for and where, never who applied. A new field or column has to be added here
 * on purpose, by someone who has checked it cannot hold an applicant's, agent's, officer's or neighbour's name.
 */
describe("no people's names", () => {
  const PERSON = /applicant|agent|officer|owner|contact|email|phone|neighbou?r|objector|comment|representation|created_?by|modified_?by/i;

  it("asks a register only for these fields", () => {
    expect([...ARCUS_FIELDS]).toEqual([
      "Name",
      "LastModifiedDate",
      "arcusbuiltenv__Site_Address__c",
      "arcusbuiltenv__Proposal__c",
      "arcusbuiltenv__Status__c",
      "arcusbuiltenv__Type__c",
      "arcusbuiltenv__Received_Date__c",
      "arcusbuiltenv__Valid_Date__c",
      "arcusbuiltenv__Validated_Date__c",
      "arcusbuiltenv__Current_Decision__c",
      "arcusbuiltenv__Current_Decision_Date_Formula__c",
      "arcusbuiltenv__Determination_Level__c",
      "arcusbuiltenv__Wards__c",
      "arcusbuiltenv__Date_of_Committee__c",
    ]);
    expect(ARCUS_FIELDS.filter((f) => PERSON.test(f))).toEqual([]);
  });

  it("stores only these columns for an application", () => {
    const columns = Object.values(getTableColumns(planningApplications)).map((c) => c.name);
    // comment_url is the address of the council's own comment form, never a comment.
    expect(columns.filter((c) => c !== "comment_url" && PERSON.test(c))).toEqual([]);
    expect(columns.sort()).toEqual(
      [
        "address", "agenda_item_id", "app_size", "app_state", "app_type", "authority", "comment_url", "consulted_date", "council_id", "decided_by",
        "decided_date", "decision", "description", "docs_url", "first_seen_at", "homes", "id", "last_changed", "lat", "lng", "meeting_id", "name",
        "planit_link", "postcode", "reference", "start_date", "target_date", "updated_at", "url", "ward",
      ].sort(),
    );
  });
});

describe("placing an application on the map", () => {
  const manchester = { lat: 53.48, lng: -2.24 };
  const cardiff = { lat: 51.48, lng: -3.18 };
  const paris = { lat: 48.86, lng: 2.35 };

  it("keeps an English postcode's centre for an English council", () => {
    expect(inBox(UK_BOX, manchester)).toBe(true);
    expect(inBox(UK_BOX, cardiff)).toBe(true);
    expect(inBox(UK_BOX, paris)).toBe(false);
  });

  it("still keeps Welsh registers to Wales and its borders", () => {
    expect(inBox(WALES_BOX, cardiff)).toBe(true);
    expect(inBox(WALES_BOX, manchester)).toBe(false);
  });
});

describe("the nightly read", () => {
  it("is part of the daily run", () => {
    expect(DAILY_SEQUENCE).toContain("arcus");
  });

  it("reads England unless asked for more, since the daily run passes no arguments", () => {
    expect(arcusCountry(undefined)).toBe("england");
    expect(arcusCountry("england")).toBe("england");
    expect(arcusCountry("wales")).toBe("wales");
    expect(arcusCountry("all")).toBe("all");
    expect(arcusCountry("anything")).toBe("england");
  });
});
