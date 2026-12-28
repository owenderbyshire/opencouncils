"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

const noop = () => () => {};
const hasShare = () => typeof navigator.canShare === "function";

/**
 * A page's picture to share, shown small with one button under it. Where the
 * browser can share files (phones, and some desktops), the button opens the
 * device's own share sheet with the picture attached and the link as text,
 * so it goes straight to WhatsApp, Instagram, LinkedIn or a story. Elsewhere
 * it downloads the picture. "Copy link" sits beside it.
 *
 * The picture is asked for only once this part of the page is near the screen.
 * It was over a fifth of what a phone downloaded to open a meeting's page, seen
 * or not, and the server draws it afresh. Until then the HTML has no image of it
 * and no link to it: on 28 December 2026 a crawler was taking the live site's
 * pictures at five a second.
 */
export function SharePicture({
  picture,
  url,
  title,
  fileName,
  alt,
  labels,
  className = "",
}: {
  /** The picture's address on this site, such as /votes/123/picture. */
  picture: string;
  /** The page's full address. */
  url: string;
  title: string;
  fileName: string;
  alt: string;
  labels: { heading: string; share: string; download: string; copy: string; copied: string };
  className?: string;
}) {
  const canShare = useSyncExternalStore(noop, hasShare, () => false);
  const [copied, setCopied] = useState(false);
  const [near, setNear] = useState(false);
  const block = useRef<HTMLElement | null>(null);
  const file = useRef<File | null>(null);

  useEffect(() => {
    if (!block.current) return;
    const watch = new IntersectionObserver(
      (entries) => {
        if (!entries.some((e) => e.isIntersecting)) return;
        watch.disconnect();
        setNear(true);
      },
      { rootMargin: "300px" },
    );
    watch.observe(block.current);
    return () => watch.disconnect();
  }, []);

  // Fetch the picture as it comes on screen, so a tap shares at once: phones
  // drop the share sheet if it opens too long after the tap.
  useEffect(() => {
    if (!canShare || !near) return;
    let gone = false;
    fetch(picture)
      .then((r) => (r.ok ? r.blob() : null))
      .then((b) => {
        if (b && !gone) file.current = new File([b], fileName, { type: "image/png" });
      })
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [canShare, near, picture, fileName]);

  async function share() {
    const f = file.current;
    if (f && navigator.canShare({ files: [f] })) {
      await navigator.share({ files: [f], title, text: `${title} ${url}` }).catch(() => {});
      return;
    }
    const a = document.createElement("a");
    a.href = picture;
    a.download = fileName;
    a.click();
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2500);
    } catch {
      /* clipboard refused */
    }
  }

  return (
    <figure ref={block} className={`flex items-center gap-4 max-[17em]:flex-wrap noscript:hidden ${className}`}>
      <div className="aspect-[4/5] w-24 shrink-0 rounded-md border border-rule bg-surface sm:w-28">
        {near ? (
          <a href={picture} target="_blank" rel="noopener" className="block size-full">
            {/* eslint-disable-next-line @next/next/no-img-element -- a generated PNG from this site */}
            <img src={picture} alt={alt} width={1080} height={1350} className="block size-full rounded-[5px] object-cover" />
          </a>
        ) : null}
      </div>
      <figcaption className="flex flex-col items-start gap-2 text-small">
        <span className="text-ink-2">{labels.heading}</span>
        <button type="button" className="button button-quiet text-small" onClick={share}>
          <svg aria-hidden="true" viewBox="0 0 20 20" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinejoin="round">
            <rect x="2.5" y="3.5" width="15" height="13" rx="2" />
            <circle cx="7.5" cy="8" r="1.5" />
            <path d="m3 15 4.5-4.5 3 3 2.5-2.5 4.5 4.5" />
          </svg>
          {canShare ? labels.share : labels.download}
        </button>
        <button
          type="button"
          className="cursor-pointer underline underline-offset-2 hover:no-underline"
          onClick={copy}
          aria-live="polite"
        >
          {copied ? labels.copied : labels.copy}
        </button>
      </figcaption>
    </figure>
  );
}
