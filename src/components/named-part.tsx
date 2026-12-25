"use client";

import { useEffect } from "react";
import { focused, named, navigationOf, startAt } from "./keyboard-place";

/** How long the page may go on settling after the part was last seen to move, in milliseconds. */
const SETTLING = 5000;

/** One thing among many, such as an agenda item or a speech, and not a whole section or list. */
const ITEM = "li, article, [data-item]";

/** How long an item stays marked, in milliseconds. */
const MARKED = 4000;

/** What readers do to go elsewhere on the page. */
const HANDS = ["wheel", "touchstart", "pointerdown", "keydown"];

/** Whether the browser has brought the part to the top of the screen already. */
const inPlace = (part: HTMLElement) => Math.abs(part.getBoundingClientRect().top - parseFloat(getComputedStyle(part).scrollMarginTop)) < 2;

/** Gives the part the keyboard, unless it is somewhere else, and marks one item for a moment. */
function arrive(part: HTMLElement) {
  if (!focused()) startAt(part);
  if (!part.matches(ITEM)) return;
  part.dataset.target = "";
  setTimeout(() => delete part.dataset.target, MARKED);
}

/** Takes the reader to the part, and again whenever what comes above it pushes it away, until the page has settled or the reader goes elsewhere. */
function hold(): () => void {
  let at: number | null = null;
  let until = performance.now() + SETTLING;
  let frame = 0;
  const stop = () => {
    cancelAnimationFrame(frame);
    for (const hand of HANDS) removeEventListener(hand, stop);
  };
  const look = () => {
    const part = named();
    const top = part ? Math.round(part.getBoundingClientRect().top + scrollY) : null;
    if (part && top !== at) {
      if (at === null) arrive(part);
      part.scrollIntoView();
      at = top;
      until = performance.now() + SETTLING;
    }
    if (performance.now() < until) frame = requestAnimationFrame(look);
    else stop();
  };
  for (const hand of HANDS) addEventListener(hand, stop, { passive: true });
  frame = requestAnimationFrame(look);
  return stop;
}

/**
 * Opens a page at the part that its address names, such as one item of an agenda. A page comes in pieces, and the
 * browser and the router each look for the part once, before it is there. On 25 December 2026 a link to an agenda item on
 * OpenCouncils opened a phone's page about 1,400 pixels below the item, and the same address opened afresh showed the
 * top of the page.
 */
export function NamedPart() {
  useEffect(() => {
    const navigation = navigationOf(window);
    let stop = () => {};
    const open = () => {
      stop();
      stop = location.hash ? hold() : () => {};
    };
    // Going back or reloading, the browser returns readers to where they were. The router also rewrites the entry it is on.
    const moved = (event: Event) => {
      if ((event as Event & { navigationType: string | null }).navigationType === "push") open();
    };
    // By now readers may have moved down a page that they opened afresh.
    const fresh = performance.getEntriesByType("navigation").some((e) => (e as PerformanceNavigationTiming).type === "navigate");
    const part = named();
    if (fresh && (scrollY === 0 || (part && inPlace(part)))) open();
    navigation?.addEventListener("currententrychange", moved);
    return () => {
      stop();
      navigation?.removeEventListener("currententrychange", moved);
    };
  }, []);
  return null;
}
