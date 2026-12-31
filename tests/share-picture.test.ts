import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { SharePicture } from "@/components/share-picture";

describe("a meeting's picture to share", () => {
  it("has no image and no link in the page's HTML, so the server draws it only for a reader who gets near it", () => {
    const html = renderToStaticMarkup(
      createElement(SharePicture, {
        picture: "/kent/meetings/1/picture",
        url: "https://example.org/kent/meetings/1",
        title: "Cabinet, Kent",
        fileName: "kent-1.png",
        alt: "What the Cabinet decided",
        labels: { heading: "What was decided, as a picture", share: "Share", download: "Download", copy: "Copy link", copied: "Copied" },
      }),
    );
    expect(html).toContain("What was decided, as a picture");
    expect(html).toContain("Download");
    expect(html).not.toContain("/picture");
    expect(html).not.toContain("<img");
  });
});
