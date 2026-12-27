import type { Composition } from "@/data/outside";
import { href, type Locale } from "@/i18n/config";
import { electionDayMessages } from "@/i18n/messages/election-day";
import { leadOf } from "@/lib/composition";
import { partyColour } from "@/lib/parties";
import { councilPath, CURRENT_COUNCILS } from "@/lib/register";
import layout from "@data/curated/council-dots.json";
import { NearLink } from "./near-link";

const DOTS = layout.dots as unknown as Record<string, [number, number]>;
const NATIONAL = new Set(["lab", "con", "ld", "reform", "green", "snp", "pc"]);

/**
 * Every council as one dot (scripts/build-council-dots.mjs). A council voting on election day is in the colour of the
 * party with the most seats now: filled where it has a majority, a ring where it does not. The rest are small and grey.
 * The figures are in words beside it, so the drawing is an image to assistive technology.
 */
export function ElectionDots({ locale, voting, compositions }: { locale: Locale; voting: Set<string>; compositions: Composition[] }) {
  const t = electionDayMessages[locale];
  const byId = new Map(compositions.map((c) => [c.councilId, c]));
  const r = layout.radius;
  const key = (fill: boolean, small = false) => (
    <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
      {small ? <circle cx="6" cy="6" r="3" fill="var(--rule-strong)" /> : fill ? <circle cx="6" cy="6" r="5.5" fill="currentColor" /> : <circle cx="6" cy="6" r="4.5" fill="none" stroke="currentColor" strokeWidth="2" />}
    </svg>
  );
  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${layout.width} ${layout.height}`} role="img" aria-label={t.mapLabel} className="control-dots block h-auto w-full max-w-[24rem]">
        {CURRENT_COUNCILS.map((c) => {
          const at = DOTS[c.id];
          if (!at) return null;
          if (!voting.has(c.id)) return <circle key={c.id} cx={at[0]} cy={at[1]} r={r - 2.6} fill="var(--rule-strong)" opacity={0.7} />;
          const comp = c.nation === "Northern Ireland" ? undefined : byId.get(c.id);
          const lead = comp ? leadOf(comp) : null;
          const colour = lead ? (NATIONAL.has(lead.partyId) ? partyColour(lead.partyId) : "var(--party-ind)") : "var(--ink-2)";
          return (
            <NearLink key={c.id} href={href(locale, councilPath(c.id))} tabIndex={-1} aria-hidden="true">
              <title>{c.short}</title>
              {lead?.majority ? <circle cx={at[0]} cy={at[1]} r={r} fill={colour} /> : <circle cx={at[0]} cy={at[1]} r={r - 1} fill="var(--bg)" stroke={colour} strokeWidth={2} />}
            </NearLink>
          );
        })}
      </svg>
      <figcaption className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-meta text-ink-2">
        <span className="inline-flex items-center gap-1.5">
          {key(true)}
          {t.dotsMajority}
        </span>
        <span className="inline-flex items-center gap-1.5">
          {key(false)}
          {t.dotsLargest}
        </span>
        <span className="inline-flex items-center gap-1.5">
          {key(false, true)}
          {t.dotsNot}
        </span>
      </figcaption>
    </figure>
  );
}
