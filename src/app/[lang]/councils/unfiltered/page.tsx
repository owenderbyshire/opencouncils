import CouncilsPage, { generateMetadata } from "../page";

// With no filter chosen, made ahead of time (src/lib/lists.ts).
export { generateMetadata };

export default function UnfilteredCouncilsPage(props: PageProps<"/[lang]/councils/unfiltered">) {
  return <CouncilsPage {...props} unfiltered />;
}
