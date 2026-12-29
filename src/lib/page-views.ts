/**
 * Parts of an address that belong to one person: the signed links in our emails (/follow?u=…&t=…) let whoever holds one
 * change what that reader gets, and /find?postcode=… says where someone lives.
 */
const PRIVATE = ["u", "t", "postcode"];

/**
 * What the page view counter is told: never the parts above, and nothing at all where a program drives the browser. A
 * crawler isn't a reader, and Vercel charges for each view counted.
 */
export function counted<T extends { url: string }>(view: T): T | null {
  if (navigator.webdriver) return null;
  const url = new URL(view.url);
  for (const key of PRIVATE) url.searchParams.delete(key);
  return { ...view, url: url.toString() };
}
