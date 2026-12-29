# Paid council monitors

Status: built, switched off (`MONITORS_PAID` unset). Nothing charges anyone or emails anyone differently until Owen says so. Nothing goes on sale before the free email alerts are on.

Prices (Owen, 29 November 2026): £25 a month for one council, £50 a month for up to five, £150 a month for a topic watch. Monthly, no trial, no VAT. Briefings: £10 each or £50 for six, with their own £20 a month AI cap (`BRIEFINGS_PAID`, off).

## What a monitor gives

The free Saturday email stays open to anyone. A paid monitor adds:

1. Each meeting of the monitored councils once its minutes are out, usually with a short summary. The summaries job takes monitored councils first, inside the same monthly cap (`SUMMARY_MONTHLY_BUDGET_GBP`, £60). If monitors outgrow the cap, raising it is Owen's decision. A few minutes come without one: a meeting read without its reports gets no summary (Owen, 13 December 2026), so no page may promise one with every meeting.
2. Same-day alerts (the `instant` choice on /follow). With the switch on they go only to readers with a live monitor.
3. Decisions on the forward plan for the monitored councils, due in the next eight weeks, in the Saturday email. Left out when the plan has nothing, so a council whose plan isn't read never looks as if it plans nothing.

## Topic watch

One subject (a topic from `data/curated/topics.ts`) followed across every council, for £150 a month. No AI spend: it reads what the site already holds.

- Same-day alerts when a decision on the subject comes out at any council, whether or not the reader ticked same-day alerts.
- In the Saturday email, every council's planned decisions on the subject due in the next eight weeks (up to 25), from forward plans tagged with the topic. Left out when there are none.
- Stored in `monitors.topics` (migration 0022). The reader changes the subject from the panel on /follow.

## Briefings

A reader buys credits (one for £10, six for £50, a one-off Stripe payment) and spends one on a written briefing about one council, or one subject across every council. Off until `BRIEFINGS_PAID=1`.

- Written by `pipeline/jobs/briefings.ts` from what the site already holds: the past three months of meeting records, the agenda for the next eight weeks and the forward plans. No web search. Every point cites records; a point whose figures aren't in a record it cites is dropped. The reader's optional question (300 characters) is answered only where the records do.
- Its own monthly cap, `BRIEFING_MONTHLY_BUDGET_GBP` (£20, Owen 29 November 2026), apart from the £60 for summaries. The order form closes when less than £1 is left; orders already placed wait for the 1st and the owner is emailed. One briefing costs about 3p to 10p on the default model.
- `briefing_credits` is a ledger (purchase +n, order -1, refund +1; a repeated webhook adds nothing). `briefing_orders` holds each order and the finished briefing (migration 0023).
- An order that can't be written (too few records, every point dropped) is marked failed, the credit is returned and the reader is told. Anything else (the API down) leaves it queued for the next run.
- Emailed with every record listed and linked (`src/lib/briefings/content.ts`). The panel on /follow (`src/components/briefing-panel.tsx`) shows credits, the order form, the buy form and recent orders.
- Written in the daily run, or straight away when the website has `GITHUB_DISPATCH_TOKEN` (a fine-grained token with Actions write on this repository), which starts the pipeline workflow's `briefings` job for that order in its own lane.
- Terms follow OpenSenedd's briefing terms: credits don't expire, 14 days to cancel unused credits, credit returned when a briefing can't be written.

To switch on: the Stripe steps below (same webhook endpoint, nothing more in Stripe), `BRIEFINGS_PAID=1` in Vercel and as a GitHub Actions variable, and optionally `GITHUB_DISPATCH_TOKEN` in Vercel.

## How it works

- `monitors` table: one row per reader (keyed by the subscriber id from the weekly email), the plan, the councils covered, a status and the date it is paid until. No card details: Stripe holds those.
- `src/lib/monitors/plans.ts`: the plans and how many councils each covers. Prices are added with payments, once Owen has chosen them.
- `src/lib/monitors/access.ts`: the switch and the rules. A monitor counts while active or granted and not past its end; a cancelled one to the end of the period paid for; a failed renewal for seven days while Stripe tries again.
- `pipeline/lib/monitors.ts`: the readers and councils with a live monitor, for the jobs. Empty while the switch is off.
- No accounts: a reader is known by the signed "manage" link in their emails. The monitor panel sits at the foot of /follow when they open that link (`src/components/monitor-panel.tsx`), and on the page that opens once they have confirmed their address. They choose a plan and which of the councils they follow it covers, and agree to the terms.
- A visitor to /follow whose address we don't know sees no price (Owen's choice, 28 December 2026). Prices are in the terms of sale, which the page and /about link to, and on a reader's own page. The box for same-day alerts shows only to a reader who can have them; anyone else reads that they need a monitor.
- `POST /api/monitor/checkout` starts a Stripe Checkout with inline prices, so no Stripe products are needed. `/api/monitor/billing` opens Stripe's billing page (card, invoices, cancel). `/api/monitor/councils` changes the councils a live monitor covers.
- `POST /api/stripe/webhook` keeps the `monitors` row in step (`src/lib/monitors/sync.ts`) and sends one email when a monitor starts (`src/lib/monitors/email.ts`). Stripe sends the receipts. Every checkout carries metadata `site: opencouncils`, and events without it are ignored.

