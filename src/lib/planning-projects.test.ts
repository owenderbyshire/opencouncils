import { expect, it } from "vitest";
import { askedFor, guidePath, partOf, projectsFor } from "./planning-projects";

it("every project has an address that asks for it", () => {
  for (const audience of ["home", "devel"] as const) for (const project of projectsFor(audience)) expect(askedFor(partOf(project).slice(1))).toEqual({ audience, project });
  expect(guidePath("ashford") + partOf("loft")).toBe("/planning/ashford#home/loft");
});

it("an address that names no project opens those of a home or a development, and any other opens none", () => {
  expect(["home", "devel", "home/new-homes", "check"].map(askedFor)).toEqual([
    { audience: "home", project: null },
    { audience: "devel", project: null },
    { audience: "home", project: null },
    { audience: "home", project: null },
  ]);
  expect(["", "apply", "homes", "nearby"].map(askedFor)).toEqual([null, null, null, null]);
});
