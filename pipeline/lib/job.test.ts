import { describe, expect, it } from "vitest";
import { forPublicLog } from "./job";

describe("forPublicLog", () => {
  it("leaves out the rows a failed query was saving", () => {
    const err = new Error("Failed query: insert into x\nparams: 1 High Street", { cause: Object.assign(new Error("ON CONFLICT DO UPDATE command cannot affect row a second time"), { code: "21000" }) });
    expect(forPublicLog(err)).toBe("Failed query: 21000 ON CONFLICT DO UPDATE command cannot affect row a second time");
  });
});
