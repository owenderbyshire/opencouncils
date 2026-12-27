"use client";

import { useState } from "react";
import { Section } from "@/components/page-header";
import { permissionCheckMessages } from "@/i18n/messages/permission-check";
import { Rich } from "@/i18n/rich";
import { fill } from "@/lib/fill";
import { ASKED, permissionCheck, type House, type Project, type Size, type Tick, type Work } from "@/lib/permission-check";
import { CHECK } from "@/lib/planning-projects";
import { Plot } from "./plot";

const t = permissionCheckMessages.en;

/** Each size as asked: the least, the most and the step, and the example it starts with. */
const SIZES: Record<Size, { min: number; max: number; step: number; start: string }> = {
  depth: { min: 0.5, max: 15, step: 0.1, start: "4.5" },
  back: { min: 0, max: 50, step: 0.5, start: "9" },
  width: { min: 5, max: 150, step: 5, start: "45" },
  volume: { min: 1, max: 200, step: 1, start: "35" },
  height: { min: 1, max: 12, step: 0.1, start: "3.5" },
};
const sizes = Object.keys(SIZES) as Size[];
const each = <K extends string, V>(keys: K[], of: (key: K) => V) => Object.fromEntries(keys.map((k) => [k, of(k)])) as Record<K, V>;
const options = (names: Record<string, string>) =>
  Object.entries(names).map(([key, name]) => (
    <option key={key} value={key}>
      {name}
    </option>
  ));

/** Whether a project at someone's home is likely to need permission, with a drawing of it. England's rules. */
export function PermissionCheck({ council, park }: { council: string; park: boolean }) {
  const [house, setHouse] = useState<House>("semi");
  const [work, setWork] = useState<Work>("rear");
  // As typed, so a box can be emptied and filled again.
  const [typed, setTyped] = useState(() => each(sizes, (k) => SIZES[k].start));
  // Everywhere in a national park has the tighter limits.
  const [ticks, setTicks] = useState<Record<Tick, boolean>>({ near: false, front: false, protected: park, listed: false, removed: false });

  const project: Project = { house, work, ...each(sizes, (k) => parseFloat(typed[k])), ...ticks };
  const answer = permissionCheck(project, council);
  const label = "mb-1.5 block text-small font-semibold";
  return (
    <Section id={CHECK} title={t.title} className="border-t border-rule">
      <p className="mb-6 measure-66">{t.lede}</p>
      <div className="grid gap-x-14 gap-y-8 lg:grid-cols-2">
        <div>
          <div className="grid items-end gap-x-6 gap-y-4 sm:grid-cols-2">
            <label className="block">
              <span className={label}>{t.house}</span>
              <select className="field" value={house} onChange={(e) => setHouse(e.target.value as House)}>
                {options(t.houses)}
              </select>
            </label>
            <label className="block">
              <span className={label}>{t.work}</span>
              <select className="field" value={work} onChange={(e) => setWork(e.target.value as Work)}>
                {options(t.works)}
              </select>
            </label>
            {sizes
              .filter((k) => ASKED[k].includes(work))
              .map((k) => (
                <label key={k} className="block">
                  <span className={label}>{t.sizes[k]}</span>
                  <input type="number" className="field" min={SIZES[k].min} max={SIZES[k].max} step={SIZES[k].step} inputMode="decimal" value={typed[k]} onChange={(e) => setTyped({ ...typed, [k]: e.target.value })} />
                </label>
              ))}
          </div>
          <div className="mt-4">
            {(Object.keys(t.ticks) as Tick[])
              .filter((k) => k !== "near" || ASKED.near.includes(work))
              .map((k) => (
                <label key={k} className="flex min-h-[2.75rem] cursor-pointer items-center gap-3">
                  <input type="checkbox" className="size-5 flex-none accent-[var(--ink)]" checked={ticks[k]} onChange={(e) => setTicks({ ...ticks, [k]: e.target.checked })} />
                  <span>{fill(t.ticks[k], { council })}</span>
                </label>
              ))}
          </div>
          <div aria-live="polite" className="mt-6 border-t-2 border-accent pt-3">
            <h3 className="text-h3">{answer.title}</h3>
            <p className="mt-2 measure-62">{answer.text}</p>
            {answer.points.length ? (
              <ul className="mt-3 measure-62 list-disc space-y-1.5 pl-5">
                {answer.points.map((point) => (
                  <li key={point}>{point}</li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>
        <div>
          <Plot project={project} title={fill(t.plan.title, { answer: answer.title })} limit={answer.limit} />
          <p className="mt-2 text-small text-ink-2">{t.plan.note}</p>
        </div>
      </div>
      <p className="mt-6 measure-66 text-small text-ink-2">
        <Rich text={t.source} />
      </p>
    </Section>
  );
}
