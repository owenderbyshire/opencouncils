/**
 * The line near the top of a topic's page that leads to the same subject on Edau UK (src/components/edau-uk-topics.tsx).
 * English only, as Edau UK is: the Welsh entries repeat the English to satisfy the type.
 */
import type { EdauUkTopic } from "@/lib/edau-uk";
import { defineMessages } from "../server";

const topics: Record<EdauUkTopic, string> = {
  taxes: "taxes",
  housing: "housing",
  schools: "schools",
  planning: "planning",
  "social-care": "social care",
  roads: "roads",
  buses: "buses",
  "waste-and-recycling": "waste and recycling",
  "environment-and-farming": "the environment and farming",
  "economic-development": "economic development and business support",
  policing: "policing",
  "fire-and-rescue": "fire services",
};

const en = {
  line: "See {topic} across all four nations on Edau UK",
  /** Between the last two, where the line names more than one. */
  and: " and ",
  /** What a screen reader calls each link there. */
  link: "{topic} on Edau UK",
  topics,
};

export const edauUkTopicMessages = defineMessages({ en, cy: en });
