/**
 * Strings for paid council monitors: the panel on /follow and the email sent
 * when a monitor starts. English only: OpenCouncils serves no Welsh pages, so
 * the Welsh entries repeat the English to satisfy the type.
 */
import { defineMessages } from "../server";

const en = {
  title: "Council monitor or topic watch",
  lede: "The Saturday email stays free. A council monitor adds a plain-English summary of each meeting at the councils you choose once its minutes are out, and an alert on the day we find something you follow.",
  gets: [
    "A summary of each meeting at your monitored councils once its minutes are out, and a preview of the main meetings from their reports. Summaries are written by AI from the council's own documents and say so.",
    "An email on the day we find a new agenda or decision that matches your councils, subjects or words.",
  ],
  planOne: "One council, £25 a month",
  planFive: "Up to five councils, £50 a month",
  planTopic: "Topic watch: one subject across every council we read, £150 a month",
  topicLegend: "Subject to watch",
  topicHint: "An alert on the day we find a decision on this subject at any council we read, and the decisions planned on it at councils whose lists we can read, in your Saturday email.",
  topicLine: "Your topic watch follows {topic} across every council we read.",
  topicAcross: "{topic}, across every council we read",
  topicNext: "Your next payment is due on {date}.",
  topicEnds: "It ends on {date}. You won't be charged again.",
  topicPastDue: "Your last payment didn't go through. Stripe will try your card again; update it to keep your topic watch.",
  chooseTopic: "Choose a subject",
  changeTopic: "Change subject",
  saveTopic: "Save subject",
  councilsLegend: "Councils to monitor",
  councilsHint: "Choose from the councils you follow whose meeting papers we read, up to the number your plan covers. To add a council, tick it in your choices above and save first.",
  noCouncils: "For a council plan, follow at least one council whose meeting papers we read, and save your choices first. A topic watch needs no councils.",
  activeLine: "Your monitor covers {councils}. Your next payment is due on {date}.",
  grantedLine: "Your monitor covers {councils}.",
  edauLine: "Your Edau UK plan includes this monitor. It covers {councils} and runs while your plan does.",
  cancelledLine: "Your monitor covers {councils} until {date}, then ends. You won't be charged again.",
  pastDueLine: "Your last payment didn't go through. Stripe will try your card again. Update it to keep your monitor, which covers {councils}.",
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
    cancelled: "Your plan is cancelled. It runs to the end of the month you've paid for, and you won't be charged again. We'll email you to confirm.",
    kept: "Your plan carries on as before.",
    cancelError: "We couldn't change your plan just now. Please try again, or email feedback@datblygu.cymru.",
  },
  /**
   * What the sign-up says once same-day alerts need a monitor (sameDayNeedsMonitor in src/data/monitors.ts). Before then its
   * own words offer them free. A reader who can have them gets a box to tick, and anyone else what they cost.
   */
  signUp: {
    lede: "A free email every Saturday: what your councils have decided, in plain words, and what's coming up. Add words to watch for, and we'll list what we find. If there's nothing to report, no email is sent.",
    instantHint: "Part of your plan. As well as the Saturday email, we'll send a short alert on the day we find a new agenda or decision that matches your choices.",
    instantFree: "Free for you until {date}, because you had it before council monitors went on sale. After that it comes with a council monitor, from £25 a month.",
    sameDay: "To hear on the day we find a match, you need a council monitor, from £25 a month.",
    sameDayMore: "What a monitor gives you",
    notOnSale: "Emails on the day we find a match come with a council monitor. New monitors aren't on sale at the moment.",
    /** In the confirmation email's list of what was asked for. */
    instant: "Alerts on the day we find a match, while you have a council monitor",
  },
  /** What can be bought, for a visitor to /follow whose address we don't know yet (src/components/paid-extras.tsx). */
  extras: {
    title: "If you need more than the free email",
    lede: "The Saturday email stays free. These are paid for.",
    monitor: {
      name: "Council monitor",
      price: "£25 a month for one council, £50 for up to five",
      gives:
        "Each meeting at the councils you choose once its minutes are out, usually with a short summary, and a preview of the main meetings from their reports. An email on the day we find a new agenda or decision that matches your choices. The decisions they plan to take in the next eight weeks, where we can read their list. It covers only councils whose meeting papers we read.",
    },
    topic: {
      name: "Topic watch",
      price: "£150 a month",
      gives: "An email on the day we find a decision on one subject at any council we read, and the decisions planned on it at councils whose lists we can read.",
    },
    briefing: {
      name: "Briefing",
      price: "£10, or £50 for six",
      gives:
        "A written briefing on one council, or one subject across every council we read. It says what was decided in the past three months and what is coming up in the next eight weeks, and answers your question where the council records do.",
    },
    ai: "Summaries and briefings are written by AI from the councils' own records and say so.",
    how: "To buy one, sign up for the free email first. You choose on the page that opens once you've confirmed your address. The link at the foot of any of our emails brings you back to it.",
    terms: "Terms of sale",
  },
};

export const monitorMessages = defineMessages({ en, cy: en });
