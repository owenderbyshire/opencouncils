"use client";

import Link from "next/link";
import { createContext, useContext, useState, type ComponentProps } from "react";

/** True in a phone's menu once it is open: whoever opens it is about to follow one of its links. */
export const MenuOpen = createContext(false);

/**
 * A link whose page is fetched ahead only once the pointer or the keyboard is on it. A plain link has its page fetched
 * as soon as it is in view, which is wasteful where many show at once and a reader follows one at most. Measured on
 * 24 December 2026, the side menu came to about 145 KB on every page opened on a computer, and the map on the front page
 * to a hundred councils' pages.
 */
export function NearLink(props: ComponentProps<typeof Link>) {
  const [near, setNear] = useState(false);
  const open = useContext(MenuOpen);
  return <Link {...props} prefetch={near || open ? null : false} onPointerEnter={() => setNear(true)} onFocus={() => setNear(true)} />;
}
