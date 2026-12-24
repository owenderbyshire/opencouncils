import { describe, expect, it } from "vitest";
import type { ForthcomingDecision } from "../sources/moderngov-pages";
import { plannedNow } from "./forward-plans";

const matter = (issueId: number, when: Partial<Pick<ForthcomingDecision, "due" | "notBefore" | "notAfter">> = {}): ForthcomingDecision => ({
  issueId,
  title: `Matter ${issueId}`,
  purpose: null,
  makers: "Cabinet",
  due: null,
  notBefore: null,
  notAfter: null,
  dueUnread: null,
  noticePublished: null,
  restriction: null,
  ...when,
});
const due = (date: string, monthOnly = false) => ({ due: { date, monthOnly } });
const ids = (list: ForthcomingDecision[]) => list.map((d) => d.issueId);
const now = "2026-12-24";

describe("what a council plans now", () => {
  it("takes from the longer list what is still to come, and leaves its old plans", () => {
    const longer = [matter(1, due("2026-12-23")), matter(2, due("2026-12-24")), matter(3, due("2027-02-01")), matter(4, due("2026-11-01", true)), matter(5, due("2026-12-01", true)), matter(6, due("2027-01-01", true))];
    expect(ids(plannedNow([], longer, now))).toEqual([2, 3, 5, 6]);
  });

  it("takes a period that is not over, and an earliest day still to come", () => {
    const longer = [
      matter(1, { notBefore: "2026-08-07", notAfter: "2026-09-30" }),
      matter(2, { notBefore: "2026-10-01", notAfter: "2026-12-24" }),
      matter(3, { notBefore: "2026-12-31", notAfter: "2027-04-30" }),
      matter(4, { notAfter: "2025-11-28" }),
      matter(5, { notBefore: "2027-01-13" }),
      matter(6, { notBefore: "2026-10-01" }),
    ];
    expect(ids(plannedNow([], longer, now))).toEqual([2, 3, 5]);
  });

  it("can't tell a matter with no date from an old plan, so leaves it", () => {
    expect(plannedNow([], [matter(1)], now)).toEqual([]);
  });

  it("keeps everything on the council's usual list, whatever its date, and counts a matter on both once", () => {
    const usual = [matter(1, due("2026-12-01")), matter(2), matter(3, due("2027-01-05"))];
    expect(ids(plannedNow(usual, [matter(3, due("2027-01-05")), matter(4, due("2027-03-01"))], now))).toEqual([1, 2, 3, 4]);
  });
});
