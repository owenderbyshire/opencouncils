"use client";

/**
 * A script in the page's own HTML, which runs as the page is read, before anything shows. React warns of a script tag in
 * what it draws in the browser, where it would not run, so there it is marked as text.
 */
export function InlineScript({ html }: { html: string }) {
  return <script type={typeof window === "undefined" ? "text/javascript" : "text/plain"} suppressHydrationWarning dangerouslySetInnerHTML={{ __html: html }} />;
}
