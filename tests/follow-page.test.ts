/** What /follow and the About page say can be bought, and who may ask for same-day alerts. Made-up readers. */
import { createElement, type ReactElement } from "react";
import { prerender } from "react-dom/static";
import { beforeEach, expect, it, vi } from "vitest";

const now = vi.hoisted(() => ({
  needsMonitor: true,
  freeUntil: null as string | null,
  monitor: null as { plan: string; status: string; councils: string[]; paidUntil: string | null } | null,
  salesOff: false,
  instant: false,
  councils: ["oldham"],
}));
vi.mock("server-only", () => ({}));
vi.mock("next/root-params", () => ({ lang: async () => "en" }));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
vi.mock("@/lib/sales", () => ({ get NEW_SALES_OFF() { return now.salesOff; } }));
vi.mock("@/lib/monitors/stripe", () => ({ MONITOR_PAYMENTS: true, STRIPE_READY: true }));
vi.mock("@/lib/briefings/stripe", () => ({ BRIEFING_PAYMENTS: true }));
vi.mock("@/data/monitors", () => ({ sameDayNeedsMonitor: async () => now.needsMonitor, freeAlertsUntil: async () => now.freeUntil, getMonitor: async () => now.monitor }));
vi.mock("@/data/briefings", () => ({ getBriefingAccount: async () => ({ credits: 0, spentPence: 0, orders: [] }) }));
vi.mock("@/data/council", () => ({ papersHeld: async () => ({ oldham: { agendas: true, minutes: true }, cornwall: { agendas: true, minutes: true } }), pipelineStatus: async () => [] }));
vi.mock("@/data/forward-plans", () => ({ forwardPlanCoverage: async () => [] }));
vi.mock("@/data/subscribers", () => ({ getSubscriber: async () => ({ id: "r1", status: "active", councils: now.councils, topics: [], keywords: [], instant: now.instant }) }));
vi.mock("@/app/[lang]/follow/actions", () => ({ saveChoicesAction: async () => null, subscribeAction: async () => null }));
vi.stubEnv("EMAIL_TOKEN_SECRET", "s".repeat(40));

const { emailToken } = await import("@/lib/email/token");
const { default: FollowPage } = await import("@/app/[lang]/follow/page");
const { default: AboutPage } = await import("@/app/[lang]/about/page");

async function render(element: ReactElement): Promise<string> {
  const { prelude } = await prerender(element);
  return (await new Response(prelude as ReadableStream).text()).replace(/&#x27;/g, "'");
}
/** /follow as a reader sees it at an address. */
const page = (query: Record<string, string> = {}) => render(createElement(FollowPage as never, { searchParams: Promise.resolve(query) }));
const mine = { u: "r1", t: emailToken("manage", "r1")! };
const BOX = 'name="instant"';

beforeEach(() => void Object.assign(now, { needsMonitor: true, freeUntil: null, monitor: null, salesOff: false, instant: false, councils: ["oldham"] }));

it("shows a visitor no price, says how to buy and leads to the terms of sale", async () => {
  const html = await page();
  expect(html).toContain("you need a council monitor.");
  expect(html).toContain("sign up for the free email first");
  expect(html).toContain('href="/follow/terms#monitors"');
  expect(html).not.toContain(BOX);
  expect(html).not.toContain("£");
});

it("offers same-day alerts to everyone while they are free", async () => {
  Object.assign(now, { needsMonitor: false, salesOff: true });
  const html = await page();
  expect(html).toContain(BOX);
  expect(html).not.toContain("£");
});

it("offers them to a reader who has a plan, or had them before monitors went on sale", async () => {
  now.monitor = { plan: "one", status: "active", councils: ["oldham"], paidUntil: null };
  expect(await page(mine)).toMatch(/name="instant"[\s\S]*Part of your plan\./);
  Object.assign(now, { monitor: null, freeUntil: "2027-03-28" });
  expect(await page(mine)).toMatch(/name="instant"[\s\S]*Free for you until 28 March 2027/);
});

it("leads any other reader to the order form on their own page", async () => {
  now.instant = true;
  const html = await page(mine);
  expect(html).not.toContain(BOX);
  expect(html).not.toContain("sign up for the free email first");
  expect(html).toContain('href="#monitor"');
  expect(html).toContain('id="monitor"');
});

it("offers no monitor while sales are stopped", async () => {
  now.salesOff = true;
  expect(await page()).not.toContain("£");
  for (const query of [{}, mine]) {
    const html = await page(query);
    expect(html).toContain("New monitors aren't on sale at the moment.");
    expect(html).not.toMatch(/id="monitor"|To buy one|href="(#|\/follow\/terms#monitors)/);
  }
});

it("has the order forms on the page that opens once an address is confirmed", async () => {
  const html = await page({ ...mine, confirmed: "1" });
  expect(html).toContain("You're signed up.");
  for (const form of ['id="monitor"', 'id="briefings"']) expect(html).toContain(form);
  expect(html).not.toContain('name="email"');
});

it("says when the list had no room for everything just confirmed, with the way to change it", async () => {
  const html = await page({ ...mine, confirmed: "1", full: "1" });
  expect(html).toContain("It has room for 50 councils and 10 words or phrases.");
  expect(html).toContain(`href="/follow?u=r1&amp;t=${encodeURIComponent(mine.t)}">Change your list</a>`);
  expect(await page({ ...mine, confirmed: "1" })).not.toContain("Your list was full");
  expect(await page({ confirmed: "1", full: "1" })).not.toContain("Your list was full");
});

it("says after a sign-up who the email is from, and what to do when it lands in junk", async () => {
  const sent = await page({ sent: "1" });
  expect(sent).toContain("Check your inbox for an email from alerts@opencouncils.com.");
  expect(sent).toMatch(/Look in your junk or spam folder\.[^<]*mark it as “Not spam”/);
  expect(sent).not.toContain("{sender}");
  const confirmed = await page({ ...mine, confirmed: "1" });
  expect(confirmed).toContain("add alerts@opencouncils.com to your contacts.");
  expect(confirmed).not.toContain("junk");
  vi.stubEnv("ALERTS_FROM", "Another Name <another@example.test>");
  expect(await page({ sent: "1" })).toContain("an email from another@example.test.");
  vi.stubEnv("ALERTS_FROM", "");
});

it("says on the About page that there is something to buy, only while there is", async () => {
  const about = () => render(createElement(AboutPage as never));
  expect(await about()).toMatch(/We also sell extras[\s\S]*href="\/follow\/terms"/);
  now.salesOff = true;
  expect(await about()).not.toContain("We also sell");
});

it("offers no emails about a council that has said no to us, and no monitor for it, even to a reader who follows it", async () => {
  now.councils = ["cornwall", "oldham"];
  for (const html of [await page(), await page(mine)]) {
    expect(html).toContain('value="oldham"');
    expect(html).not.toContain('value="cornwall"');
  }
});
