import { permissionCheckMessages } from "@/i18n/messages/permission-check";
import { fill } from "@/lib/fill";
import type { Project } from "@/lib/permission-check";

const t = permissionCheckMessages.en.plan;

/** Fourteen units to a metre, with the garden at the top and the road at the foot. */
const METRE = 14;
const HOUSE = { x: 200, y: 235, w: 112, h: 98 };
const EDGE = { y: 28, h: 330 };
/** The plot, by the kind of house: a detached one has room on both sides, a terraced one on neither. */
const PLOTS = { detached: { x: 160, w: 192 }, flat: { x: 160, w: 192 }, semi: { x: 200, w: 160 }, terraced: { x: 200, w: 112 } };
/** The furthest that each is drawn, however large the number typed in. */
const FURTHEST = { depth: 13.5, width: 150, volume: 90 };

const least = (size: number, most: number) => Math.min(Number.isFinite(size) ? Math.max(size, 0) : 0, most);

/**
 * An example plot seen from above, with the project on it at the size typed in. The project is always yellow, whatever
 * the answer: the words beside the drawing give that.
 */
export function Plot({ project: p, title, limit }: { project: Project; title: string; limit: number }) {
  const { x: hx, y: hy, w: hw, h: hd } = HOUSE;
  const { x: px, w: pw } = PLOTS[p.house];
  const middle = hx + hw / 2;
  const right = px + pw + 12;
  const neighbour = { y: hy, width: hw, height: hd, fill: "var(--ink-3)", fillOpacity: 0.25, stroke: "var(--ink-3)" };
  const dashed = { stroke: "var(--ink)", strokeDasharray: "5 4", strokeWidth: 1.5 };
  const built = { fill: "var(--accent)", stroke: "var(--ink)", strokeWidth: 1 };

  const drawn = () => {
    if (p.work === "rear" || p.work === "rear-two") {
      const depth = least(p.depth, FURTHEST.depth) * METRE;
      return (
        <>
          <rect x={hx + 4} y={hy - depth} width={hw - 8} height={depth} {...built} />
          <path d={`M${px - 10} ${hy - limit * METRE}H${px + pw + 8}`} {...dashed} />
          <text x={right} y={hy - limit * METRE + 4}>
            {fill(t.limit, { n: limit })}
          </text>
          {depth > 24 ? (
            <text x={middle} y={hy - depth / 2 + 5} textAnchor="middle" fontWeight={600} fill="var(--accent-ink)">
              {fill(t.metres, { n: p.depth })}
            </text>
          ) : null}
        </>
      );
    }
    if (p.work === "side")
      return (
        <>
          <rect x={hx + hw} y={hy + 8} width={Math.min((least(p.width, 1000) / 100) * hw, FURTHEST.width)} height={hd - 8} {...built} />
          <path d={`M${hx + hw * 1.5} ${hy - 14}V${hy + hd + 14}`} {...dashed} />
          <text x={hx + hw * 1.5} y={hy - 20} textAnchor="middle">
            {t.half}
          </text>
        </>
      );
    if (p.work === "loft") {
      const width = Math.sqrt(least(p.volume, FURTHEST.volume) / FURTHEST.volume) * (hw - 10);
      return (
        <>
          <path d={`M${hx} ${hy + hd / 2}H${hx + hw}`} stroke="var(--bg)" strokeWidth={2} />
          <rect x={hx + (hw - width) / 2} y={hy + 6} width={width} height={hd / 2 - 10} {...built} />
          <text x={middle} y={hy - 10} textAnchor="middle">
            {t.roof}
          </text>
        </>
      );
    }
    const [y, height] = p.front ? [328, 24] : [p.near ? 36 : 78, 44];
    return (
      <>
        <rect x={p.near ? px + 8 : px + pw / 2 - 31} y={y} width={62} height={height} {...built} />
        <text x={right} y={y + 18}>
          {t.building}
        </text>
      </>
    );
  };

  return (
    <svg viewBox="76 14 424 370" role="img" aria-label={title} className="h-auto w-full max-w-[32rem] rounded-sm bg-surface" fontSize={14} fill="var(--ink)">
      {p.house === "semi" || p.house === "terraced" ? <rect x={hx - hw} {...neighbour} /> : null}
      {p.house === "terraced" ? <rect x={hx + hw} {...neighbour} /> : null}
      <rect x={px} y={EDGE.y} width={pw} height={EDGE.h} fill="var(--bg)" stroke="var(--ink)" strokeWidth={3} />
      <rect x={hx} y={hy} width={hw} height={hd} fill="var(--ink-2)" />
      <text x={middle} y={p.work === "loft" ? hy + hd * 0.75 + 5 : hy + hd / 2 + 5} textAnchor="middle" fill="var(--bg)">
        {t.house}
      </text>
      {drawn()}
      <text x={px + 8} y={p.work === "outbuilding" && !p.front ? 160 : 48}>
        {t.garden}
      </text>
      <text x={px + pw / 2} y={376} textAnchor="middle">
        {t.road}
      </text>
    </svg>
  );
}
