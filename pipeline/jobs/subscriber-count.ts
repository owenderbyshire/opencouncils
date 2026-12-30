/**
 * How many readers have signed up to the emails: totals only, never a reader, an address or what anyone follows.
 *
 * It reads and changes nothing. This repository's logs are public and our emails' jobs print no number, so the totals are
 * printed locked, to be opened only by whoever holds the other half of KEY. Run once by hand from its own branch, on
 * Owen's yes of 30 December 2026. Not for main.
 */
import { constants, createPublicKey, publicEncrypt } from "node:crypto";
import { sql } from "drizzle-orm";
import type { Job } from "../lib/job";

const KEY = "MIICIjANBgkqhkiG9w0BAQEFAAOCAg8AMIICCgKCAgEAwRR+7u6KExnqY5lBs1azCWug5U2FZQ+eXuOjNu4G1e91J2tN/JglAu1Rdnrjnf/ba2vfoYx/psJHOKkHGg6PnyR/05WEVA+yLk1PHzSMPIRs8guUaaNGrXjMa9ZvHuIAU7YO6Ra/ingg7E0Dt/YAWC+uMZ+kLqWgfakUgUir+FUeqI8VHAmjK5StGfyiKm0WlsddKFRJy9e8v6HiFBuXg4WasMXK1RNgv4f/QhuGRJSthC3IEEGkfCSV3FyHQTpbkYgazyfCboSGcV7Cqpyet5UEouLz3uFaD8q/FR1afUYIf4skXf2IUhVW5GkIPaPr3H/TJEsC8PvoCpvKvQRZsr8hcPDmw13qeUB/gSwGwLDRW4tzsjQhPuZnMKvVfWZEQ3p32WETzu3U/gGzGWuf4rLYXZrBAeusuA4wB8K0w0D0kYY3VcHZ93vlGZBKZXp6tf6CEsK+JtEC6mZf+/fTwSo+/QZenlNp5Dz2Vrc7F84cnBAYfjV5a6COOLzgbA6sKf6tt7B5ldH3k3NqyFpiXkHoIgWISHsV5s7C1W8dkJw2/otbzQNYqB5Dt5NOxLDc8r6wK+IKgGf8cB8C+fBYGytG7ZcjX1FAJVpcJNKoAVDliZ+AOdYVn/E9e3QRGJmTvP7My/8UQfT2MKVKfzsSHoo9WcExJsbicYyGJwnouAECAwEAAQ==";

export const subscriberCountJob: Job = {
  name: "subscriber-count",
  description: "Counts the readers signed up to the emails, printed locked",
  quiet: true,
  async run(ctx) {
    const totals = await ctx.db.transaction(
      async (tx) => {
        const [readers] = await tx.execute<Record<string, number>>(sql`
          select
            count(*) filter (where status = 'active')::int as active,
            count(*) filter (where status = 'pending')::int as pending,
            count(*) filter (where status = 'stopped')::int as stopped,
            count(*) filter (where status = 'active' and instant)::int as "sameDay",
            count(*) filter (where status = 'active' and digest_sent_at is not null)::int as "hadWeekly",
            count(*) filter (where status = 'active' and split_part(lower(email), '@', 2) in ('datblygu.cymru', 'commonsandco.com', 'edau.uk', 'edau.wales'))::int as "activeOurs",
            count(*) filter (where status = 'active' and confirmed_at > now() - interval '7 days')::int as "confirmed7",
            count(*) filter (where status = 'pending' and created_at > now() - interval '7 days')::int as "pending7",
            min(created_at)::date::text as "first"
          from subscribers`);
        const [paid] = await tx.execute<Record<string, number>>(sql`select count(*) filter (where status = 'active')::int as "monitors" from monitors`);
        return { ...readers, ...paid };
      },
      { accessMode: "read only" },
    );
    const key = createPublicKey({ key: Buffer.from(KEY, "base64"), format: "der", type: "spki" });
    const locked = publicEncrypt({ key, padding: constants.RSA_PKCS1_OAEP_PADDING, oaepHash: "sha256" }, Buffer.from(JSON.stringify(totals)));
    ctx.log(`totals, locked: ${locked.toString("hex")}`);
  },
};
