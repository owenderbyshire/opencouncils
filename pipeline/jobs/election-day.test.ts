/** The list of councils voting on the next election day, read again each night. The wards are made up. */
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { REGISTER } from "../../data/curated/councils";
import { ELECTION_DAY } from "../../data/curated/elections";
import type { JobContext } from "../lib/job";
import type { RawElection } from "../sources/every-election";
import { electionDayJob, type ElectionDayState } from "./election-day";

const COUNCILS = REGISTER.filter((c) => c.current && c.code).slice(0, 20);

/** Runs the job on a list of these councils, with that many held from before. */
async function night(listed: typeof COUNCILS, held: typeof COUNCILS | null, args: Record<string, string | boolean> = {}) {
  const file = join(mkdtempSync(join(tmpdir(), "election-day-")), "saved.json");
  const raw = listed.map((c) => ({
    election_id: `local.${c.id}.${ELECTION_DAY}`,
    poll_open_date: ELECTION_DAY,
    children: [`local.${c.id}.exampleton.${ELECTION_DAY}`],
    voting_system: { slug: "FPTP" },
    cancelled: false,
    deleted: false,
    organisation: { official_identifier: c.code!, organisation_type: "local-authority" },
  }));
  writeFileSync(file, JSON.stringify({ results: raw satisfies RawElection[] }));
  let state: ElectionDayState | null = held && { date: ELECTION_DAY, readAt: "2026-12-29T09:00:00.000Z", councils: Object.fromEntries(held.map((c) => [c.id, { id: "", wards: 1, system: "fptp" as const }])) };
  const warnings: string[] = [];
  const ctx = { args: { file, ...args }, warn: (w: string) => warnings.push(w), count: () => {}, getState: async () => state, setState: async (_: string, value: ElectionDayState) => void (state = value) };
  const error = await electionDayJob.run(ctx as unknown as JobContext).then(
    () => null,
    (e: Error) => e.message,
  );
  return { error, warnings, councils: Object.keys(state?.councils ?? {}).length };
}

describe("the list of councils voting", () => {
  it("takes the place of the one held", async () => {
    expect(await night(COUNCILS, null)).toEqual({ error: null, warnings: [], councils: 20 });
    expect(await night(COUNCILS, COUNCILS.slice(0, 5))).toEqual({ error: null, warnings: [], councils: 20 });
  });

  it("names the few that have left it", async () => {
    const r = await night(COUNCILS.slice(2), COUNCILS);
    expect([r.error, r.councils]).toEqual([null, 18]);
    expect(r.warnings).toEqual([`no longer on the list: ${COUNCILS.slice(0, 2).map((c) => c.id).sort().join(", ")}`]);
  });

  it("is kept as it was when more have, until somebody has looked", async () => {
    const r = await night(COUNCILS.slice(4), COUNCILS);
    expect(r.error).toMatch(/^4 councils held are missing from the new list of 16 .*nothing changed/);
    expect(r.councils).toBe(20);
    expect(await night(COUNCILS.slice(4), COUNCILS, { fewer: true })).toMatchObject({ error: null, councils: 16 });
  });
});
