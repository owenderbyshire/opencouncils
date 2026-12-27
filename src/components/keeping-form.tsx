"use client";

import { startTransition, useActionState, type ReactNode } from "react";

/**
 * A form that keeps what was typed when something in it needs changing, and says what above its button. React empties a
 * form once its action has run, so the action is called from onSubmit instead, with "scripted" to say so. Before the
 * page's scripts have run the form posts as usual, and the action must answer with a new page.
 */
export function KeepingForm({ action, button, children, className }: { action: (error: string | null, form: FormData) => Promise<string | null>; button: string; children: ReactNode; className?: string }) {
  const [error, send, sending] = useActionState(action, null);
  return (
    <form
      action={send}
      onSubmit={(e) => {
        e.preventDefault();
        const form = new FormData(e.currentTarget);
        form.set("scripted", "1");
        if (!sending) startTransition(() => send(form));
      }}
      className={className}
    >
      {children}
      <div>
        {error ? (
          <p role="alert" className="mb-4 measure-62 rounded border border-rule-strong bg-surface p-4 font-semibold">
            {error}
          </p>
        ) : null}
        <button type="submit" aria-disabled={sending} className={`button ${sending ? "opacity-60" : ""}`}>
          {button}
        </button>
      </div>
    </form>
  );
}
