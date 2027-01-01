import { Fragment } from "react";
import type { Locale } from "@/i18n/config";
import { edauUkTopicMessages } from "@/i18n/messages/edau-uk-topics";
import { edauUkTopics } from "@/lib/edau-uk";
import { EdauMark } from "./edau-uk-band";

/**
 * Near the top of a topic's page: the same subject in all four nations, on Edau UK's free page. A topic that covers two
 * of Edau UK's has a link for each, in one sentence. Nothing where Edau UK has no such topic.
 */
export function EdauUkTopics({ locale, slug }: { locale: Locale; slug: string }) {
  const t = edauUkTopicMessages[locale];
  const topics = edauUkTopics(slug);
  if (!topics.length) return null;
  const [before, after] = t.line.split("{topic}");
  return (
    <p className="flex gap-3 text-body font-semibold">
      <EdauMark size={24} />
      {topics.length === 1 ? (
        <a href={topics[0].href} rel="noopener">
          {t.line.replace("{topic}", t.topics[topics[0].topic])}
        </a>
      ) : (
        <span>
          {before}
          {topics.map(({ topic, href }, i) => (
            <Fragment key={topic}>
              {i ? t.and : null}
              <a href={href} rel="noopener" aria-label={t.link.replace("{topic}", t.topics[topic])}>
                {t.topics[topic]}
              </a>
            </Fragment>
          ))}
          {after}
        </span>
      )}
    </p>
  );
}
