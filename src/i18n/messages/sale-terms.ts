/**
 * What OpenCouncils says before and after someone buys a council monitor, a topic watch or briefing credits: the terms of
 * sale page, the key facts box above the button, the tick boxes, the line beside Stripe's button, our Cancel and Keep
 * buttons, and the emails sent after buying and after cancelling. Edau Legal's words for OpenSenedd (27 December 2026),
 * in English only, with OpenCouncils' products, prices and contacts. English only: OpenCouncils serves no Welsh pages, so
 * the Welsh entries repeat the English to satisfy the type. {price} is written as the site writes money; days are written
 * out by `formatDate`.
 */
import { SITE } from "@/lib/site";
import { defineMessages } from "../server";

const SELLER =
  "Datblygu Cyf, which runs OpenCouncils. It is registered in England and Wales, number 08107845, at Wild Meadow Cottage, Bonvilston, Vale of Glamorgan, CF5 6TQ. Email feedback@datblygu.cymru or phone 0800 955 1282.";

const FORM = (what: string) =>
  `You can use this form, but you don't have to. "To Datblygu Cyf, Wild Meadow Cottage, Bonvilston, Vale of Glamorgan, CF5 6TQ, feedback@datblygu.cymru: I give notice that I cancel my contract for ${what}.\nOrdered on:\nName:\nAddress:\nSignature (only if on paper):\nDate:"`;

const MOVE = {
  h: "If OpenCouncils moves to another company",
  p: [
    "If OpenCouncils moves to another company, your monitor and any unused briefing credits move with it at the same price and on the same terms, unless you tell us you'd rather they didn't. We'll email you at least 14 days before, to say which company it is, when they move and how to say no. If you say no, your monitor ends before the move and your unused credits are cancelled. We'll refund the time and credits you've paid for and haven't used, within 14 days, in the way you paid, or by bank transfer if you agree. If you say nothing, they move, and so do any saved card details, so that the new company can take your monitor payments. You can still cancel within 14 days after the move and get that refund. If we've already announced a move when you buy, we'll tell you before you pay.",
  ],
};

/** OpenCouncils' privacy notice. It must be live before anything goes on sale (Edau Legal, 27 December 2026). */
export const PRIVACY_PATH = "/privacy";

const PRIVACY = {
  h: "Your information",
  p: [`Our privacy notice explains how we use your information: ${SITE.url}${PRIVACY_PATH}`],
};

