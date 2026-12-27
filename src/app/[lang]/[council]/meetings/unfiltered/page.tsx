import MeetingsPage, { generateMetadata } from "../page";

// With no filter chosen, made ahead of time (src/lib/lists.ts).
export { generateMetadata };

export default function UnfilteredMeetingsPage(props: PageProps<"/[lang]/[council]/meetings/unfiltered">) {
  return <MeetingsPage {...props} unfiltered />;
}
