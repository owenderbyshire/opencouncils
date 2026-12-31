/**
 * A councillor's page finds the agenda items that name them through an index of the words each holds
 * (`agenda_items_words_idx`). Whatever the index missed, the page would leave out without a sign of it. So this asks for a
 * councillor by every way that papers write a name (src/lib/mentions.test.ts). The people and subjects are made up.
 */
import { describe, expect, it, vi } from "vitest";
import { getCouncillor } from "@/data/council";
import * as schema from "@/db/schema";
import { nights } from "../pipeline/lib/nights.fixture";

const site = vi.hoisted(() => ({ db: null as unknown }));
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
vi.mock("@/db", () => ({ getDb: () => site.db }));

/** Each councillor, and lines that name them. */
const NAMED: Array<{ name: string; lines: string[] }> = [
  {
    name: "Ann Example",
    lines: [
      "Councillor Example", "Councillor Ann Example", "Cllr. Example", "Cllr.Example", "CllrExample", "COUNCILLOR A.EXAMPLE", "CouncillorExample",
      "Alderman Example", "Cynghorydd Example", "Councillors Sample and Example", "Cllrs Sample, Test and A Example", "Cllr Ann Example/Cllr Bo Sample",
    ],
  },
  { name: "Ben O'Sample", lines: ["Councillor O'Sample", "Cllr Ben O’Sample", "Councillor OSample", "CllrO'Sample"] },
  { name: "Zoë Émilé", lines: ["Cllr Zoë Émilé", "Councillor Émilé"] },
  { name: "Cara Test-Case", lines: ["Cllr Test-Case", "Councillor C Test-Case"] },
  { name: "Dee Mayor", lines: ["Councillor Mayor", "CLLR DEE MAYOR"] },
];
const ELSEWHERE = ["Ann Example, Head of Finance", "An example of a councillor's work", "Councillor Counterexample", "Repairs to the hall"];

describe.skipIf(!process.env.TEST_DATABASE_URL)("the agenda items that name a councillor", () => {
  const night = nights("named_in_agendas_test");

  it("are found however the papers write the name, in the title or in the agenda", async () => {
    const db = night.db();
    site.db = db;
    const at = { councilId: "kent" };
    await db.insert(schema.committees).values({ ...at, id: 1, nameEn: "Council" });
    await db.insert(schema.meetings).values({ ...at, id: 1, committeeId: 1, date: "2026-11-12" });
    await db.insert(schema.councillors).values(NAMED.map((p, i) => ({ ...at, id: i + 1, name: `Councillor ${p.name}`, current: true })));
    const items = [...NAMED.flatMap((p, i) => p.lines.map((line) => ({ who: i + 1, line }))), ...ELSEWHERE.map((line) => ({ who: 0, line }))];
    await db.insert(schema.agendaItems).values(
      items.flatMap(({ line }, i) => [
        { ...at, id: 2 * i + 1, meetingId: 1, seq: 2 * i, title: "New bridge over the river", agendaText: `The report is attached.\n${line} to report back on the bridge` },
        { ...at, id: 2 * i + 2, meetingId: 1, seq: 2 * i + 1, title: `New bridge over the river: ${line} to report back`, agendaText: null },
      ]),
    );
    for (const [i, p] of NAMED.entries()) {
      const found = (await getCouncillor("kent", i + 1))!;
      const expected = items.flatMap((x, n) => (x.who === i + 1 ? [2 * n + 1, 2 * n + 2] : []));
      expect(found.mentions.map((m) => m.itemId).sort((a, b) => a - b), p.name).toEqual(expected);
      expect(found.found.mentions, p.name).toBe(expected.length);
    }
  });
});
