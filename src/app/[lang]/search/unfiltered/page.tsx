import SearchPage, { generateMetadata } from "../page";

// With nothing to look for, made ahead of time (src/lib/lists.ts).
export { generateMetadata };

export default function UnfilteredSearchPage(props: PageProps<"/[lang]/search/unfiltered">) {
  return <SearchPage {...props} unfiltered />;
}
