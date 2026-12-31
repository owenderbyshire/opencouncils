import { describe, expect, it, vi } from "vitest";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));

import { aboutMessages } from "@/i18n/messages/about";
import { DAILY_SEQUENCE } from "../../pipeline/sequences";
import { PARTS, partsOf } from "./data-status";

const run = (job: string, status = "ok", finishedAt = "2026-12-24 14:00:00+00") => ({ job, status, finishedAt });

describe("the daily update, as the about page puts it", () => {
  it("names no job of ours that the daily update doesn't run", () => {
    for (const job of Object.values(PARTS).flat()) expect(DAILY_SEQUENCE).toContain(job);
  });

  it("has a plain name for each part, never the job's", () => {
    for (const locale of ["en", "cy"] as const) expect(Object.keys(aboutMessages[locale].parts)).toEqual(Object.keys(PARTS));
    for (const name of Object.values(aboutMessages.en.parts)) expect(DAILY_SEQUENCE).not.toContain(name.toLowerCase());
  });

  it("speaks of gaps where one of several jobs fell short", () => {
    expect(partsOf([run("committees"), run("councillors", "partial"), run("executive-posts")])).toEqual([{ part: "people", on: "2026-12-24 14:00:00+00", result: "partial" }]);
    expect(partsOf([run("topic-briefs", "failed"), run("council-briefs")])[0].result).toBe("partial");
    expect(partsOf([run("index", "failed")])[0].result).toBe("failed");
    expect(partsOf([run("meetings"), run("cmis", "running")])[0].result).toBe("running");
    expect(partsOf([run("meetings"), run("vale", "stopped")])[0].result).toBe("stopped");
  });

  it("gives the day by which all of a part had run, and leaves out what never has", () => {
    expect(partsOf([run("meetings"), run("vale", "ok", "2026-12-20 14:00:00+00"), run("checks"), run("seed")])).toEqual([{ part: "meetings", on: "2026-12-20 14:00:00+00", result: "ok" }]);
  });
});
