"use client";

import Link from "next/link";
import { useSelectedLayoutSegment } from "next/navigation";
import { Suspense } from "react";

interface Tab {
  segment: string | null;
  href: string;
  text: string;
}

interface Props {
  label: string;
  items: Tab[];
}

/** The tabs, with the one for `current` marked. While the URL is not yet known, none is. */
function Tabs({ label, items, current }: Props & { current?: string | null }) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-x-5 sm:gap-x-6">
      {items.map((i) => (
        <Link
          key={i.href}
          href={i.href}
          aria-current={current === i.segment ? "page" : undefined}
          className="inline-flex h-11 shrink-0 items-center border-b-2 border-transparent text-small font-medium text-ink-2 no-underline hover:text-ink aria-[current=page]:border-ink aria-[current=page]:text-ink"
        >
          {i.text}
        </Link>
      ))}
    </nav>
  );
}

function MarkedTabs(props: Props) {
  const segment = useSelectedLayoutSegment();
  // A ward's page has no tab of its own: it lists some of the councillors.
  return <Tabs {...props} current={segment === "wards" ? "councillors" : segment} />;
}

/** Tabs for a council's pages. The current tab is marked from the URL. They wrap onto a second line on narrow screens, so none is hidden off the edge; each is 44px tall. */
export function CouncilNav(props: Props) {
  return (
    <Suspense fallback={<Tabs {...props} />}>
      <MarkedTabs {...props} />
    </Suspense>
  );
}
