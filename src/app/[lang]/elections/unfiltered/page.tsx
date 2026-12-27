import ElectionsPage, { generateMetadata } from "../page";

// With no filter chosen, made ahead of time (src/lib/lists.ts).
export { generateMetadata };

export default function UnfilteredElectionsPage(props: PageProps<"/[lang]/elections/unfiltered">) {
  return <ElectionsPage {...props} unfiltered />;
}
