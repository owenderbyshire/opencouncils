// Follows filters on a list as soon as it opens, before the page behind any of them has been fetched, and checks that
// what shows is what the same address gives when it is opened directly. Run it against a production build after an
// upgrade of Next, whose router decides when it may show a page it already has (src/lib/lists.ts).
//   node scripts/filters.mjs http://localhost:3000 /councils /latest /bolton/meetings
import { chromium } from "@playwright/test";

const [base, ...paths] = process.argv.slice(2);
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const reader = await browser.newPage();
const direct = await browser.newPage();

/** The words on the page, without pictures or the letters that stand in for them. The router keeps the page before it too, hidden. */
const words = (page) =>
  page.evaluate(() => {
    const main = [...document.querySelectorAll("main")].find((m) => m.checkVisibility());
    for (const picture of main.querySelectorAll("[aria-hidden=true]")) picture.remove();
    return main.innerText;
  });

/** The first three filters or links to a further page, and the last, which is often "Next". */
const some = (links) => links.filter((_, i) => i < 3 || i === links.length - 1);

let wrong = 0;
for (const path of paths) {
  await reader.goto(base + path);
  const links = await reader.evaluate(() => [
    ...new Set(
      [...document.querySelectorAll("main a")]
        .filter((a) => a.pathname === location.pathname && a.search !== location.search && !a.hash)
        .map((a) => a.getAttribute("href")),
    ),
  ]);
  if (!links.length) console.log(`none   ${path} has no filters to follow`);
  for (const link of some(links)) {
    await reader.goto(base + path);
    await reader.waitForTimeout(250); // Long enough for the page to start answering clicks.
    await reader.locator(`main a[href="${link}"]`).first().dispatchEvent("click");
    await reader.waitForURL(base + link);
    await direct.goto(base + link);
    await direct.waitForTimeout(800); // A part that waits for the server can come after the page itself.
    const right = (await words(reader)) === (await words(direct));
    if (!right) wrong++;
    console.log(`${right ? "right" : "WRONG"}  ${path} -> ${link}`);
  }
}
await browser.close();
process.exitCode = wrong ? 1 : 0;