## Selling within the law (December 2026)

Edau Legal's list for OpenSenedd, applied here in English (27 December 2026). Words in `src/i18n/messages/sale-terms.ts`.

- Terms of sale at `/follow/terms` (`#monitors`, `#briefings`): seller's details, the 14-day right to cancel, the cancellation form and what happens if OpenCouncils moves to another company. Set `updated` on release day.
- Before Stripe: each plan opens on its own (`<details>` in `src/components/monitor-panel.tsx`) with the key facts box and a tick box naming its price (`src/components/sale-parts.tsx`). Credits have their line and tick box above the button. Checkout is card only, in pounds (`adaptive_pricing` off), with no code box; a monthly plan's Stripe page carries the line beside its button (`custom_text`).
- Cancelling always works (Legal's must): Cancel, Keep and the billing link need only a valid manage link and `STRIPE_SECRET_KEY`, never an active reader or the selling switch (`STRIPE_READY`, `holder` in `src/app/api/monitor/form.ts`). A subscription Stripe hasn't ended always shows on the panel. The billing page names the setting with no switching or pausing (`PORTAL_CONFIG`, override with `STRIPE_PORTAL_CONFIG`). The panel reads Stripe's stop markers (`monitors.cancelling`), so it never promises a payment that won't come.
- Emails, each sent once (`billing_notices`, migration 0028) and retried by Stripe if sending fails, because the webhook then answers 500: welcome after buying a plan, a cancellation email within minutes, and the credits purchase email. The welcome and credits emails carry the full terms. Sent by `src/lib/monitors/plan-send.ts`, words in `plan-email.ts`.
- Buying a council monitor turns on the reader's same-day alerts (`subscribers.instant`, in `src/lib/monitors/sync.ts`), because the alerts job sends them only to readers who asked. A topic watch sends its own.
- Credits already paid for can be spent after the reader stops our emails (`holder` in the order route). The briefing panel's buying form is off for them.
- Stopping our emails doesn't cancel a plan, so nobody who does it is left paying without being told (`src/lib/monitors/after-stop.ts`). Our own stop button leads to their page, which shows the plan with its Cancel button and any credits. A mail program's stop button shows no page, so they get one email with the link to cancel. A plan is called running only while Stripe will charge for it again (`chargedAgain` in `src/lib/monitors/access.ts`).
- Old addresses are deleted within 30 days of a reader stopping (`pipeline/lib/expire-subscribers.ts`), but never while a plan is running, credits are unspent or a briefing is on its way. Payment records stay.
- Stopping sales: `NEW_SALES_OFF=1` in Vercel stops new checkouts and hides the buying forms, and nothing else (`src/lib/sales.ts`). Once anyone has bought, never switch off `MONITORS_PAID` or `BRIEFINGS_PAID` or remove `STRIPE_WEBHOOK_SECRET` to stop selling: the first two stop topic watches and unspent credits, and the last stops the emails the law requires. The terms page shows once `STRIPE_SECRET_KEY` is set and stays up while it is.
- Card only for plans: a monitor checkout uses Stripe's card-only payment method setting (`PLAN_PAYMENT_CONFIG` in `src/lib/monitors/stripe.ts`, shared with OpenSenedd's plans) and hides Link, so no Apple Pay, Google Pay or Link button skips the Subscribe step (Legal, 27 December 2026). Without the setting no plan is sold. Credits are one-off and keep `allowed_payment_method_types: ["card"]`.
- Before the first sale: OpenCouncils' privacy notice must be live at `/privacy` (`PRIVACY_PATH` in the terms), and the free email alerts must be on.
- Not built yet: the reminder about every six months that the facts box promises. It must be live before the first buyer's sixth payment, so by 20 June 2027 at the latest.

### Someone cancels within 14 days by email, phone or post

