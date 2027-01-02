/**
 * Links that take in the mark after them. A mail app can read "opencouncils.com/elections." at the end of a sentence as an address with a
 * full stop in it, and the page was not found. None of our own addresses ends in one of these marks: what stands in them is a number or a
 * name in small letters, figures and dashes.
 */

/** The full stops, commas and closing brackets at the end of an address, typed or as a code, with any slash before them. */
const END_MARKS = /\/*(?:[.,)]|%2[9CE])+$/i;

/** The address that was meant, or null where there is nothing to take off. */
export function withoutEndMark(pathname: string): string | null {
  // An address that starts with two slashes would be read as another site's. One this long is none of ours, and thousands of marks in a
  // row would keep the server busy.
  if (pathname.startsWith("//") || pathname.length > 500 || !END_MARKS.test(pathname)) return null;
  return pathname.replace(END_MARKS, "") || "/";
}
