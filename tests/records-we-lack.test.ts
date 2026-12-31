/** Where we don't have a council's records, its pages say only that, and where to read them. They never give the technical reason (Owen, 31 December 2026). */
import { readdirSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { ukMessages } from "@/i18n/messages/uk";
import { Rich } from "@/i18n/rich";
import { liveCouncil } from "@/lib/councils";
import { ownRecords } from "@/lib/register";
import { CURRENT_COUNCILS } from "@data/curated/councils";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));

const { notYet, readThem } = ukMessages.en.council;
const line = (id: string) => {
  const own = ownRecords(id)!;
  const html = renderToStaticMarkup(createElement(Rich, { text: `${notYet} ${readThem[own.on]}`, links: { site: own.site } }));
  return { text: html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'"), link: html.match(/href="([^"]+)"/)?.[1] };
};

describe("a council whose records we don't have", () => {
  const at = (place: string) => `We don't have this council's meetings, councillors and decisions yet. You can read them on its own ${place}.`;

  it("has the same line whatever its site answered, with a link to its own meetings", () => {
    // Its site turns us away, it doesn't answer, and the census found it but never opened it.
    expect(line("leeds")).toEqual({ text: at("meetings website"), link: "https://democracy.leeds.gov.uk" });
    expect(line("oxfordshire").text).toBe(at("meetings website"));
    // A system of its own: the page of its website that has them.
    expect(line("canterbury")).toEqual({ text: at("website"), link: "https://www.canterbury.gov.uk/councillors-and-meetings" });
    // We know only its website.
    expect(line("essex")).toEqual({ text: at("website"), link: "https://www.essex.gov.uk" });
    expect(line("east-staffordshire").text).toBe(at("website"));
  });

  it("always leads somewhere", () => {
    const without = CURRENT_COUNCILS.filter((c) => !liveCouncil(c.id));
    expect(without.length).toBeGreaterThan(100);
    expect(without.filter((c) => !ownRecords(c.id)?.site.startsWith("http")).map((c) => c.id)).toEqual([]);
  });
});

it("is never told of with a technical reason, in any page's words or in the weekly email", () => {
  const REASON = /robots|automated|bot check|firewall|our reader|readers like|turn(s|ed|ing)? (us|our|away)|block(s|ed)? (us|our|down)|let(s|ting)? (us|our)|able to read|can(no|')t read|could(n't| not) be read|been readable|form (we|OpenCouncils) can/i;
  const files = [...readdirSync("src/i18n/messages").map((f) => `src/i18n/messages/${f}`), "pipeline/jobs/digest.ts", "pipeline/lib/news.ts"];
  const words = files.flatMap((f) => [...readFileSync(f, "utf8").replace(/\/\*[^]*?\*\/|^\s*\/\/.*$/gm, "").matchAll(/"(?:[^"\\]|\\.)*"/g)].map((m) => `${f}: ${m[0]}`));
  expect(words.length).toBeGreaterThan(3000);
  expect(words.filter((w) => REASON.test(w.slice(w.indexOf(": "))))).toEqual([]);
});
