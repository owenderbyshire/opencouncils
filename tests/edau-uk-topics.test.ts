import { readFileSync } from "node:fs";
import { join } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";

vi.mock("next/root-params", () => ({ lang: async () => "en" }));

import { EdauUkTopics } from "@/components/edau-uk-topics";
import { edauUkTopics } from "@/lib/edau-uk";
import { TOPICS } from "@/lib/topics";

const line = (slug: string) => renderToStaticMarkup(createElement(EdauUkTopics, { locale: "en", slug }));
const words = (html: string) => html.replace(/<[^>]+>/g, "");

/** Our topic page that each of Edau UK's topics links to, from its own list of 31 December 2026 (data/curated/uk/open-site-topics.ts in the edau repository). */
const LINKS_HERE = {
  "social-care": "social-care",
  schools: "schools",
  housing: "housing",
  planning: "planning",
  buses: "transport",
  roads: "transport",
  "economic-development": "economy",
  "environment-and-farming": "climate",
  "waste-and-recycling": "waste",
  taxes: "budget",
};

describe("the line from a topic's page to the same topic on Edau UK", () => {
  it("leads back to each topic there that links to the page", () => {
    for (const [topic, slug] of Object.entries(LINKS_HERE)) expect(edauUkTopics(slug).map((t) => t.href), slug).toContain(`https://edau.uk/topic/${topic}`);
  });

  it("is on every topic but the two that Edau UK has nothing on", () => {
    expect(TOPICS.filter((t) => !edauUkTopics(t.slug).length).map((t) => t.slug)).toEqual(["leisure-culture", "council-running"]);
    expect(line("leisure-culture")).toBe("");
  });

  it("says what the reader gets, as one link", () => {
    expect(words(line("housing"))).toBe("See housing across all four nations on Edau UK");
    expect(line("housing")).toContain('<a href="https://edau.uk/topic/housing" rel="noopener">See housing across all four nations on Edau UK</a>');
  });

  it("links each of two subjects in one sentence", () => {
    expect(words(line("transport"))).toBe("See roads and buses across all four nations on Edau UK");
    expect([...line("transport").matchAll(/href="([^"]+)" rel="noopener" aria-label="([^"]+)"/g)].map((m) => [m[1], m[2]])).toEqual([
      ["https://edau.uk/topic/roads", "roads on Edau UK"],
      ["https://edau.uk/topic/buses", "buses on Edau UK"],
    ]);
    expect(words(line("community-safety"))).toBe("See policing and fire services across all four nations on Edau UK");
  });

  it("stands under the topic's description, in the heading of its page", () => {
    const page = readFileSync(join(__dirname, "../src/app/[lang]/topics/[slug]/page.tsx"), "utf8");
    expect(page.match(/<PageHeader [^]*?<\/PageHeader>/)?.[0]).toContain("<EdauUkTopics locale={locale} slug={topic.slug} />");
  });
});
