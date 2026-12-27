import ComparePage, { generateMetadata } from "../page";

// With no filter chosen, made ahead of time (src/lib/lists.ts).
export { generateMetadata };

export default function UnfilteredComparePage(props: PageProps<"/[lang]/compare/unfiltered">) {
  return <ComparePage {...props} unfiltered />;
}
