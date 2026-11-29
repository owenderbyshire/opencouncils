/**
 * CMIS probe: read-only. For each council the census placed on CMIS, reads the
 * home page, lists the links to committees, meetings and people, then reads the
 * first of each and logs the start of its table, so the reader can be written
 * against real pages. Changes no data. Honours robots.txt through fetchText.
 *
 *   pnpm pipeline cmis-probe --council norwich
 */
import { CURRENT_COUNCILS } from "../../data/curated/councils";
import PLATFORM_FILE from "../../data/curated/platforms.json";
import { fetchText } from "../lib/http";
import type { Job } from "../lib/job";

const squash = (s: string) => s.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, " ").replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();

export const cmisProbeJob: Job = {
  name: "cmis-probe",
  description: "Read-only: shows the page structure of CMIS council sites",
  async run(ctx) {
    const file = PLATFORM_FILE.councils as unknown as Record<string, { platform: string; base: string | null }>;
    const only = typeof ctx.args.council === "string" ? ctx.args.council : null;
    // --urls "a,b": read these pages and show their links and text, for writing the reader.
    if (typeof ctx.args.urls === "string") {
      for (const url of ctx.args.urls.split(",")) {
        const page = await fetchText(url, { retries: 0, timeoutMs: 25_000 });
        if (!page.ok) {
          ctx.log(`${url}: ${page.error.slice(0, 80)}`);
          continue;
        }
        const links = [...page.text.matchAll(/<a[^>]+href\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)].map((m) => `${squash(m[2]).slice(0, 60)} => ${m[1]}`).filter((l) => /(meeting|committee|document|agenda|minute|councillor|member|Mod|Tab|ID)/i.test(l));
        ctx.log(`${url}: text`, { text: squash(page.text).slice(0, 1500) });
        ctx.log(`${url}: links`, { links: [...new Set(links)].slice(0, 40) });
      }
      return;
    }
    const todo = CURRENT_COUNCILS.filter((c) => file[c.id]?.platform === "cmis" && (!only || c.id === only));
    for (const c of todo) {
      const base = file[c.id].base!;
      const root = base.replace(/\/(Portals|DesktopModules)\/.*$/i, "");
      const home = await fetchText(`${root}/`, { retries: 0, timeoutMs: 20_000 });
      ctx.log(`${c.id}: base ${base} root ${root} home ${home.ok ? home.url : home.error.slice(0, 80)}`);
      if (!home.ok) continue;
      const links = [...home.text.matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map((m) => m[1]).filter((h) => /(committee|meeting|people|councillor|calendar|documents)/i.test(h));
      const uniq = [...new Set(links)].slice(0, 25);
      ctx.log(`${c.id}: links`, { uniq });
      for (const kind of ["meeting", "committee", "people"]) {
        const href = uniq.find((h) => new RegExp(kind, "i").test(h) && !/^mailto|javascript/i.test(h));
        if (!href) continue;
        let url: string;
        try {
          url = new URL(href.replace(/&amp;/g, "&"), home.url).toString();
        } catch {
          continue;
        }
        const page = await fetchText(url, { retries: 0, timeoutMs: 20_000 });
        ctx.log(`${c.id}: ${kind} page ${url} ${page.ok ? "ok" : page.error.slice(0, 80)}`);
        if (page.ok) {
          const rows = [...page.text.matchAll(/<tr[\s\S]*?<\/tr>/gi)].slice(0, 6).map((m) => m[0].replace(/\s+/g, " ").slice(0, 600));
          ctx.log(`${c.id}: ${kind} text`, { text: squash(page.text).slice(0, 700) });
          ctx.log(`${c.id}: ${kind} rows`, { rows });
        }
      }
    }
  },
};
