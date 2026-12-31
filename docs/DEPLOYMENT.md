# Deployment

OpenCouncil runs on three services, all separate from OpenSenedd.

## GitHub

Repository `owenderbyshire/localrecord`.

Actions secrets (Settings, Secrets and variables, Actions):

- `DATABASE_URL_DIRECT`: the Neon direct (unpooled) connection string.
- `REVALIDATE_SECRET`: any long random string; the same value as in Vercel.
- `ANTHROPIC_API_KEY`: for meeting summaries. Without it the pipeline skips summaries.
- `RESEND_API_KEY` (optional): emails the owner when the AI account runs out of credit, and readers who signed up for the email alerts.
- `EMAIL_TOKEN_SECRET` (for the email alerts): any long random string; the same value as in Vercel. It signs the links in each email.

Actions variables:

- `SITE_URL`: the production URL, so the pipeline can refresh cached pages. It must be the address the site answers at (`https://www.opencouncils.com`), not one that sends people on to it: a mail program's stop button posts to it.
- `ALERTS_FROM` (optional): the name and address emails come from, in place of `OpenCouncils <alerts@opencouncils.com>` (`src/lib/email/send.ts`). Its domain must be verified in Resend first.
- `ADMIN_EMAIL` (optional).

The `Data pipeline` workflow runs daily at 05:15 UTC and can be run by hand with a job and arguments, for example a backfill:

- job `meetings`, args `--council cardiff --from 2022-05-01`
- then job `meeting-details`, args `--council cardiff --from 2022-05-01`
- then job `summaries`, args `--council cardiff --limit 200`

## Vercel

Project `localrecord`, linked to the repository, region `lhr1` (`vercel.json`). The build command is `pnpm vercel-build`, which applies migrations on production builds before building.

Environment variables:

- `DATABASE_URL`: the Neon pooled connection string. Added automatically when the Neon database is created from the project's Storage tab.
- `DATABASE_URL_DIRECT`: the unpooled string (Neon via Vercel provides it as `DATABASE_URL_UNPOOLED`; copy it across).
- `NEXT_PUBLIC_SITE_URL`: the production URL.
- `REVALIDATE_SECRET`: as above.
- `RESEND_API_KEY` and `EMAIL_TOKEN_SECRET`: as above, for the email that confirms a sign-up. A change to either takes effect with the next production build.

## Email alerts

They go out once the settings above are in both GitHub and Vercel, and the sender's domain is verified in Resend. Each night the `checks` job asks the website whether it can save a sign-up, send the confirmation email and take a mail program's stop button, and fails with what is missing. It can't see whether Resend has verified the domain: a sign-up on `/follow` shows that.

An email that gets no answer from Resend, or a fault, is asked for up to four times, and for up to 18 seconds while Resend says that it is still at work on it, always with the same key, so that it is sent once (`src/lib/email/send.ts`). When it still may or may not have gone, the sign-up form says so and lets the reader ask again.

Every site on the Resend account shares its allowance. When a Saturday's weekly emails reach that, the rest go on Sunday and Monday.

## Neon

One Neon project for OpenCouncil, region London (aws-eu-west-2), created from the Vercel project's Storage tab.
