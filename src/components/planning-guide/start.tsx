"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import type { PlaceGroup } from "@/lib/planning-pages";
import { askedFor, type Audience, guidePath } from "@/lib/planning-projects";

/** The list of councils and parks, in its groups. */
export function PlaceOptions({ groups }: { groups: PlaceGroup[] }) {
  return groups.map((g) => (
    <optgroup key={g.label} label={g.label}>
      {g.places.map(([id, name]) => (
        <option key={id} value={id}>
          {name}
        </option>
      ))}
    </optgroup>
  ));
}

/**
 * The guide's front door: choose a council, then start with your own home or with a development. Without scripts neither
 * would do anything, so the page leaves them out then, and its list of councils is the way in.
 */
export function Start({ groups, words, ways }: { groups: PlaceGroup[]; words: { choose: string; first: string; asked: string }; ways: { to: Audience; title: string; start: string; list: string[] }[] }) {
  const router = useRouter();
  const select = useRef<HTMLSelectElement>(null);
  const [asked, setAsked] = useState(false);

  // Before each council had a page of its own, its figures were at planning.edau.uk/#ashford/home/extension.
  useEffect(() => {
    const [id, ...rest] = location.hash.slice(1).split("/");
    if (askedFor(rest.join("/")) && groups.some((g) => g.places.some((p) => p[0] === id))) router.replace(`${guidePath(id)}#${rest.join("/")}`);
  }, [groups, router]);

  const go = (to: Audience) => {
    const id = select.current?.value;
    if (id) return router.push(`${guidePath(id)}#${to}`);
    setAsked(true);
    select.current?.focus();
  };

  return (
    <div className="js-only mt-8">
      <label className="block max-w-[26rem]">
        <span className="mb-1.5 block text-small font-semibold">{words.choose}</span>
        <select ref={select} className="field" defaultValue="" aria-describedby="place-asked" aria-invalid={asked} onChange={() => setAsked(false)}>
          <option value="">{words.first}</option>
          <PlaceOptions groups={groups} />
        </select>
      </label>
      <p id="place-asked" role="alert" className="mt-1.5 min-h-[1.45em] text-small font-semibold">
        {asked ? words.asked : ""}
      </p>
      <div className="mt-3 grid max-w-[52rem] gap-x-14 gap-y-8 sm:grid-cols-2">
        {ways.map((w) => (
          <div key={w.to} className="flex flex-col items-start border-t-2 border-accent pt-3">
            <h2 className="text-h4">{w.title}</h2>
            <ul className="mt-2 mb-5 list-disc space-y-1 pl-5 text-small">
              {w.list.map((line) => (
                <li key={line}>{line}</li>
              ))}
            </ul>
            <button type="button" className="button mt-auto" onClick={() => go(w.to)}>
              {w.start}
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
