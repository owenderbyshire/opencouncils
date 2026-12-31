import { beforeEach, describe, expect, it, vi } from "vitest";
import { scotlandFigures, type CensusAreasState } from "./census-areas";

const web = vi.hoisted(() => ({ asked: [] as string[], answer: undefined as unknown as (url: string) => unknown }));
vi.mock("../lib/http", () => ({
  fetchBytes: async (url: string) => {
    web.asked.push(url);
    return web.answer(url);
  },
  fetchText: async () => ({ ok: false, error: "not asked in this test" }),
}));

const held = {
  councils: { E06000030: { name: "Example District", figures: { owned: 60 } }, S12000033: { name: "Example City", figures: { owned: 55 } }, S12000034: { name: "Exampleshire", figures: { owned: 70 } } },
  nations: { E92000001: { name: "England", figures: { owned: 62 } }, S92000003: { name: "Scotland", figures: { owned: 63 } } },
} as unknown as CensusAreasState;

describe("Scotland's census, when its files can't be read", () => {
  const said: string[] = [];
  const ctx = { warn: (m: string) => void said.push(m) };
  beforeEach(() => {
    web.asked.length = said.length = 0;
    web.answer = (url) => (url.includes("nrscotland.gov.uk") ? { ok: false, error: "closed by the robots.txt of www.nrscotland.gov.uk" } : { ok: true, bytes: new Uint8Array() });
  });

  it("keeps Scotland's figures as they were, so that England's and Wales's new ones can still be stored", async () => {
    expect(await scotlandFigures(ctx, held)).toEqual({ councils: { S12000033: held.councils.S12000033, S12000034: held.councils.S12000034 }, nation: held.nations.S92000003 });
    expect(said).toEqual(["Scotland's census could not be read (closed by the robots.txt of www.nrscotland.gov.uk); keeping the 2 councils held"]);
  });

  it("asks for nothing more once the first file is closed", async () => {
    await scotlandFigures(ctx, held);
    expect(web.asked).toHaveLength(1);
  });

  it("leaves a gap where nothing was held", async () => {
    expect(await scotlandFigures(ctx, null)).toEqual({ councils: {}, nation: null });
  });
});
