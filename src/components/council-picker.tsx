"use client";

import { useEffect, useRef, useState } from "react";
import { fitsName } from "@/lib/name-match";

/** The councils ticked in the box. */
const ticked = (box: HTMLElement | null): ReadonlySet<string> => new Set([...(box?.querySelectorAll<HTMLInputElement>(":checked") ?? [])].map((i) => i.value));

/**
 * Ticking councils in a list of hundreds. The list has a box of its own, so the rest of the form stays in reach, with a
 * field above that narrows it and a line below that says what is ticked. Councils already followed come first.
 *
 * The page holds the ticks and this only reads them, so one made before the page's scripts had run still counts.
 */
export function CouncilPicker({ councils, followed, words }: { councils: { id: string; name: string; note?: string }[]; followed: string[]; words: { find: string; none: string; chosen: string } }) {
  const box = useRef<HTMLDivElement>(null);
  const [typed, setTyped] = useState("");
  const [picked, setPicked] = useState<ReadonlySet<string>>(() => new Set(councils.filter((c) => followed.includes(c.id)).map((c) => c.id)));
  const [ordered] = useState(() => [...councils.filter((c) => picked.has(c.id)), ...councils.filter((c) => !picked.has(c.id))]);
  useEffect(() => setPicked(ticked(box.current)), []);
  const fits = ordered.filter((c) => fitsName(c.name, typed));
  return (
    <>
      <div className="js-only mt-3">
        <label htmlFor="find-council" className="block text-small">
          {words.find}
        </label>
        <input
          id="find-council"
          type="search"
          autoComplete="off"
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          // Enter ticks the only council left in the list. It never sends the form, which would be a surprise halfway down it.
          onKeyDown={(e) => {
            if (e.key !== "Enter") return;
            e.preventDefault();
            const only = typed && fits.length === 1 ? box.current?.querySelector<HTMLInputElement>(`[value="${fits[0].id}"]`) : null;
            if (!only) return;
            only.checked = true;
            setPicked(ticked(box.current));
          }}
          className="mt-1 w-full max-w-[28rem] rounded border border-rule-strong bg-bg px-3 py-2"
        />
      </div>
      <div className="mt-3 max-h-64 overflow-y-auto overscroll-contain rounded border border-rule-strong px-3 py-2">
        <div ref={box} onChange={() => setPicked(ticked(box.current))} className="grid gap-x-6 sm:grid-cols-2 lg:grid-cols-3">
          {ordered.map((c) => (
            <label key={c.id} hidden={!fits.includes(c)} className="flex min-h-9 items-center gap-2">
              <input type="checkbox" name="council" value={c.id} defaultChecked={followed.includes(c.id)} />
              {c.note ? (
                <span>
                  {c.name} <span className="text-small text-ink-2">{c.note}</span>
                </span>
              ) : (
                c.name
              )}
            </label>
          ))}
        </div>
        {fits.length ? null : <p className="py-2 text-small text-ink-2">{words.none}</p>}
      </div>
      <p aria-live="polite" className="js-only mt-2 text-small text-ink-2">
        {picked.size ? `${words.chosen} ${ordered.filter((c) => picked.has(c.id)).map((c) => c.name).join(", ")}` : null}
      </p>
    </>
  );
}
