import { leadOf, listCompositions } from "@/data/outside";
import { href, type Locale } from "@/i18n/config";
import { ukMessages } from "@/i18n/messages/uk";
import { partyColour, partySubject } from "@/lib/parties";
import { councilPath, CURRENT_COUNCILS } from "@/lib/register";
import layout from "@data/curated/council-dots.json";
import { NearLink } from "./near-link";

const DOTS = layout.dots as unknown as Record<string, [number, number]>;
const NATIONAL = new Set(["lab", "con", "ld", "reform", "green", "snp", "pc"]);

/**
 * Every council as one dot, near its place on the map (scripts/build-council-dots.mjs), in the colour of the party
 * with the most seats: filled where that party has a majority, a ring where it does not. Northern Ireland's councils
 * share power between parties and are drawn plain, as are councils where two groups tie. The figures are in words in
 * ControlByNation beside it, so the drawing is an image to assistive technology and its links are for pointer and touch.
 */
export async function ControlDots({ locale }: { locale: Locale }) {
  const t = ukMessages[locale].outside;
  const all = await listCompositions();
  if (!all.length) return null;
  const byId = new Map(all.map((c) => [c.councilId, c]));
  const r = layout.radius;
  return (
    <figure className="m-0">
      <svg viewBox={`0 0 ${layout.width} ${layout.height}`} role="img" aria-label={t.dotsLabel} className="control-dots block h-auto w-full max-w-[24rem]">
        {CURRENT_COUNCILS.map((c) => {
          const at = DOTS[c.id];
          if (!at) return null;
          const comp = c.nation === "Northern Ireland" ? undefined : byId.get(c.id);
          const lead = comp ? leadOf(comp) : null;
          const colour = lead ? (NATIONAL.has(lead.partyId) ? partyColour(lead.partyId) : "var(--party-ind)") : "var(--rule-strong)";
          const party = lead ? (NATIONAL.has(lead.partyId) ? partySubject(lead.partyId, null) : { name: t.otherGroups, plural: true }) : null;
          const says = !party ? c.short : `${c.short}: ${(lead!.majority ? t.majority : t.largest)[party.plural ? "many" : "one"].replace("{party}", party.name)}`;
          return (
            <NearLink key={c.id} href={href(locale, councilPath(c.id))} tabIndex={-1} aria-hidden="true">
              <title>{says}</title>
              {lead?.majority ? (
                <circle cx={at[0]} cy={at[1]} r={r} fill={colour} />
              ) : (
                <circle cx={at[0]} cy={at[1]} r={r - 1} fill="var(--bg)" stroke={colour} strokeWidth={2} />
              )}
            </NearLink>
          );
        })}
      </svg>
      <figcaption className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-meta text-ink-2">
        <span className="inline-flex items-center gap-1.5">
          <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
            <circle cx="6" cy="6" r="5.5" fill="currentColor" />
          </svg>
          {t.dotsMajority}
        </span>
        <span className="inline-flex items-center gap-1.5">
          <svg viewBox="0 0 12 12" width="12" height="12" aria-hidden="true">
            <circle cx="6" cy="6" r="4.5" fill="none" stroke="currentColor" strokeWidth="2" />
          </svg>
          {t.dotsLargest}
        </span>
      </figcaption>
    </figure>
  );
}
