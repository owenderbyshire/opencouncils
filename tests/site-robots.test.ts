import { describe, expect, it } from "vitest";
import robots from "@/app/robots";

describe("robots.txt", () => {
  const r = robots();
  const rules = Array.isArray(r.rules) ? r.rules : [r.rules];
  const agents = (rule: (typeof rules)[number]) => [rule.userAgent ?? []].flat();

  it("keeps the rules for search engines as they were", () => {
    const everyone = rules.find((rule) => agents(rule).includes("*"));
    expect(everyone).toEqual({ userAgent: "*", allow: "/", disallow: ["/api/"] });
  });

  it("names no AI crawler, so each follows the general rule", () => {
    const named = rules.flatMap(agents);
    for (const agent of ["GPTBot", "ClaudeBot", "CCBot", "Google-Extended", "Applebot-Extended", "Bytespider", "Meta-ExternalAgent"]) {
      expect(named).not.toContain(agent);
    }
  });

  it("never names a search engine or an assistant fetching a page for someone", () => {
    const named = rules.flatMap(agents);
    for (const agent of ["Googlebot", "Bingbot", "Applebot", "DuckDuckBot", "OAI-SearchBot", "ChatGPT-User", "Claude-User", "Claude-SearchBot", "PerplexityBot", "Perplexity-User"]) {
      expect(named).not.toContain(agent);
    }
  });
});
