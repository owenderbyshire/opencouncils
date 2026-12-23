import { expect, it } from "vitest";
import { fromFeed, type FeedRow } from "./planning-wales";

it("keeps a feed row under its council and reference, and drops one without a reference", () => {
  const row: FeedRow = { authority: "cardiff", reference: "26/01234/FUL", address: "1 Example Street", postcode: null, description: "Rear extension", type: "Full", state: "Permitted", received: "2026-07-01", decided: "2026-08-20", decision: "Approve", ward: "Example", lat: 51.5, lng: -3.2, councilUrl: "https://example.org/1" };
  expect(fromFeed(row)).toMatchObject({ name: "opencouncil.wales/cardiff/26/01234/FUL", authority: "cardiff", appState: "Permitted", startDate: "2026-07-01", decidedDate: "2026-08-20", url: "https://example.org/1" });
  expect(fromFeed({ ...row, reference: null })).toBeNull();
});
