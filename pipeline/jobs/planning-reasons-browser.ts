/**
 * Read-only: opens one refused application's public page per council in a browser, under our own name, and prints which
 * calls the page makes to list its documents. Stops at any challenge. Stores nothing.
 *
 *   pnpm pipeline planning-reasons-browser --council ashford,epping-forest,reading
 */
import { chromium } from "@playwright/test";
import { sql } from "drizzle-orm";
import { USER_AGENT } from "../lib/http";
import type { Job } from "../lib/job";
import { argString } from "../lib/util";
import { ARCUS_AUTHORITIES, arcusPermission } from "./arcus";

/** The log is public: no house numbers or postcodes. */
const mask = (t: string) => t.replace(/\b[A-Z]{1,2}\d[A-Z\d]?\s*\d[A-Z]{2}\b/g, "#").replace(/\b\d{1,3}[a-zA-Z]?(?= [A-Z][a-z])/g, "#");

export const planningReasonsBrowserJob: Job = {
  name: "planning-reasons-browser",
  description: "Read-only: how planning registers list an application's documents",
  async run(ctx) {
    const browser = await chromium.launch();
    try {
      await Promise.all(
        (argString(ctx.args, "council") ?? "ashford,epping-forest,reading").split(",").map(async (id) => {
          const a = ARCUS_AUTHORITIES.find((x) => x.id === id);
          if (!a || (await arcusPermission(a)) !== "allowed") return ctx.log(`${id}: not open to us`);
          const [r] = await ctx.db.execute<{ reference: string; url: string }>(sql`
            select reference, url from planning_applications where authority = ${id} and decision ~* 'refus' and decided_date < '2026-12-01'
            and url is not null order by decided_date desc limit 1`);
          const page = await (await browser.newContext({ userAgent: USER_AGENT, locale: "en-GB" })).newPage();
          page.on("response", async (res) => {
            if (!/\/aura\?|webruntime|apexremote/.test(res.url())) return;
            const sent = new URLSearchParams(res.request().postData() ?? "").get("message") ?? "";
            const body = await res.text().catch(() => "");
            let acts: Array<{ descriptor: string; params: unknown }> = [];
            let got: Array<{ state: string; returnValue: unknown }> = [];
            try {
              acts = JSON.parse(sent).actions;
              got = JSON.parse(body).actions;
            } catch {
              return;
            }
            acts.forEach((x, i) => {
              const p = JSON.stringify(x.params);
              if (/ApexAction|apex:|file|document/i.test(x.descriptor + p)) ctx.log(`${id}: CALL ${x.descriptor} ${mask(p).slice(0, 500)} => ${got[i]?.state} ${mask(JSON.stringify(got[i]?.returnValue ?? "")).slice(0, 1200)}`);
            });
          });
          try {
            const first = await page.goto(r.url, { waitUntil: "domcontentloaded", timeout: 40_000 });
            await page.waitForTimeout(9_000);
            const tabs = await page.locator('[role="tab"], button, a').allInnerTexts();
            ctx.log(`${id}: PAGE ${r.reference} ${first?.status()} title "${await page.title()}" controls ${[...new Set(tabs.map((t) => t.trim()).filter(Boolean))].join(" | ").slice(0, 700)}`);
            const files = page.locator('[role="tab"], button, a').filter({ hasText: /document|files|plans/i });
            for (let i = 0; i < Math.min(await files.count(), 2); i++) {
              await files.nth(i).click({ timeout: 5_000 }).catch(() => {});
              await page.waitForTimeout(6_000);
            }
            const links = await page.locator('a[href*="download"], a[href*="document"], a[href*="file"]').evaluateAll((l) => l.slice(0, 6).map((x) => `${(x as HTMLAnchorElement).innerText} ${(x as HTMLAnchorElement).href}`));
            ctx.log(`${id}: LINKS ${mask(links.join(" | "))}`);
          } catch (e) {
            ctx.log(`${id}: ${(e as Error).message.slice(0, 200)}`);
          }
        }),
      );
    } finally {
      await browser.close();
    }
  },
};
