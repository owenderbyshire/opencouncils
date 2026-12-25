import LatestPage, { generateMetadata } from "../page";

// With no filter chosen, made ahead of time (src/lib/lists.ts).
export { generateMetadata };

export default function UnfilteredLatestPage(props: PageProps<"/[lang]/latest/unfiltered">) {
  return <LatestPage {...props} unfiltered />;
}
