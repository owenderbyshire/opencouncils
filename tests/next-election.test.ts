/** What a ward is told of its next vote, once it has a by-election to come. The wards and their days are made up. */
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { formatDate } from "@/i18n/format";
import type { ElectionDay } from "@/lib/also-voting";

const held = vi.hoisted(() => ({ day: null as unknown, today: "2027-01-10" }));
vi.mock("server-only", () => ({}));
vi.mock("next/root-params", () => ({ lang: async () => "en" }));
vi.mock("@/data/election-day", () => ({ electionDay: async () => held.day }));
vi.mock("@/data/today", () => ({ today: async () => held.today }));

const { NextElection } = await import("@/components/next-election");

const DAY = "2027-05-06";
const FEBRUARY = "2027-02-04";
/** The same as the page writes them: Node's versions differ on the comma after the weekday. */
const [MAY, FEB] = [DAY, FEBRUARY].map((d) => formatDate("en", d, "weekday"));
/** Cardiff elects every ward that day, and here Ashford elects none. */
const day = (byElections: ElectionDay["byElections"]): ElectionDay => ({
  date: DAY,
  readAt: "2027-01-09T12:00:00Z",
  councils: { cardiff: { wards: 1, system: "fptp", ballots: ["exampleton"] } },
  byElections,
});
const told = async (councilId: string, ward?: string, more: { nameIt?: boolean; evenIfNot?: boolean } = {}) => {
  const made = await NextElection({ locale: "en", councilId, ward, ...more });
  return made ? renderToStaticMarkup(made).replace(/<\/p>/g, "\n").replace(/<[^>]+>/g, "").replaceAll("&#x27;", "'").trim().split("\n") : [];
};

describe("a ward with a by-election to come", () => {
  beforeEach(() => {
    held.today = "2027-01-10";
  });

  it("is told of it, whether or not its council votes on the day", async () => {
    held.day = day([{ council: "ashford", ward: "st-marys-green", date: FEBRUARY }]);
    const line = `has a by-election on ${FEB}, to fill an empty seat. See who is standing at Who Can I Vote For?`;
    expect(await told("ashford", "St. Mary's Green")).toEqual([`This ward ${line}`]);
    expect(await told("ashford", "St Mary's Green", { nameIt: true, evenIfNot: true })).toEqual([`St Mary's Green ward ${line}`]);
  });

  it("is told of the council's election too, where that comes later", async () => {
    held.day = day([{ council: "cardiff", ward: "exampleton", date: FEBRUARY }, { council: "cardiff", ward: "otherton", date: FEBRUARY }]);
    expect(await told("cardiff", "Exampleton")).toEqual([expect.stringContaining(`${FEB}, to fill an empty seat. It votes again on ${MAY}, in the council's election.`)]);
    const [first, second] = await told("cardiff", "Otherton");
    expect(first).toContain(`This ward has a by-election on ${FEB}`);
    expect(second).toContain(`The council's next election is on ${MAY}. We can't yet tell whether this ward votes that day.`);
  });

  it("hears of one vote, not two, where both are on the same day", async () => {
    held.day = day([{ council: "cardiff", ward: "exampleton", date: DAY }, { council: "cardiff", ward: "otherton", date: DAY }]);
    expect(await told("cardiff", "Exampleton")).toEqual([expect.stringContaining(`This ward votes next on ${MAY}.`)]);
    expect(await told("cardiff", "Otherton")).toEqual([expect.stringContaining(`This ward has a by-election on ${MAY}`)]);
  });

  it("is never told of another ward's, or of one that is over", async () => {
    held.day = day([{ council: "ashford", ward: "exampleton", date: FEBRUARY }]);
    expect(await told("ashford", "Otherton")).toEqual([]);
    expect(await told("cardiff", "Exampleton")).toEqual([expect.stringContaining(`This ward votes next on ${MAY}.`)]);
    expect(await told("ashford")).toEqual([]);
    held.today = "2027-02-05";
    expect(await told("ashford", "Exampleton")).toEqual([]);
    expect(await told("ashford", "Exampleton", { evenIfNot: true })).toEqual([expect.stringContaining(`This council isn't due to hold an election on ${MAY}`)]);
  });

  it("isn't said to vote again on a day that comes before it", async () => {
    held.day = day([{ council: "cardiff", ward: "exampleton", date: "2027-06-17" }]);
    const [line, ...more] = await told("cardiff", "Exampleton");
    expect(line).toContain("This ward has a by-election on");
    expect(line).not.toContain("votes again");
    // Its council's own day comes first, so that is told too.
    expect(more).toEqual([expect.stringContaining(`This ward votes next on ${MAY}.`)]);
  });

  it("is found where the council puts the place before the ward's name", async () => {
    held.day = day([{ council: "gloucestershire", ward: "exampleton-and-otherton", date: FEBRUARY }]);
    expect(await told("gloucestershire", "Sampleford: Exampleton & Otherton")).toEqual([expect.stringContaining(`This division has a by-election on ${FEB}`)]);
    expect(await told("gloucestershire", "Exampleton: Sampleford")).toEqual([]);
  });

  it("calls it a division at a county council", async () => {
    held.day = day([{ council: "surrey", ward: "exampleton", date: FEBRUARY }]);
    const [first, second] = await told("surrey", "Exampleton", { evenIfNot: true });
    expect(first).toContain(`This division has a by-election on ${FEB}`);
    expect(second).toContain("will replace it on 1 April 2027");
  });

  it("says as before what a council does where the list has none", async () => {
    held.day = day(undefined);
    expect(await told("cardiff", "Exampleton")).toEqual([expect.stringContaining(`This ward votes next on ${MAY}.`)]);
    expect(await told("cardiff")).toEqual([expect.stringContaining(`Next election: ${MAY}.`)]);
  });
});
