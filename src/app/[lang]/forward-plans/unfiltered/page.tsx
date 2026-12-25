import ForwardPlansPage, { generateMetadata } from "../page";

// With no filter chosen, made ahead of time (src/lib/lists.ts).
export { generateMetadata };

export default function UnfilteredForwardPlansPage(props: PageProps<"/[lang]/forward-plans/unfiltered">) {
  return <ForwardPlansPage {...props} unfiltered />;
}
