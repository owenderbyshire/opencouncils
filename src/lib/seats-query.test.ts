import { describe, expect, it } from "vitest";
import { MAYOR_IN_NAME } from "./seats-query";

describe("an elected mayor on a council's list of councillors", () => {
  // Postgres reads this pattern, so it keeps to what both engines understand. The names are made up.
  const mayor = (name: string) => new RegExp(MAYOR_IN_NAME, "i").test(name);
  it("is known by the title in front of the name, whatever ward the list gives", () => {
    for (const n of ["Mayor Ann Example", "The Mayor Ann Example", "Elected Mayor Ann Example", "Directly Elected Mayor Ann Example", "Executive Mayor Ann Example", "City Mayor Ann Example"]) expect(mayor(n), n).toBe(true);
  });
  it("isn't someone called Mayor, nor a civic mayor or a deputy", () => {
    for (const n of ["Ann Mayor", "Mayor, Ann", "Deputy Mayor Ann Example", "Lord Mayor Ann Example", "The Mayor, Councillor Ann Example", "Ann Mayor-Example", "Mayor"]) expect(mayor(n), n).toBe(false);
  });
});
