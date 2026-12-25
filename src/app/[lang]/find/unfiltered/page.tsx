import FindPage, { generateMetadata } from "../page";

// With nothing to look for, made ahead of time (src/lib/lists.ts).
export { generateMetadata };

export default function UnfilteredFindPage(props: PageProps<"/[lang]/find/unfiltered">) {
  return <FindPage {...props} unfiltered />;
}
