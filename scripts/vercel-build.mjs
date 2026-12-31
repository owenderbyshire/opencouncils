// Vercel runs this instead of "build" (the "vercel-build" script). On
// production builds it applies database migrations first, so new pages never
// go live before the columns and tables they read exist.
import { spawnSync } from "node:child_process";

const run = (cmd, args, env = {}) => {
  const r = spawnSync(cmd, args, { stdio: "inherit", shell: false, env: { ...process.env, ...env } });
  if (r.status !== 0) process.exit(r.status ?? 1);
};

if (process.env.VERCEL_ENV === "production" && (process.env.DATABASE_URL_DIRECT || process.env.DATABASE_URL_UNPOOLED || process.env.STORAGE_DATABASE_URL_UNPOOLED || process.env.DATABASE_URL || process.env.STORAGE_DATABASE_URL)) {
  run("pnpm", ["exec", "tsx", "pipeline/migrate.ts"]);
}
// Stops the build on an entry of RESULTS_HELD_BACK that matches no result held (scripts/held-back-check.ts).
run("pnpm", ["exec", "tsx", "scripts/held-back-check.ts"]);
// The machine that builds stands in Washington and the database in London, so an answer takes about a sixth of a
// second. One worker makes every council's first page, eight at a time, and each asks 34 questions: with the site's
// usual five connections they came at one a second and held up every release (31 December 2026). Ten halve that.
run("pnpm", ["exec", "next", "build"], { DB_POOL_MAX: "10" });
