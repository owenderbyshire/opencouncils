import CabinetsPage, { generateMetadata } from "../page";

// With no filter chosen, made ahead of time (src/lib/lists.ts).
export { generateMetadata };

export default function UnfilteredCabinetsPage(props: PageProps<"/[lang]/cabinets/unfiltered">) {
  return <CabinetsPage {...props} unfiltered />;
}
