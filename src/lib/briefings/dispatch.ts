import "server-only";

/**
 * Starts the briefings job for one order straight away, by dispatching the
 * data pipeline workflow in its own lane. Needs GITHUB_DISPATCH_TOKEN (a
 * fine-grained token with Actions write on this repository only). Without
 * it, orders are written in the next daily run.
 */
export async function dispatchBriefing(orderId: string): Promise<boolean> {
  const token = process.env.GITHUB_DISPATCH_TOKEN;
  if (!token) return false;
  const repo = process.env.GITHUB_REPOSITORY_SLUG || "owenderbyshire/opencouncils";
  const res = await fetch(`https://api.github.com/repos/${repo}/actions/workflows/pipeline.yml/dispatches`, {
    method: "POST",
    headers: {
      authorization: `Bearer ${token}`,
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "content-type": "application/json",
    },
    body: JSON.stringify({ ref: "main", inputs: { job: "briefings", args: `--order ${orderId}`, lane: "briefings" } }),
    cache: "no-store",
  });
  return res.ok;
}
