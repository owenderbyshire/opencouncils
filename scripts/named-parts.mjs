// Opens links that name a part of a page, such as one item of an agenda, and checks that the part comes to the top of
// the screen: when the link is followed and when its address is opened afresh, on a computer and a phone. Run it against
// a production build after an upgrade of Next, whose router looks for the part once and may find it not there yet.
//   node scripts/named-parts.mjs http://localhost:3000 /topics/housing /forward-plans
import { chromium } from "@playwright/test";

const [base, ...paths] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });

/** How far the part is from the top of the screen, or from as near to it as the end of the page allows. */
const away = (page) =>
  page.evaluate(() => {
    const part = [...document.querySelectorAll(`#${CSS.escape(location.hash.slice(1))}`)].find((e) => e.checkVisibility());
    if (!part) return null;
    const top = part.getBoundingClientRect().top - (parseFloat(getComputedStyle(part).scrollMarginTop) || 0);
    const left = document.documentElement.scrollHeight - innerHeight - scrollY;
    return Math.round(Math.min(Math.abs(top), Math.abs(top - left)));
  });

let wrong = 0;
for (const path of paths) {
  for (const phone of [false, true]) {
    const context = await browser.newContext({ viewport: { width: phone ? 390 : 1280, height: 800 }, isMobile: phone, hasTouch: phone });
    const page = await context.newPage();
    await page.goto(base + path);
    await page.waitForTimeout(800); // The links can come after the page itself.
    const link = await page.evaluate(() => [...document.querySelectorAll("main a")].find((a) => a.hash && a.origin === location.origin && a.pathname !== location.pathname && a.checkVisibility())?.getAttribute("href"));
    if (!link) console.log(`none   ${path} has no link to a part of another page`);
    for (const how of link ? ["followed", "opened afresh"] : []) {
      if (how === "followed") await page.locator(`main a[href="${link}"]`).first().click();
      else {
        await page.goto("about:blank");
        await page.goto(base + link);
      }
      await page.waitForTimeout(2000);
      const pixels = await away(page);
      const right = pixels !== null && pixels < 3;
      if (!right) wrong++;
      console.log(`${right ? "right" : "WRONG"}  ${link} ${how} on a ${phone ? "phone" : "computer"}${right ? "" : pixels === null ? ": the part is not on the page" : `: ${pixels} pixels away`}`);
    }
    await context.close();
  }
}
await browser.close();
process.exitCode = wrong ? 1 : 0;
