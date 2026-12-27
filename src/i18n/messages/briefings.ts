/**
 * Strings for paid briefings: the panel on /follow. English only: OpenCouncils
 * serves no Welsh pages, so the Welsh entries repeat the English to satisfy the type.
 * The terms follow OpenSenedd's briefing terms.
 */
import { defineMessages } from "../server";

const en = {
  title: "Briefings",
  lede: "A written briefing on one council, or one subject across every council we read. It says what was decided in the past three months and what is coming up in the next eight weeks, and answers your question where the council records do.",
  /** In Edau Legal's words. It has to come before the order button. */
  late: "Minutes often come out weeks after a meeting, so a very recent decision may not be in it yet.",
  price: "£10 for one briefing, or £50 for six.",
  soon: "Sent by email, usually within the hour.",
  later: "Sent by email the next morning.",
  how: "Briefings are written by AI from the meeting records we hold and say so. Each point lists the records it rests on, with links.",
  credits: "You have {n} briefing credits.",
  creditsOne: "You have 1 briefing credit.",
  orderTitle: "Order a briefing",
  kindLegend: "Briefing on",
  kindCouncil: "One council",
  kindTopic: "One subject, across every council we read",
  councilLabel: "Council",
  chooseCouncil: "Choose a council",
  topicLabel: "Subject",
  chooseTopic: "Choose a subject",
  pickHint: "Fill in the one that matches your choice above.",
  questionLabel: "Your question (optional)",
  questionHint: "For example, what has the council decided about school transport? We answer it only where the records do.",
  order: "Order briefing (uses one credit)",
  buyTitle: "Buy credits",
  packLegend: "Credits",
  packOne: "One briefing, £10",
  packSix: "Six briefings, £50",
  yours: "Your briefings",
  orderLine: "{subject}, ordered {date}",
  state: {
    queued: "waiting to be written",
    running: "being written",
    done: "sent",
    failed: "couldn't be written, credit returned",
  },
  status: {
    bought: "Thank you. Your credits are added as soon as Stripe confirms the payment, usually within a minute.",
    stopped: "Payment cancelled. Nothing was charged.",
    ordered: "Thank you. Your briefing is ordered and one credit has been used. We'll email it to you.",
    payments: "Briefings can't be bought yet.",
    terms: "Tick the box to agree to the terms.",
    pack: "Choose how many credits to buy.",
    council: "Choose a council for your briefing.",
    topic: "Choose a subject for your briefing.",
    credits: "You have no briefing credits left. Buy one below.",
    paused: "We aren't taking new briefing orders until the 1st of next month. Your credits keep.",
  },
};

export const briefingMessages = defineMessages({ en, cy: en });
