import { and, eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { agendaItems, decisions, documents, meetings } from "../../src/db/schema";
import { nights } from "../lib/nights.fixture";
import { strayCodesJob } from "./stray-codes";

/** What each council's records held before the reader knew every code, with made-up words. */
describe.skipIf(!process.env.TEST_DATABASE_URL)("codes left in the texts held", () => {
  const site = nights("stray_codes_test");
  const councilId = "cardiff";
  const READ = new Date("2026-11-02T00:00:00Z");
  /** A table read from a PDF, whose first year is empty for one of the fees. */
  const FEES = "\uf0b7   The fees &#xD83D;are:\n\nPermit              2026       2027\nNew permit                     48.50\n   Renewal          20.00      21.00";
  const PLAIN = "Agreed:  to note the report.\n\n\n(9)    A line with wide spaces, by Ørsted & Co.";

  beforeEach(async () => {
    await site.clear();
    const db = site.db();
    await db.insert(meetings).values([
      { councilId, id: 1, committeeId: 1, date: "2026-11-01", location: 'Council Chamber, Town Hall, and <a href="https://www.youtube.com/user/Example"> YouTube  </a>', detailFetchedAt: READ },
      { councilId, id: 2, committeeId: 1, date: "2026-11-02", location: "Committee  Room 1", detailFetchedAt: READ },
      { councilId: "leeds", id: 1, committeeId: 1, date: "2026-11-01", location: "Room <br>1", detailFetchedAt: READ },
    ]);
    await db.insert(agendaItems).values([
      { councilId, id: 11, meetingId: 1, seq: 1, title: "Land at Example Road,<br/>Exampleton", minutes: "Resolved that:\n\n&Oslash; officers report back;\n\n&sect; it is kept at 20&deg;C.", agendaText: "\uf0a7 A plan" },
      { councilId, id: 21, meetingId: 2, seq: 1, title: "Budget (A<B) update", minutes: PLAIN },
      { councilId, id: 22, meetingId: 2, seq: 2, title: "Fees", minutes: FEES },
      { councilId: "leeds", id: 11, meetingId: 1, seq: 1, title: "Title", minutes: "&Oslash; Other" },
    ]);
    await db.insert(decisions).values([
      { councilId, meetingId: 1, agendaItemId: 11, text: "Resolved that:\n\n&Oslash; officers report back" },
      { councilId, meetingId: 2, agendaItemId: 21, text: PLAIN },
    ]);
    await db.insert(documents).values([{ councilId, id: 5, meetingId: 1, title: "Appendix&nbsp;A", url: "https://example.gov.uk/a.pdf", text: "&Oslash; in a report" }]);
  });

  const held = async () => {
    const db = site.db();
    const of = <T extends { councilId: unknown }>(rows: T[]) => rows.filter((r) => r.councilId === councilId);
    return {
      places: of(await db.select().from(meetings).orderBy(meetings.id)).map((m) => m.location),
      items: of(await db.select().from(agendaItems).orderBy(agendaItems.id)).map((i) => [i.title, i.agendaText, i.minutes]),
      decided: of(await db.select().from(decisions).orderBy(decisions.agendaItemId)).map((d) => d.text),
      papers: of(await db.select().from(documents)).map((d) => [d.title, d.text]),
    };
  };

  it("are read, and texts without one are left letter for letter", async () => {
    // No meeting is marked as read again, so no email takes it for news.
    expect(await site.changedBy(strayCodesJob, { council: councilId })).toEqual([]);
    expect(await held()).toEqual({
      places: ["Council Chamber, Town Hall, and YouTube", "Committee  Room 1"],
      items: [
        ["Land at Example Road, Exampleton", "• A plan", "Resolved that:\n\n• officers report back;\n\n• it is kept at 20°C."],
        ["Budget (A<B) update", null, PLAIN],
        ["Fees", null, "• The fees are:\n\nPermit              2026       2027\nNew permit                     48.50\n   Renewal          20.00      21.00"],
      ],
      decided: ["Resolved that:\n\n• officers report back", PLAIN],
      papers: [["Appendix A", "&Oslash; in a report"]],
    });
    const [other] = await site.db().select().from(agendaItems).where(and(eq(agendaItems.councilId, "leeds"), eq(agendaItems.id, 11)));
    expect(other.minutes).toBe("&Oslash; Other");
    // The pages of both meetings are made again.
    expect([...site.touched].sort()).toEqual(["meeting:cardiff:1", "meeting:cardiff:2", "meetings"]);
  });

  it("are looked for once at each council, and only counted when trying", async () => {
    const before = await held();
    await site.changedBy(strayCodesJob, { council: councilId, dry: true });
    expect(await held()).toEqual(before);
    await site.changedBy(strayCodesJob, { council: councilId });
    const after = await held();
    await site.db().update(meetings).set({ location: "Room <br>2" }).where(and(eq(meetings.councilId, councilId), eq(meetings.id, 2)));
    await site.changedBy(strayCodesJob, { council: councilId });
    expect((await held()).places).toEqual([after.places[0], "Room <br>2"]);
  });
});
