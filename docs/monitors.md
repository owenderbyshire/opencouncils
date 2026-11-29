# Paid council monitors

Status: built, switched off (`MONITORS_PAID` unset). Nothing charges anyone or emails anyone differently until Owen says so.

Prices (Owen, 29 November 2026): £25 a month for one council, £50 a month for up to five. Monthly, no trial, no VAT.

## What a monitor gives

The free Saturday email stays open to anyone. A paid monitor adds:

1. Every meeting of the monitored councils summarised. The summaries job takes monitored councils first, inside the same monthly cap (`SUMMARY_MONTHLY_BUDGET_GBP`, £60). If monitors outgrow the cap, raising it is Owen's decision.
2. Same-day alerts (the `instant` choice on /follow). With the switch on they go only to readers with a live monitor.
3. Forward plans of key decisions for the monitored councils in the email (to come).

## How it works

- `monitors` table: one row per reader (keyed by the subscriber id from the weekly email), the plan, the councils covered, a status and the date it is paid until. No card details: Stripe holds those.
- `src/lib/monitors/plans.ts`: the plans and how many councils each covers. Prices are added with payments, once Owen has chosen them.
- `src/lib/monitors/access.ts`: the switch and the rules. A monitor counts while active or granted and not past its end; a cancelled one to the end of the period paid for; a failed renewal for seven days while Stripe tries again.
- `pipeline/lib/monitors.ts`: the readers and councils with a live monitor, for the jobs. Empty while the switch is off.
- No accounts: a reader is known by the signed "manage" link in their emails. The monitor panel sits at the foot of /follow when they open that link (`src/components/monitor-panel.tsx`). They choose a plan and which of the councils they follow it covers, and agree to the terms.
- `POST /api/monitor/checkout` starts a Stripe Checkout with inline prices, so no Stripe products are needed. `/api/monitor/billing` opens Stripe's billing page (card, invoices, cancel). `/api/monitor/councils` changes the councils a live monitor covers.
- `POST /api/stripe/webhook` keeps the `monitors` row in step (`src/lib/monitors/sync.ts`) and sends one email when a monitor starts (`src/lib/monitors/email.ts`). Stripe sends the receipts. Every checkout carries metadata `site: opencouncils`, and events without it are ignored.

## Switching on

1. Stripe: `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in Vercel. Webhook endpoint `https://<domain>/api/stripe/webhook` with checkout.session.completed, customer.subscription.updated and customer.subscription.deleted. Turn on the customer billing portal in Stripe's settings.
2. If this is the same Stripe account as OpenSenedd, OpenSenedd's webhook must first learn to ignore other sites' checkouts: as it stands it would treat an OpenCouncils checkout as OpenSenedd monitoring. A separate Stripe account avoids this.
3. `MONITORS_PAID=1` in Vercel and as a GitHub Actions variable (the pipeline reads it for summaries and alerts).
4. Email (`RESEND_API_KEY`, `ALERTS_FROM`, `EMAIL_TOKEN_SECRET`) must already be set for the weekly email.

## Still to do

- The /follow page still has Welsh-only wording (postcodes, planning) to tidy.
- Forward plans in the email for monitored councils.
- Readers who already chose same-day alerts before the switch goes on: Owen decides whether they keep them free for a while, as on OpenSenedd.
