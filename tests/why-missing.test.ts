/** The page of a council we hold no records for says why, where we know, and sends the reader to the council's own meetings. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { Rich } from "@/i18n/rich";
import { ukMessages } from "@/i18n/messages/uk";
import { whyMissing } from "@/lib/register";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));

const line = (id: string) => {
  const m = whyMissing(id)!;
  const html = renderToStaticMarkup(createElement(Rich, { text: ukMessages.en.council.missing[m.why], links: { site: m.site } }));
  return { text: html.replace(/<[^>]+>/g, "").replace(/&#x27;/g, "'"), link: html.match(/href="([^"]+)"/)?.[1] };
};

describe("why a council's records are missing", () => {
  it("says that a site keeps automated readers out, and leads to it", () => {
    expect(line("leeds")).toEqual({
      text: "This council's meetings website doesn't let automated readers like ours in, so its meetings, councillors and decisions are missing here. You can read them on its own meetings website.",
      link: "https://democracy.leeds.gov.uk",
    });
    expect(line("essex")).toMatchObject({ text: expect.stringContaining("This council's website doesn't let automated readers"), link: "https://www.essex.gov.uk" });
  });

  it("does not call silence or a fault a refusal", () => {
    for (const id of ["oxfordshire", "york"]) expect(line(id).text).toContain("doesn't work for our reader");
  });

  it("leads to a council's own system, and to no address that has gone", () => {
    expect(line("canterbury")).toMatchObject({ text: expect.stringContaining("in a way of its own"), link: "https://www.canterbury.gov.uk/councillors-and-meetings" });
    expect(line("highland")).toMatchObject({ text: expect.stringContaining("in a way of its own"), link: "https://www.highland.gov.uk/meetings" });
  });

  it("claims nothing about a council it knows nothing of", () => {
    expect(whyMissing("east-staffordshire")).toBeNull();
  });
});
