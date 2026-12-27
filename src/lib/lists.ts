/**
 * Pages that read filters, or something to look for, from their address. With none given, a page is made ahead of time:
 * it comes whole, without waiting for the server. Reading the address would end that for everyone, so each is two
 * pages. Its own reads the address. `unfiltered` beside it is the one made ahead of time, and the proxy uses it when
 * the address has nothing after it. The reader sees one address (tests/whole-pages.test.ts).
 *
 * It has to be this way round. The router takes a page made ahead of time to be right for its address with anything
 * after the question mark, so with that page at the list's own address a quick click on "Older" showed the first page
 * again on the parliament sites (24 December 2026). Here only the language that the proxy puts in front prevented it.
 */
const LISTS = /^\/(councils|cabinets|compare|elections|find|forward-plans|latest|search|topics\/[^/]+|[^/]+\/meetings)$/;

/** Whether an address is one of these with nothing chosen. A page of results past the first counts as a choice. */
export const isUnfilteredList = (pathname: string, search: string): boolean => search === "" && LISTS.test(pathname);

/** What tells one of these pages that it stands under /unfiltered, so its address needn't be read. */
export type Unfiltered = { unfiltered?: true };
