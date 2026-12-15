/**
 * Strings for paid council monitors: the panel on /follow and the email sent
 * when a monitor starts. English only: OpenCouncils serves no Welsh pages, so
 * the Welsh entries repeat the English to satisfy the type.
 */
import { defineMessages } from "../server";

const en = {
  title: "Council monitor or topic watch",
  lede: "The Saturday email stays free. A council monitor adds a plain-English summary of every meeting at the councils you choose, and alerts the same day something you follow comes up.",
  gets: [
    "A summary of every meeting at your monitored councils, written once the minutes or papers are out. Summaries are written by AI from the council's own documents and say so.",
    "An email the same day a new agenda or decision matches your councils, subjects or words.",
  ],
  planLegend: "Plan",
  planOne: "One council, £25 a month",
  planFive: "Up to five councils, £50 a month",
  planTopic: "Topic watch: one subject across every council, £150 a month",
  topicLegend: "Subject to watch (topic watch only)",
  topicHint: "Same-day alerts when a council decides something on this subject, and every council's planned decisions on it in your Saturday email.",
  topicLine: "Your topic watch follows {topic} across every council.",
  topicAcross: "{topic}, across every council",
  topicNext: "Your next payment is due on {date}.",
  topicEnds: "It ends on {date}. You won't be charged again.",
  topicPastDue: "Your last payment didn't go through. Stripe will try your card again; update it to keep your topic watch.",
  chooseTopic: "Choose a subject",
  changeTopic: "Change subject",
  saveTopic: "Save subject",
  councilsLegend: "Councils to monitor (council plans only)",
  councilsHint: "Choose from the councils you follow: one for the one-council plan, up to five for the other. To add a council, tick it in your choices above and save first.",
  noCouncils: "For a council plan, follow at least one council above and save your choices first. A topic watch needs no councils.",
  termsTitle: "Terms",
  terms: [
    "You pay each month by card through Stripe. We never see your card details.",
    "Cancel any time from the billing link on this page. Your monitor runs to the end of the month you have paid for. We don't refund part months.",
    "No VAT is added. Datblygu Cyf, trading as DC Group, isn't registered for VAT.",
  ],
  agree: "I agree to these terms",
  buy: "Continue to payment",
  activeLine: "Your monitor covers {councils}. Your next payment is due on {date}.",
  grantedLine: "Your monitor covers {councils}.",
  edauLine: "Your Edau UK plan includes this monitor. It covers {councils} and runs while your plan does.",
  cancelledLine: "Your monitor covers {councils} until {date}, then ends. You won't be charged again.",
  pastDueLine: "Your last payment didn't go through. Stripe will try your card again. Update it to keep your monitor, which covers {councils}.",
  billing: "Change your card, see invoices or cancel",
  change: "Change monitored councils",
  saveCouncils: "Save monitored councils",
  status: {
    started: "Thank you. Your monitor starts as soon as Stripe confirms the payment, usually within a minute.",
    stopped: "Payment cancelled. Nothing was charged.",
    saved: "Your monitored councils are saved.",
    payments: "Monitors can't be bought yet.",
    terms: "Tick the box to agree to the terms.",
    councils: "Choose councils you follow, no more than your plan covers.",
    topic: "Choose a subject for your topic watch.",
    held: "You already have a monitor. Change its councils below, or cancel it first to choose another plan.",
  },
  instantHint: "Part of a council monitor. As well as the Saturday email, we'll send a short alert the same day a new agenda or decision matches your choices. Agendas and minutes are checked every morning.",
  email: {
    subject: "Your OpenCouncils monitor has started",
    intro: "Thank you. Your council monitor is running and covers:",
    gets: "What you get:",
    manage: "Change your choices, your card or cancel",
    help: "Questions? Email {contact}.",
  },
};

export const monitorMessages = defineMessages({ en, cy: en });
