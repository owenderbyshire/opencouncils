"use client";

import { useEffect, useRef, type ReactNode } from "react";

/**
 * The footer's sign-up form, copied from OpenSenedd's. The browser posts it straight to Edau UK, with one hidden field:
 * how long the form had been on screen when it was sent, in milliseconds. A person takes seconds to type an address, and
 * Edau sends nothing for a form sent in under a few seconds. Nothing is stored here.
 */
export function DwellForm({ action, className, children }: { action: string; className?: string; children: ReactNode }) {
  const shown = useRef(0);
  useEffect(() => {
    shown.current = performance.now();
  }, []);
  return (
    <form
      action={action}
      method="post"
      className={className}
      onSubmit={(e) => {
        const field = e.currentTarget.elements.namedItem("dwell");
        if (field instanceof HTMLInputElement && shown.current > 0) field.value = String(Math.round(performance.now() - shown.current));
      }}
    >
      <input type="hidden" name="dwell" defaultValue="" />
      {children}
    </form>
  );
}
