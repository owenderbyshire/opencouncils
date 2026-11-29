# Paid council monitors

Status: being built, switched off (`MONITORS_PAID` unset). Nothing charges anyone or emails anyone differently until Owen says so.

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

## Still to do

- Payments: Stripe checkout and webhook, following OpenSenedd Plus (inline prices, no Stripe products), after Owen chooses prices and confirms the Stripe account.
- The /follow page: offer a monitor, say same-day alerts are part of it, and tidy the Welsh-only wording (postcodes, planning).
- A confirmation email when a monitor starts, and terms.
- Forward plans in the email for monitored councils.
- Readers who already chose same-day alerts before the switch goes on: Owen decides whether they keep them free for a while, as on OpenSenedd.
