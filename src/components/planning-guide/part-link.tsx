"use client";

import type { ComponentProps } from "react";
import { navigationOf } from "@/components/keyboard-place";
import { loadFigures } from "./load";

/**
 * A link within a council's page: to one kind of figures there ("#home/loft"), or from them back to the page itself.
 * Followed inside the page, it asks the server for nothing, and "Back" returns to the page as it was: the browser's own
 * way leaves an entry that the router can't go back to from another page. The figures are fetched as the pointer or the
 * keyboard reaches the link.
 */
export function PartLink({ href, replace = false, ...rest }: { href: string; /** One choice among several on the page, so not a step to go back through. */ replace?: boolean } & Omit<ComponentProps<"a">, "href" | "onClick">) {
  const follow = (e: React.MouseEvent) => {
    // Without the Navigation API nothing would tell the page that its address had changed (./view.tsx).
    if (!navigationOf(window) || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
    e.preventDefault();
    window.history[replace ? "replaceState" : "pushState"](null, "", href);
  };
  return <a href={href} onClick={follow} onPointerEnter={() => void loadFigures()} onFocus={() => void loadFigures()} {...rest} />;
}
