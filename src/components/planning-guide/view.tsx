"use client";

import { lazy, Suspense, useLayoutEffect, useState, useSyncExternalStore } from "react";
import { navigationOf } from "@/components/keyboard-place";
import { BlockSkeleton } from "@/components/skeleton";
import { fill } from "@/lib/fill";
import { planningFiguresMessages } from "@/i18n/messages/planning-figures";
import { askedFor, guidePath } from "@/lib/planning-projects";
import { loadFigures } from "./load";
import type { FiguresProps } from "./shown";

const Figures = lazy(loadFigures);

/**
 * The part that the address names on this page: "home/loft" in /planning/ashford#home/loft. Once the reader has gone to
 * another page it stays as it was, because the router keeps this page, hidden, for a while.
 */
function partOfAddress(path: string) {
  let part = "";
  let onward = false;
  const here = () => location.pathname === path;
  return {
    read: () => (here() ? (part = location.hash.slice(1)) : part),
    follow: (changed: () => void) => {
      const navigation = navigationOf(window);
      const moved = (event: Event) => {
        // The router rewrites the entry it is on after each step. That is no step of the reader's.
        const type = navigation ? (event as Event & { navigationType: string | null }).navigationType : "push";
        if (here() && type !== "replace") onward = type === "push";
        changed();
      };
      const [target, name]: [EventTarget, string] = navigation ? [navigation, "currententrychange"] : [window, "hashchange"];
      target.addEventListener(name, moved);
      return () => target.removeEventListener(name, moved);
    },
    /** Whether the reader has just followed a link here, and not gone back. Asked once. */
    arrived: () => {
      const was = onward;
      onward = false;
      return was;
    },
  };
}

/**
 * One council's page: its summary, or the figures for one kind of project once the address asks for them. The server
 * never sees that part of the address, so every page is saved once and search engines read the summary alone.
 */
export function PlaceView({ children, ...figures }: FiguresProps & { children: React.ReactNode }) {
  const [address] = useState(() => partOfAddress(guidePath(figures.id)));
  const part = useSyncExternalStore(address.follow, address.read, () => "");
  const asked = askedFor(part);
  const open = asked !== null;

  useLayoutEffect(() => {
    // From here on the page itself shows what was asked for (FIGURES_FIRST in the page's own file).
    delete document.documentElement.dataset.figures;
    // A new view starts at the top. Going back, the browser returns readers to where they were.
    if (address.arrived()) window.scrollTo(0, 0);
  }, [address, open]);

  return (
    <>
      <div className="planning-summary" hidden={open}>
        {children}
      </div>
      {asked ? (
        <Suspense fallback={<BlockSkeleton label={fill(planningFiguresMessages.en.loading, figures.words)} />}>
          <Figures {...figures} asked={asked} />
        </Suspense>
      ) : null}
    </>
  );
}
