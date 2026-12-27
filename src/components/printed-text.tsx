import { linkParts } from "@/lib/text-links";

/**
 * A council's own words, with each web address printed in them a link. Anyone's address can end up in a minute (a
 * question from the public, a firm's), so search engines are told that these aren't our recommendations.
 */
export function PrintedText({ text }: { text: string }) {
  return linkParts(text).map((part, n) =>
    part.href ? (
      <a key={n} href={part.href} rel="noopener nofollow" className="break-words">
        {part.text}
      </a>
    ) : (
      part.text
    ),
  );
}
