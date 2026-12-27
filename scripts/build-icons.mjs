// Makes the icons that can't be an SVG from the logo, src/app/icon.svg. Run it again when the logo changes.
//   CHROMIUM_PATH=... node scripts/build-icons.mjs
// src/app/apple-icon.png is what a phone shows on its home screen: the logo filling the square, because the phone rounds
// the corners. src/app/favicon.ico is for whatever asks for that name without reading the page.
import { readFileSync, writeFileSync } from "node:fs";
import { chromium } from "@playwright/test";

const app = new URL("../src/app/", import.meta.url);
const logo = readFileSync(new URL("icon.svg", app), "utf8");
const square = logo.replace(' rx="12"', "");
if (square === logo) throw new Error("icon.svg has no rounded corners to fill");

const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_PATH || undefined });
const page = await browser.newPage();
async function png(svg, size) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(`<style>body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${svg}`);
  return page.screenshot({ omitBackground: true });
}

writeFileSync(new URL("apple-icon.png", app), await png(square, 180));

const sizes = [32, 48];
const pictures = [];
for (const size of sizes) pictures.push(await png(logo, size));
await browser.close();

// An .ico file: six bytes, then sixteen for each picture (its size, 32 bits a dot, its length and where it starts), then the pictures.
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(1, 2);
head.writeUInt16LE(sizes.length, 4);
let at = head.length;
pictures.forEach((picture, i) => {
  const o = 6 + 16 * i;
  head.writeUInt8(sizes[i], o);
  head.writeUInt8(sizes[i], o + 1);
  head.writeUInt16LE(1, o + 4);
  head.writeUInt16LE(32, o + 6);
  head.writeUInt32LE(picture.length, o + 8);
  head.writeUInt32LE(at, o + 12);
  at += picture.length;
});
writeFileSync(new URL("favicon.ico", app), Buffer.concat([head, ...pictures]));
