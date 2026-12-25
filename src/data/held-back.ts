import "server-only";
import { readHeldBack } from "@/lib/held-back";

/**
 * The results and names this deployment holds back (src/lib/held-back.ts). Read as the site is built, so an entry that
 * can't be read stops the build. Every list with a result in it leaves these out before it is given. Don't pass this to a
 * cached function: its arguments are kept with what it returns, and these have names in them.
 */
export const HELD_BACK = readHeldBack(process.env.RESULTS_HELD_BACK);