1. Reply within 24 hours. In Stripe, find the customer by their address and cancel the subscription now (not at the period end).
2. Refund everything they paid for that period, to their card, within 14 days of being told.
3. Send the refund email (`refundEmail` in `src/lib/monitors/plan-email.ts`) with the amount and the day the refund will reach them.

For briefing credits, refund the unused credits' share within 14 days and remove those credits with a row of minus that many, reason `cancelled`.

## Switching on

1. Stripe: `STRIPE_SECRET_KEY` and `STRIPE_WEBHOOK_SECRET` in Vercel. Webhook endpoint `https://<domain>/api/stripe/webhook` with checkout.session.completed, customer.subscription.updated and customer.subscription.deleted. Turn on the customer billing portal in Stripe's settings.
2. Same Stripe account as OpenSenedd (Owen, 29 November 2026). OpenSenedd PR #42 makes its webhook ignore these payments: it must be merged first.
3. `MONITORS_PAID=1` in Vercel and as a GitHub Actions variable, and `BRIEFINGS_PAID=1` in both when briefings are sold (`.github/workflows/pipeline.yml` passes them to the jobs). Set GitHub's on the day sales open, just before `NEW_SALES_OFF` goes from Vercel. Never sooner: from its first run with `MONITORS_PAID` on, the alerts job sends same-day alerts only to readers with a monitor and to those who already had them, and until sales open nobody else can buy one. Never later: while they are off there, a topic watch sends nothing and no briefing is written. The nightly checks fail when the site sells what the jobs wouldn't send, and pass while sales are stopped (`pipeline/lib/alerts-ready.ts`): run `checks` by hand once sales are open.
4. Email (`RESEND_API_KEY`, `EMAIL_TOKEN_SECRET`) must already be set for the weekly email.

## Readers who already have same-day alerts

Decided by Owen on 29 November 2026: they keep them free for three months. On its first run with the switch on, the alerts job records every reader who has same-day alerts at that moment, and the date three months on (pipeline_state `monitors:early-alerts`). Until then they keep getting alerts without a monitor. Anyone who turns alerts on later needs a monitor.

The sign-up page and the confirmation email follow the same moment: they offer same-day alerts free until monitors are on sale or that record is made, then say they are part of a council monitor (`sameDayNeedsMonitor` in `src/data/monitors.ts`).

Draft notice to those readers, for Owen to approve. It is not sent by anything in the code:

> Subject: Your same-day alerts from OpenCouncils
>
> Thank you for using OpenCouncils. From today, same-day alerts are part of a paid council monitor: £25 a month for one council, or £50 for up to five. A monitor also gets each meeting at your councils once its minutes are out, usually with a short summary, and the decisions they plan to take.
>
> You already had same-day alerts, so they stay free for you until [date three months on]. Your Saturday email stays free for good.
>
> To set up a monitor, or to change what you get, use the link at the foot of any of our emails.

## Included with an Edau UK plan

Owen, 15 December 2026, the same rule as Edau Wales and OpenSenedd: an Edau UK plan includes a council monitor here, and OpenCouncils keeps selling its own. Edau UK Personal includes a monitor of one council; Team and Organisation include a monitor of up to five. The topic watch and briefing credits stay paid.

- Each night Edau UK sends its whole member list to `POST /api/edau/members` (Edau's `pipeline/jobs/open-members.ts`, run by Pipeline UK). No readable address: each member is a keyed hash of their address, made with a secret only Edau and this site hold, and the request is signed with it (`src/lib/edau-members.ts`, a copy of Edau's `src/lib/open-members.ts`: change both together).
- Matched against confirmed Saturday email readers only. A match gets a monitor with `status = 'granted'` and `source = 'edau'` (migration 0025), paid until the day Edau says (Edau adds three days' grace). It starts on the councils the reader already follows; they change them on /follow like any monitor. Unmatched hashes are not kept.
- Never written over a running monitor paid through Stripe or given by hand. A reader who buys a monitor here replaces their Edau one. An Edau monitor whose member drops off the list ends that night.
- The panel on /follow says "Your Edau UK plan includes this monitor" and shows no billing button.

To switch on (after monitors are on): make one long random secret (at least 32 characters). Put it in Vercel here as `EDAU_MEMBERS_SECRET` with `EDAU_MEMBERS=1`, and in Edau's GitHub Actions secrets as `OPENCOUNCILS_MEMBERS_SECRET`, with the repository variable `OPEN_MEMBERS_UK=1`. Run Pipeline UK's `open-members --dry-run` first: it prints the counts it would send.
