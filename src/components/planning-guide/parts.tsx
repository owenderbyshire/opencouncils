/** What the guide's pages and the figures opened on them are both made of. */
import { SplitBar } from "@/components/charts";
import { formatNumber } from "@/i18n/format";
import { planningFiguresMessages } from "@/i18n/messages/planning-figures";
import { shareOf } from "@/lib/planning-sums";

const t = planningFiguresMessages.en;
const n = (x: number) => formatNumber("en", x);

/** A figure set large, with the sentence it starts under it. */
export function Headline({ figure, children }: { figure: string; children: React.ReactNode }) {
  return (
    <>
      <p className="font-serif text-[2.75rem] leading-none tabular-nums">{figure}</p>
      <p className="mt-3 measure-52">{children}</p>
    </>
  );
}

type Part = { key: string; label: string; value: number; text: string };
const Split = ({ parts }: { parts: Part[] }) => (
  <div className="mt-4 max-w-[28rem]">
    <SplitBar parts={parts} />
  </div>
);

/** Approved and refused, in one bar, and any that are still waiting. */
export function Outcomes({ yes, no, waiting = 0 }: { yes: number; no: number; waiting?: number }) {
  const part = (key: string, label: string, value: number): Part => ({ key, label, value, text: n(value) });
  return <Split parts={[part("yes", t.approved, yes), part("no", t.refused, no), ...(waiting ? [part("waiting", t.waiting, waiting)] : [])]} />;
}

/** Whether decisions came on time: within the legal limit, within a longer one that was agreed, or late. As counts, or as shares of them all. */
export function Timing({ time: [soon, agreed, late], shares = false }: { time: [number, number, number]; shares?: boolean }) {
  const all = soon + agreed + late;
  const part = (key: string, label: string, value: number): Part => ({ key, label, value, text: shares ? shareOf(value, all) : n(value) });
  return <Split parts={[part("soon", t.inTime, soon), part("agreed", t.agreed, agreed), part("late", t.late, late)]} />;
}

export type Bar = { key: string; label: React.ReactNode; /** How long it is, from nought to one. */ part: number; text: string; /** Said under it. */ note?: React.ReactNode };

/** A bar to a line with its figure beside it, so the length carries nothing alone. */
export function Bars({ bars }: { bars: Bar[] }) {
  return (
    <ul className="space-y-2.5">
      {bars.map((b) => (
        <li key={b.key} className="grid grid-cols-[minmax(0,1fr)_3.5rem] items-center gap-x-3 gap-y-1 text-small sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_3.5rem]">
          <span className={`leading-tight ${b.note ? "font-semibold" : ""}`}>{b.label}</span>
          <span className="text-right font-semibold num sm:order-1">{b.text}</span>
          <span className="col-span-2 block h-3.5 rounded-sm bg-surface-2 sm:col-span-1" aria-hidden="true">
            <span className="block h-3.5 rounded-sm bg-accent" style={{ width: `${b.part * 100}%` }} />
          </span>
          {b.note ? <span className="order-2 col-span-full measure-66 text-ink-2">{b.note}</span> : null}
        </li>
      ))}
    </ul>
  );
}

/** What refusals are about, the commonest first. Bars are out of the refusals whose reasons we could read. */
export const reasonBars = (kinds: [string, number][], read: number, notes: Record<string, string> = {}): Bar[] =>
  kinds.map(([kind, count]) => ({ key: kind, label: t.reasonNames[kind] ?? kind, part: count / read, text: n(count), note: notes[kind] }));

