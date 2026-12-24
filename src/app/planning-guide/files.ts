import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** A file of the planning guide's own (src/planning-guide). next.config.ts sends them with the pages that read them. */
export const guideFile = (name: "front.html" | "council.html" | "style.css"): Promise<string> => readFile(join(process.cwd(), "src/planning-guide", name), "utf8");

export const HTML = "text/html; charset=utf-8";
/** Vercel keeps a copy for an hour and then renews it behind the scenes, so a crowd of readers or crawlers asks for few. */
export const KEEP = "public, max-age=300, s-maxage=3600, stale-while-revalidate=86400";
