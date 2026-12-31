/** The postcode data has three owners, who ask for their own words wherever it is used: https://www.ons.gov.uk/methodology/geography/licences */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { common } from "@/i18n/messages/common";
import { dataMessages } from "@/i18n/messages/data";
import { ukMessages } from "@/i18n/messages/uk";
import { Rich } from "@/i18n/rich";
import { POSTCODE_LIST_YEAR } from "@/lib/postcode-data";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));

const OWNERS = [`OS data © Crown copyright and database right ${POSTCODE_LIST_YEAR}`, `Royal Mail data © Royal Mail copyright and database right ${POSTCODE_LIST_YEAR}`];

describe("the postcode data", () => {
  it("is credited in its owners' words under a postcode's answer", () => {
    const links = { pcio: "https://postcodes.io", ogl: common.en.footer.licenceUrl };
    const shown = renderToStaticMarkup(createElement(Rich, { text: ukMessages.en.find.source, links }));
    const words = shown.replace(/<[^>]+>/g, "");
    expect(words).toContain("Source: Office for National Statistics licensed under the Open Government Licence v.3.0.");
    for (const owner of OWNERS) expect(words).toContain(`Contains ${owner}.`);
    expect([...shown.matchAll(/href="([^"]+)"/g)].map((m) => m[1])).toEqual(["https://postcodes.io", "https://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/"]);
  });

  it("is credited where the site says what may be reused", () => {
    for (const owner of OWNERS) expect(dataMessages.en.licence).toContain(owner);
  });
});
