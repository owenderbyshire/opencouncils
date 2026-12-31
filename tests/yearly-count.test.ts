/**
 * Who sits on a council whose own list we don't have, from Open Council Data UK's yearly count: each group under its own
 * name, and an empty seat as empty. Such a seat was counted with the independents, so Dacorum's 11 showed as 12.
 */
import { createElement } from "react";
import { prerender } from "react-dom/static";
import { describe, expect, it, vi } from "vitest";
import { PartyBalance } from "@/components/outside";
import { yearlyParts } from "@/components/seats";

const held = vi.hoisted(() => ({ yearly: null as unknown }));
vi.mock("next/root-params", () => ({ lang: async () => "en" }));
vi.mock("@/data/outside", async () => ({ ...(await import("@/lib/composition")), getComposition: async () => held.yearly, getClimate: async () => null, getWdtkUrl: async () => null }));

const line = (label: string, partyId: string | null, seats: number) => ({ label, partyId, seats });
const count = (...parties: ReturnType<typeof line>[]) => ({ councilId: "testshire", year: 2026, seats: parties.reduce((n, p) => n + p.seats, 0), parties, control: null });
const split = (...parties: ReturnType<typeof line>[]) => yearlyParts("en", count(...parties), "Empty or unknown").map((p) => [p.label, p.seats]);

describe("a yearly count", () => {
  it("names each local group and small party", () => {
    expect(split(line("Labour", "lab", 24), line("Liberal Democrat", "ld", 19), line("Conservative", "con", 3), line("Restore Britain", null, 1))).toEqual([
      ["Labour", 24],
      ["Conservative", 3],
      ["Liberal Democrat", 19],
      ["Restore Britain", 1],
    ]);
    expect(split(line("Testshire First", null, 6), line("Independent", "ind", 4), line("Our Test Village", null, 2), line("Green", "green", 1))).toEqual([
      ["Green", 1],
      ["Independent or other", 4],
      ["Testshire First", 6],
      ["Our Test Village", 2],
    ]);
  });

  it("keeps an empty seat apart from the independents, and adds up to every seat", () => {
    const parties = [line("Conservative", "con", 18), line("Liberal Democrat", "ld", 17), line("Independent", "ind", 11), line("Labour", "lab", 4), line("Vacant", null, 1)];
    expect(split(...parties)).toEqual([
      ["Labour", 4],
      ["Conservative", 18],
      ["Liberal Democrat", 17],
      ["Independent or other", 11],
      ["Empty or unknown", 1],
    ]);
    const parts = yearlyParts("en", count(...parties), "Empty or unknown");
    expect(parts.reduce((n, p) => n + p.seats, 0)).toBe(51);
    expect(parts.at(-1)!.colour).not.toBe(parts.at(-2)!.colour);
  });

  it("is what the council's page shows", async () => {
    held.yearly = count(line("Conservative", "con", 6), line("Vacant", null, 2), line("Independent", "ind", 2));
    const { prelude } = await prerender(createElement(PartyBalance, { locale: "en", councilId: "testshire", name: "Testshire Council" }));
    const text = (await new Response(prelude as ReadableStream).text()).replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
    expect(text).toContain("The Conservatives have a majority.");
    expect(text).toContain("Conservative 6 Independent or other 2 Empty or unknown 2");
  });
});
