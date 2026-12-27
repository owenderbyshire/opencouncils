/**
 * Sending a run's emails. Each reader's is written and sent on its own, so that one that fails never costs the others
 * theirs. The pipeline's logs are public: nothing here prints who a reader is, what they follow or how many there are.
 */
import { canSend, EMAIL_SETTINGS, sendEmail } from "../../src/lib/email/send";
import type { JobContext } from "./job";
import type { Letter } from "./letter";
import { forPublicLog } from "./public-log";

/**
 * Whether this run sends its emails. With --dry-run they are only written, to files with --preview <folder>. Without the
 * settings nothing can go: the nightly checks say so, and fail (pipeline/lib/alerts-ready.ts), so the jobs that write to
 * readers needn't fail as well.
 */
export function sending(ctx: JobContext): "send" | "dry" | "off" {
  if (ctx.args["dry-run"] === true) return "dry";
  if (canSend()) return "send";
  ctx.warn(`no emails can be sent: ${EMAIL_SETTINGS} are not set`);
  return "off";
}

/** Why one email failed, for the public log. A word someone typed can be in an error's message, so only the kind of error is given. */
const kind = (err: unknown): string => {
  const said = forPublicLog(err);
  return said.startsWith("Failed query") ? said : err instanceof Error ? err.name : "an unknown error";
};

/**
 * Writes and sends one email to each reader. `write` gives null when there is nothing to tell them. `done` records what
 * they were shown. Stops early when the next email would fail too, such as when the day's allowance is spent. Returns
 * what went wrong, if anything did.
 */
export async function sendEach<R extends { id: string; email: string }>(
  ctx: JobContext,
  mode: "send" | "dry",
  readers: readonly R[],
  write: (reader: R) => Promise<Letter | null>,
  done: (reader: R, shown: string[]) => Promise<void>,
): Promise<string[]> {
  const problems = new Set<string>();
  for (const [n, reader] of readers.entries()) {
    try {
      const mail = await write(reader);
      if (mode === "dry") {
        ctx.count(mail ? "wouldSend" : "nothingNew");
        if (mail && typeof ctx.args.preview === "string") {
          const { writeFile } = await import("node:fs/promises");
          await writeFile(`${ctx.args.preview}/${n + 1}.html`, mail.html);
          await writeFile(`${ctx.args.preview}/${n + 1}.txt`, mail.text);
        }
        continue;
      }
      if (mail) {
        const sent = await sendEmail({ to: reader.email, subject: mail.subject, html: mail.html, text: mail.text, unsubscribe: mail.unsubscribe });
        if (!sent.ok) {
          ctx.count("notSent");
          problems.add(sent.error);
          if (sent.stop) break;
          continue;
        }
      }
      ctx.count(mail ? "sent" : "nothingNew");
      await done(reader, mail?.shown ?? []);
    } catch (err) {
      ctx.count("notSent");
      // In full in pipeline_runs, which only we can read.
      ctx.stats.firstError ??= String(err instanceof Error ? (err.stack ?? err.message) : err).slice(0, 1000);
      problems.add(kind(err));
    }
  }
  return [...problems];
}
