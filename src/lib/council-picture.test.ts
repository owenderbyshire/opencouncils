import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it, vi } from "vitest";
import { councilPicture } from "./council-picture";
import { PARTY_COLOURS } from "./og/party-colours";
import { partyBalance, type OwnLine } from "./party-balance";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));

const own = (...lines: Array<[string | null, string, number]>): OwnLine[] => lines.map(([partyId, label, seats]) => ({ ward: "a-ward", partyId, label, seats }));
const yearly = (seats: number, ...lines: Array<[string | null, string | null, number]>) => ({ year: 2026, seats, control: null, parties: lines.map(([partyId, label, n]) => ({ partyId, label, seats: n })) });

describe("a council's picture", () => {
  it("gives every seat, who has the most, and where and when that comes from", () => {
    const b = partyBalance({
      council: { id: "kent", mayor: false },
      own: own(["reform", "Reform UK", 6], ["ld", "Liberal Democrat", 3], [null, "Example Residents", 1]),
      ownReadOn: "2026-12-27",
      yearly: yearly(11, ["reform", null, 7], ["ld", null, 4]),
    })!;
    expect(councilPicture("en", b)).toEqual({
      seats: 11,
      groups: [
        { label: "Liberal Democrat", seats: 3, colour: "ld" },
        { label: "Example Residents", seats: 1, colour: "ind" },
        { label: "Reform UK", seats: 6, colour: "reform" },
        { label: "Empty or unknown", seats: 1, colour: null },
      ],
      key: [
        { label: "Liberal Democrat", seats: 3, colour: "ld" },
        { label: "Example Residents", seats: 1, colour: "ind" },
        { label: "Reform UK", seats: 6, colour: "reform" },
        { label: "Empty or unknown", seats: 1, colour: null },
      ],
      balance: "Reform UK has a majority, with 6 of the 11 seats.",
      source: "Seats: the council's own list, read on 27 December 2026",
    });
  });

  it("names local groups together where there isn't room for each, and still draws every seat", () => {
    const b = partyBalance({
      council: { id: "kent", mayor: false },
      own: own(["lab", "Labour", 2], ["con", "Conservative", 9], ["ld", "Liberal Democrat", 2], ["green", "Green", 1], ["ind", "Independent", 1], [null, "Example Residents", 3], [null, "Example First", 2]),
      ownReadOn: "2026-12-27",
      yearly: yearly(20, ["con", null, 20]),
    })!;
    const p = councilPicture("en", b);
    expect(p.key.map((g) => `${g.label} ${g.seats}`)).toEqual(["Labour 2", "Green 1", "Liberal Democrat 2", "Independent 1", "2 other groups 5", "Conservative 9"]);
    expect(p.groups).toHaveLength(7);
    expect(p.groups.reduce((n, g) => n + g.seats, 0)).toBe(20);
  });

  it("credits the yearly count, and never calls its independents and local groups one group", () => {
    const b = partyBalance({ council: { id: "barnsley", mayor: false }, own: [], ownReadOn: null, yearly: yearly(10, ["ind", null, 8], ["lab", null, 2]) })!;
    const p = councilPicture("en", b);
    expect(p.key.map((g) => g.label)).toEqual(["Labour", "Independent or other"]);
    expect(p.balance).toBeNull();
    expect(p.source).toBe("Seats: Open Council Data UK, after the May 2026 elections");
  });

  it("has the colours the pages use", () => {
    const css = readFileSync(path.resolve(import.meta.dirname, "../app/globals.css"), "utf8");
    // The light set comes first in the file.
    const light = new Map<string, string>();
    for (const [, id, hex] of css.matchAll(/--party-([a-z]+): (#[0-9a-f]{6});/g)) if (!light.has(id)) light.set(id, hex);
    for (const [id, hex] of Object.entries(PARTY_COLOURS)) expect(`${id} ${light.get(id)}`).toBe(`${id} ${hex}`);
  });
});

describe("the picture a shared link shows", () => {
  const pictureOf = async (p: string, shareImage = false) => {
    const { pageMetadata } = await import("./metadata");
    const images = pageMetadata({ locale: "en", path: p, title: "A title", shareImage }).openGraph?.images as Array<{ url: string; alt: string }>;
    return images[0];
  };

  it("is the council's own on all its pages, a meeting's own on a meeting's, and the site's elsewhere", async () => {
    expect(await pictureOf("/kent")).toMatchObject({ url: "https://www.opencouncils.com/kent/opengraph-image", alt: "Kent County Council: its seats by party" });
    expect((await pictureOf("/kent/councillors/12")).url).toBe("https://www.opencouncils.com/kent/opengraph-image");
    expect((await pictureOf("/councils/barnsley")).url).toBe("https://www.opencouncils.com/councils/barnsley/opengraph-image");
    expect((await pictureOf("/kent/meetings/34", true)).url).toBe("https://www.opencouncils.com/kent/meetings/34/opengraph-image");
    for (const p of ["/", "/councils", "/topics/housing", "/planning/kent", "/councils/not-a-council"]) expect((await pictureOf(p)).url).toBe("https://www.opencouncils.com/site-card");
  });
});
