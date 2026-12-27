/**
 * Stops new sales of council monitors, topic watches and briefing credits, and nothing else (NEW_SALES_OFF=1 in Vercel).
 * Monitors already paid for keep working, credits can still be spent, Cancel and the billing page still work, the terms
 * stay up and Stripe's events are still read, so the emails the law requires still go. Use this, never MONITORS_PAID,
 * BRIEFINGS_PAID or the webhook secret, to stop selling once anyone has bought (Edau Legal, 27 December 2026).
 */
export const NEW_SALES_OFF = process.env.NEW_SALES_OFF === "1";