const en = {
  title: "Terms of sale",
  description: "Terms of sale for OpenCouncils' council monitors, topic watches and briefing credits.",
  /** Set on release day. */
  updated: "Last updated 29 December 2026",
  monitorsTitle: "Council monitors and topic watches",
  briefingsTitle: "Briefings",
  monitors: [
    {
      h: "Who you're buying from",
      p: [`Council monitors and topic watches are sold by ${SELLER}`],
    },
    {
      h: "What you're buying",
      p: [
        "A monthly subscription that adds to the free Saturday email. A council monitor gives you each meeting at the councils you choose once its minutes are out, usually with a short summary, a preview of the main meetings from their reports, an email on the day we find a new agenda or decision that matches your choices, and the decisions your councils plan to take in the next eight weeks, where we can read their list. A topic watch gives you an alert on the day we find a decision on one subject at any council we read, and the decisions planned on it at councils whose lists we can read. A monitor can cover only councils whose meeting papers we read.",
        "Summaries are written by AI from the council's own documents and say so. Each one links to the documents it rests on.",
      ],
    },
    {
      h: "Plans and prices",
      p: [
        "One council, £25 a month. Up to five councils, £50 a month. A topic watch, one subject across every council we read, £150 a month. The price you pay is the price shown when you buy. Datblygu Cyf isn't registered for VAT, so no VAT is charged.",
        "You can change the councils or the subject your plan covers at any time, from the link at the foot of any of our emails.",
      ],
    },
    {
      h: "Paying and renewing",
      p: [
        "You pay for each month in advance, by card through Stripe. We never see your card details. Your plan renews automatically each month until you cancel. About every six months we'll email you a reminder, between three and seven days before a payment.",
        "We may change our prices. A change applies from your next renewal, and we'll tell you at least 30 days before. If you don't accept it, you can cancel before the renewal.",
      ],
    },
    {
      h: "Cancelling and refunds",
      p: [
        "You can cancel at any time, with no notice, from the link at the foot of any of our emails, or by emailing us. Your plan carries on until the end of the month you've paid for, and then stops. We don't refund part of a month, except as set out below.",
        "If you subscribe as an individual, for yourself and not for a business, you can cancel within 14 days of the day you buy the plan, without giving a reason. Tell us by email, phone or post. Your plan stops when you tell us, and we'll refund everything you paid for that period within 14 days, to the card you used.",
        "If the service stops for more than seven days because of a fault on our side, we'll extend your plan by the time lost, or refund that part of your fee if you prefer.",
        "These terms don't take away your legal rights if the service isn't provided with reasonable care and skill or isn't as described. If you have a complaint, email feedback@datblygu.cymru and we'll reply within five working days.",
        FORM("an OpenCouncils council monitor or topic watch"),
      ],
    },
    {
      h: "What the service is",
      p: [
        "Everything comes from councils' own published records. We work to make it accurate and complete, but a council's site can be late, wrong or unreadable, and a summary can get something wrong. It isn't legal, financial or professional advice. Check the council's documents before relying on a point for an important decision.",
      ],
    },
    PRIVACY,
    MOVE,
    {
      h: "The law",
      p: ["These terms are governed by the law of England and Wales."],
    },
  ],
  briefings: [
    {
      h: "Who you're buying from",
      p: [`Briefings are sold by ${SELLER}`],
    },
    {
      h: "What you're buying",
      p: [
        "You buy credits. Each credit pays for one written briefing on one council, or on one subject across every council we read, written from the meeting records OpenCouncils holds. We email the briefing to you.",
        "A credit costs £10, or £50 for a pack of six. The price you pay is the price shown when you buy. Datblygu Cyf isn't registered for VAT, so no VAT is charged. Credits don't expire.",
      ],
    },
    {
      h: "When a briefing starts",
      p: [
        "A briefing starts being written as soon as you order it. We sometimes pause new orders until the 1st of the next month. Your credits keep. When you buy, you ask us to start each briefing as soon as you order it, and agree that you lose your right to cancel it once it's been sent to you.",
      ],
    },
    {
      h: "Cancelling and refunds",
      p: [
        "You can cancel a purchase within 14 days of buying, without giving a reason, and get your money back for any credits you haven't used. Tell us by email, phone or post. We'll refund you within 14 days, to the card you used.",
        "If we can't write a useful briefing on your subject, for example because we hold too few records on it, we'll tell you and return your credit automatically.",
        "If a briefing is faulty, for example it isn't about the subject you asked for, tell us and we'll put it right or return your credit. This doesn't affect your legal rights.",
        FORM("OpenCouncils briefing credits"),
      ],
    },
    {
      h: "What a briefing is",
      p: [
        "Briefings are written with the help of AI from councils' published meeting records, and say so. Each point lists the records it rests on, with links. A briefing is a summary of the public record. It isn't legal, financial or professional advice. Check the sources before relying on a point for an important decision.",
      ],
    },
    PRIVACY,
    MOVE,
    {
      h: "The law",
      p: ["These terms are governed by the law of England and Wales."],
    },
  ],

  factsTitle: "Before you start",
  factsMonth: [
    "We'll charge {price} today, then {price} every month until you cancel.",
    "There is no minimum term. The least you'll pay is {price}.",
    "We'll tell you at least 30 days before any price change, and you can cancel before it starts.",
    "Cancel at any time on this page, with no notice. The link at the foot of any of our emails brings you here. Your plan then runs to the end of the month you've paid for.",
    "About every six months we'll email you a reminder, between three and seven days before a payment.",
    "You also have a legal right to cancel within 14 days of buying the plan and get back what you've paid. The [terms of sale](terms) explain how.",
  ],
  /** Under what a monitor gives, with live counts: {n} councils whose agendas and minutes we hold, of {total}; {k} whose planned decisions we read. */
  reach: "We read the agendas and minutes of [{n} of the UK's {total} councils](councils), and the lists of planned decisions of [{k}](plans).",
  tickMonth: "I agree to the [terms of sale](terms). I understand I'll have to pay {price} today and every month until I cancel.",
  stripeMonth: "By pressing this button you agree to pay {price} today and every month until you cancel.",
  pay: "Go to payment",

  creditsLine: "You pay once, by card through Stripe. You can cancel within 14 days and get your money back for any credits you haven't used.",
  creditsTick:
    "I agree to the [terms of sale](terms). I want each briefing started as soon as I order it, and I understand that I lose my right to cancel it once it's been sent to me.",

  cancel: "Cancel plan",
  keep: "Keep my plan",
  cancelError: "We couldn't change your plan just now. Please try again, or email feedback@datblygu.cymru.",
  rightToCancel:
    "You're still within your 14-day right to cancel, which ends on {date}. If you'd rather stop now and get back what you've paid, email feedback@datblygu.cymru or phone 0800 955 1282.",
  billing: "Change your card or see invoices",

  welcomeSubject: "Your OpenCouncils plan",
  welcomeOne: "You have an OpenCouncils council monitor for one council: {covers}.",
  welcomeFive: "You have an OpenCouncils council monitor for up to five councils: {covers}.",
  welcomeTopic: "You have an OpenCouncils topic watch: {covers}.",
  welcomeMonth: [
    "You paid {price} today, and we'll charge {price} every month until you cancel. There is no minimum term. The least you'll pay is {price}. We'll tell you at least 30 days before any price change.",
    "To stop your plan at any time, with no notice, press Cancel plan on your page: {manage}. It then runs to the end of the month you've paid for. You can change your councils or subject there too.",
    "About every six months we'll email you a reminder, between three and seven days before a payment.",
    "You also have a legal right to cancel by {date} and get back anything you've paid. Email feedback@datblygu.cymru, phone 0800 955 1282 or write to us, and say you want to cancel. Your plan stops then, and we'll refund you within 14 days, to the card you used.",
  ],
  contract:
    "Your contract is with Datblygu Cyf, company number 08107845, registered in England and Wales. Address: Wild Meadow Cottage, Bonvilston, Vale of Glamorgan, CF5 6TQ. If you have a complaint, email us and we'll reply within five working days. The law also says a service must be provided with reasonable care and skill and match its description.",
  termsBelow: "Our terms of sale are below, and at {terms}",

  cancelSubject: "You've cancelled your OpenCouncils plan. It ends on {date}",
  cancelBody: [
    "We've received your request to cancel your {plan}. It ends on {date}. We won't charge you again.",
    "Until then everything works as it does now. If you change your mind, you can keep your plan from your page before that day: {manage}",
    "If you didn't ask for this, email feedback@datblygu.cymru.",
  ],

  /** For someone who has stopped our emails while they pay for a plan: on the page that says so, and in the one email sent when no page did. */
  runningPage: "Your {plan} is still running and being paid for. You can cancel it below.",
  runningSubject: "Your OpenCouncils {plan} is still running",
  runningBody: [
    "You've stopped the emails from OpenCouncils. That doesn't cancel your {plan}: it is still running and being paid for. To cancel it, use this link: {manage}",
    "If you don't cancel it, you can start the emails again from the same link.",
  ],

  planOne: "council monitor",
  planFive: "council monitor",
  planTopic: "topic watch",

  creditSubject: "Your OpenCouncils briefing credits",
  creditBody:
    "You've bought {n} OpenCouncils briefing {credits} for {price}. Each pays for one briefing, sent to you by email. You can cancel until the end of {date} and get your money back for any credits you haven't used: email feedback@datblygu.cymru, phone 0800 955 1282 or write to Datblygu Cyf, Wild Meadow Cottage, Bonvilston, Vale of Glamorgan, CF5 6TQ. When you paid, you asked us to start each briefing as soon as you order it, and agreed that you lose your right to cancel it once it's been sent to you.",
  creditOne: "credit",
  creditMany: "credits",
  orderBriefings: "Order a briefing: {manage}",

  refundSubject: "Your OpenCouncils plan has been cancelled",
  refundBody:
    "We've cancelled your {plan} under your 14-day right to cancel. It ended on {date}. We'll refund {amount} to the card you used by {refundBy}. We won't charge you again.",
};

export const saleTermsMessages = defineMessages({ en, cy: en });
