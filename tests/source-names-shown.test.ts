/**
 * The names of the pages and documents an overview rests on (src/lib/source-name.ts), as a reader and a user of the
 * open data get them. What the search found first in a document can be an officer's name and telephone number. The
 * council's words and the people here are made up.
 */
import { renderToStaticMarkup } from "react-dom/server";
import { prerender } from "react-dom/static";
import { expect, it, vi } from "vitest";
import TopicPage from "@/app/[lang]/topics/[slug]/page";
import { CouncilBrief } from "@/components/council-brief";
import { apiCouncilBriefs, apiTopicBriefs } from "@/data/open-data";

const held = vi.hoisted(() => {
  const point = { en: "The council has a plan for its budget.", cy: "Mae gan y cyngor gynllun.", sources: ["w1"] };
  const web = { id: "w1", kind: "web", title: "Contact Officer: A Person Tel: 01000 000000", url: "https://www.exampleton.gov.uk/media/budget-report-2027-28.pdf", meetingId: null, councilId: null, date: null };
  const record = { id: "r1", kind: "record", title: "Exampleton 1 Budget", url: null, meetingId: 7, councilId: "kent", date: "2026-12-10" };
  const common = { summary: point, watch: [], sources: [web, record], recordsFrom: "2026-09-29" };
  return { month: "2026-12", createdAt: "2026-12-28 16:57:41+00", councilId: "kent", topic: "housing", council: { ...common, priorities: [], recent: [] }, content: null as unknown, topicContent: { ...common, happening: [], issues: [], policy: [] } };
});
vi.mock("server-only", () => ({}));
vi.mock("next/cache", () => ({ cacheLife: () => {}, cacheTag: () => {} }));
vi.mock("next/root-params", () => ({ lang: async () => "en" }));
// The list under a topic's overview, which searches the councils' own items.
vi.mock("@/data/search", async (original) => ({ ...(await original<typeof import("@/data/search")>()), latestItems: async () => ({ rows: [], more: false, total: null }) }));
vi.mock("@/data/db", async () => {
  const { sql } = await vi.importActual<typeof import("drizzle-orm")>("drizzle-orm");
  const { PgDialect } = await vi.importActual<typeof import("drizzle-orm/pg-core")>("drizzle-orm/pg-core");
  const rows = async (query: Parameters<InstanceType<typeof PgDialect>["sqlToQuery"]>[0]) => {
    const text = new PgDialect().sqlToQuery(query).sql;
    if (/from council_briefs/.test(text)) return [{ ...held, content: held.council }];
    if (/from topic_briefs/.test(text)) return [{ ...held, content: held.topicContent }];
    return [];
  };
  return { sql, rows, one: async (query: never) => (await rows(query))[0] ?? null, leftOut: (nothing: unknown) => () => nothing, offsetFor: () => 0, PAGE_SIZE: 25 };
});

const NAME = "Budget report 2027-28";
const words = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");

it("a council's page names a document by its file, never by whom to ring", async () => {
  const text = words(renderToStaticMarkup((await CouncilBrief({ locale: "en", councilId: "kent" }))!));
  expect(text).toContain(`${NAME} exampleton.gov.uk`);
  expect(text).not.toMatch(/A Person|01000/);
});

it("so does a topic's page", async () => {
  const page = await TopicPage({ params: Promise.resolve({ lang: "en", slug: "housing" }), searchParams: Promise.resolve({}), unfiltered: true } as never);
  const text = words(await new Response((await prerender(page)).prelude as ReadableStream).text());
  expect(text).toContain(`${NAME} exampleton.gov.uk`);
  expect(text).not.toMatch(/A Person|01000/);
});

it("so does the open data, which leaves a meeting's item as the council wrote it", async () => {
  for (const [row] of [await apiCouncilBriefs(null), await apiTopicBriefs(null)]) {
    const { sources } = row.content as { sources: { title: string }[] };
    expect(sources.map((s) => s.title)).toEqual([NAME, "Exampleton 1 Budget"]);
  }
});
