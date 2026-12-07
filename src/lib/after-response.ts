import { after } from "next/server";

/**
 * Runs work after the answer has gone (Next's `after`), so a sign-up or a checkout never waits for bookkeeping. Outside
 * a request (a route called directly in a test) the work runs on its own instead of throwing. Errors are the work's own
 * to log; none escapes.
 */
export function afterResponse(work: () => Promise<void>): void {
  try {
    after(() => work().catch(() => undefined));
  } catch {
    void Promise.resolve()
      .then(work)
      .catch(() => undefined);
  }
}
