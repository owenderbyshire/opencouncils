"use client";

import { useEffect } from "react";

/** The part of the browser's Navigation API used here. Every browser has had it since January 2026; TypeScript has yet to describe it. */
type Entry = { key: string; url: string | null };
type Navigation = EventTarget & { currentEntry: Entry | null };

const FOCUS: FocusOptions = { preventScroll: true };

/** How long to wait for the new page, or for a menu to close behind the link: about half a second. */
const FRAMES = 30;

const focused = () => (document.activeElement instanceof HTMLElement && document.activeElement !== document.body ? document.activeElement : null);

/** The part of the page that the address names, if it names one. */
const named = () => document.getElementById(location.hash.slice(1));

/** Whether the link led to another part of the page the reader was on. */
const within = (from: Entry) => from.url !== null && from.url.split("#")[0] === location.href.split("#")[0];

/**
 * Whether the link that was followed is still there and leads to where the reader now is, as a filter or a link in a
 * menu does. "Next" can stay too, but then leads to the page after.
 */
const kept = (was: HTMLElement) => was.checkVisibility() && !(was instanceof HTMLAnchorElement && was.href !== location.href);

/** Gives the keyboard to the start of the page just opened, or to the part of it that the link names. */
function startAt(place: HTMLElement) {
  place.tabIndex = -1;
  place.style.outline = "none";
  const leave = () => {
    place.removeAttribute("tabindex");
    place.style.outline = "";
  };
  place.addEventListener("blur", leave, { once: true });
  place.focus(FOCUS);
}

/** Finds where the keyboard goes once a link has been followed. */
function carryOn(was: HTMLElement, from: Entry) {
  const main = document.querySelector("main");
  if (!main) return;
  const part = named();
  if (part) return startAt(part);
  // A filter is on the new page too, so the keyboard stays with it.
  const samePage = from.url !== null && new URL(from.url).pathname === location.pathname;
  const again = samePage ? [...main.querySelectorAll("a")].find((a) => a.href === location.href && a.textContent === was.textContent && a.checkVisibility()) : undefined;
  if (again) again.focus(FOCUS);
  else startAt(main);
}

/**
 * Where the keyboard carries on once a link has been followed inside the site. The router keeps the page before it,
 * hidden, and the keyboard stayed there: the next press of Tab passed over the whole of the new page to the sign-up
 * form at its foot. Now it carries on from the start of the new page, or from the part of it that the link names. A
 * filter keeps its place, so that the next one is a Tab away, and going back returns to the link that was followed.
 */
export function KeyboardPlace() {
  useEffect(() => {
    const navigation = (window as unknown as { navigation?: Navigation }).navigation;
    if (!navigation) return;
    /** What had the keyboard on each page when it was left. */
    const left = new Map<string, WeakRef<HTMLElement>>();
    const moved = (event: Event) => {
      const { from } = event as Event & { from: Entry };
      const here = navigation.currentEntry?.key ?? "";
      const was = focused();
      // The router also rewrites the entry it is on, with the key unchanged. That is no move.
      if (was && from.key !== here) left.set(from.key, new WeakRef(was));
      const back = left.get(here)?.deref();
      if (!was && !back) return;
      let frames = 0;
      const look = () => {
        const now = focused();
        if (now && now !== was && now.checkVisibility()) return;
        if (back?.checkVisibility()) back.focus(FOCUS);
        else if (was && (!kept(was) || (now === was && within(from) && named()))) carryOn(was, from);
        else if (++frames < FRAMES) requestAnimationFrame(look);
      };
      requestAnimationFrame(look);
    };
    navigation.addEventListener("currententrychange", moved);
    return () => navigation.removeEventListener("currententrychange", moved);
  }, []);
  return null;
}
