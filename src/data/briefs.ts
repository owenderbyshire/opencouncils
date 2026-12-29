import "server-only";
import { cacheLife, cacheTag } from "next/cache";
import { ukToday } from "@/i18n/format";
import { asOfToday, type CouncilBriefContent } from "@/lib/council-brief";
import { readableContent } from "@/lib/readable-digits";
import type { TopicBriefContent } from "@/lib/topic-brief";
import { leftOut, one, sql } from "./db";

/** The latest monthly overview of a topic (pipeline/jobs/topic-briefs.ts). */
export async function topicBrief(topic: string): Promise<{ month: string; createdAt: string; content: TopicBriefContent } | null> {
  "use cache";
  cacheLife("pipeline");
  cacheTag("topics");
  const b = await one<{ month: string; createdAt: string; content: TopicBriefContent }>(sql`
    select month, created_at::text as "createdAt", content from topic_briefs
    where topic = ${topic} order by month desc limit 1`);
  return b ? { ...b, content: readableContent(b.content) } : null;
}

/** The latest monthly overview of a council (pipeline/jobs/council-briefs.ts). */
export async function councilBrief(councilId: string): Promise<{ month: string; createdAt: string; content: CouncilBriefContent } | null> {
  "use cache";
  // Hours, not days: points about meetings that have since happened drop out on the day.
  cacheLife("hours");
  cacheTag("councils");
  const b = await one<{ month: string; createdAt: string; content: CouncilBriefContent }>(sql`
    select month, created_at::text as "createdAt", content from council_briefs
    where council_id = ${councilId} order by month desc limit 1`).catch(leftOut(null));
  return b ? { ...b, content: asOfToday(readableContent(b.content), ukToday(), b.createdAt.slice(0, 10)) } : null;
}
