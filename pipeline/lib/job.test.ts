import { afterEach, describe, expect, it, vi } from "vitest";

/** Stands in for the database: keeps what a run saves with its own record. */
const saved = vi.hoisted(() => [] as { stats?: Record<string, unknown> }[]);
vi.mock("../../src/db/client", () => ({
  createDb: () => ({
    db: {
      insert: () => ({ values: () => ({ returning: async () => [{ id: 1 }] }) }),
      update: () => ({ set: (row: object) => ({ where: async () => void saved.push(row) }) }),
    },
  }),
}));

const { PartialFailure, runJob } = await import("./job");

describe("a job that writes to readers", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
    saved.length = 0;
  });

  async function log(quiet: boolean) {
    vi.stubEnv("DATABASE_URL", "postgres://made-up");
    vi.stubEnv("GITHUB_ACTIONS", "true");
    const said: string[] = [];
    for (const level of ["log", "error"] as const) vi.spyOn(console, level).mockImplementation((...a) => void said.push(a.join(" ")));
    await runJob(
      {
        name: "digest",
        description: "",
        quiet,
        run: async (ctx) => {
          ctx.count("sent", 4312);
          throw new PartialFailure("Some weekly emails were not sent: 422 validation_error");
        },
      },
      {},
      new Set(),
    );
    return said.join("\n");
  }

  it("keeps how many there are out of the public log, and in the run's own record", async () => {
    const said = await log(true);
    expect(said).not.toContain("4312");
    expect(said).toContain("digest: partial");
    expect(said).toContain("422 validation_error");
    expect(saved[0].stats).toMatchObject({ sent: 4312 });
    expect(await log(false)).toContain("4312");
  });
});
