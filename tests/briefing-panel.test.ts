/** What someone buying or ordering a briefing is told before they press the button. */
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it, vi } from "vitest";
import { BriefingPanel } from "@/components/briefing-panel";
import { briefingMessages } from "@/i18n/messages/briefings";
import { saleTermsMessages } from "@/i18n/messages/sale-terms";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));
vi.mock("@/lib/sales", () => ({ NEW_SALES_OFF: false }));

it("says that a very recent decision may be missing, before the order button and the payment button", () => {
  const html = renderToStaticMarkup(
    createElement(BriefingPanel, { locale: "en", u: "1", t: "x", following: ["oldham"], account: { credits: 1, spentPence: 0, orders: [] }, soon: true, status: undefined }),
  );
  const said = html.indexOf(briefingMessages.en.late);
  expect(said).toBeGreaterThan(0);
  for (const button of [briefingMessages.en.order, saleTermsMessages.en.pay]) expect(html.indexOf(button)).toBeGreaterThan(said);
});

it("offers no briefing on a council that has said no to us, even to a reader who follows it", () => {
  const html = renderToStaticMarkup(
    createElement(BriefingPanel, { locale: "en", u: "1", t: "x", following: ["cornwall"], account: { credits: 1, spentPence: 0, orders: [] }, soon: true, status: undefined }),
  );
  expect(html).toContain('value="oldham"');
  expect(html).not.toContain('value="cornwall"');
});
