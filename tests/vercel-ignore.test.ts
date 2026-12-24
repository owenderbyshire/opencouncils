/** Which pushes Vercel builds (scripts/vercel-ignore.sh): exit 0 skips the build, exit 1 builds. */
import { spawnSync } from "node:child_process";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const exit = (env: Record<string, string>) =>
  spawnSync("sh", [join(__dirname, "..", "scripts/vercel-ignore.sh")], { env: { NODE_ENV: "test", PATH: process.env.PATH ?? "", ...env } }).status;

describe("which pushes Vercel builds", () => {
  it("always builds production, with or without a pull request", () => {
    expect(exit({ VERCEL_ENV: "production", VERCEL_GIT_COMMIT_REF: "main" })).toBe(1);
  });
  it("builds a branch with a pull request", () => {
    expect(exit({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "claude/x", VERCEL_GIT_PULL_REQUEST_ID: "58" })).toBe(1);
  });
  it("skips a branch with no pull request", () => {
    expect(exit({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "claude/x", VERCEL_GIT_PULL_REQUEST_ID: "" })).toBe(0);
  });
  it("skips the pictures branches", () => {
    expect(exit({ VERCEL_ENV: "preview", VERCEL_GIT_COMMIT_REF: "review-runs/1", VERCEL_GIT_PULL_REQUEST_ID: "" })).toBe(0);
  });
});
