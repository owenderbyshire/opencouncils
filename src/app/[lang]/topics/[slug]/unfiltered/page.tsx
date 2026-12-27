import { TOPICS } from "@/lib/topics";
import TopicPage, { generateMetadata } from "../page";

// With no filter chosen, made ahead of time (src/lib/lists.ts).
export { generateMetadata };

export function generateStaticParams() {
  return TOPICS.map((t) => ({ slug: t.slug }));
}

export default function UnfilteredTopicPage(props: PageProps<"/[lang]/topics/[slug]/unfiltered">) {
  return <TopicPage {...props} unfiltered />;
}
