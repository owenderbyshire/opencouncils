/**
 * The privacy notice (/privacy). Edau Legal wrote the words and Owen approved them on 27 December 2026: a change to what
 * it says goes to Legal first. On 30 December Owen changed the company's trading name in "Who we are", and nothing else. English only: OpenCouncils serves no Welsh pages, so the Welsh entry repeats the English
 * to satisfy the type. `**text**` is bold and `[text](key)` a link (src/i18n/rich.tsx).
 */
import { defineMessages } from "../server";

/** The day the notice was published, or its words last changed. */
export const NOTICE_WRITTEN = "2026-12-31";

export const NOTICE_LINKS = {
  email: "mailto:edau@datblygu.cymru",
  phone: "tel:+448009551282",
  planning: "/planning",
  ico: "https://ico.org.uk",
  icoPhone: "tel:+443031231113",
};

/** A paragraph, or a list of points. */
type Block = string | string[];

const ALERTS_KEPT = {
  /** While old addresses are not deleted yet. */
  untilAsked:
    "Email alerts, and any record of the advert or site that brought you here: until you ask us to delete them. Stopping the emails doesn't delete them yet, and nor does leaving a sign-up unconfirmed.",
  /** Once they are (pipeline/jobs/expire-subscribers.ts). */
  thirtyDays:
    "Email alerts, and any record of the advert or site that brought you here: until you stop the emails. If you stop them, or never confirm your sign-up, we delete these within 30 days.",
};

function notice(alertsKept: string): Array<{ id: string; title: string; body: Block[] }> {
  return [
    {
      id: "who",
      title: "Who we are",
      body: [
        "OpenCouncils is run by Datblygu Cyf, trading as Commons&Co, which is the data controller. It is registered in England and Wales, number 08107845, at Wild Meadow Cottage, Bonvilston, Vale of Glamorgan, CF5 6TQ. Email [edau@datblygu.cymru](email) or phone [0800 955 1282](phone). This notice covers opencouncils.com, the planning guide at [opencouncils.com/planning](planning) and OpenCouncils' emails.",
      ],
    },
    {
      id: "readers",
      title: "If you use the site",
      body: [
        [
          "Email alerts: we hold your email address, your choices and a record of what we've sent, only to send the emails. We do this with your consent, and every email has a link that stops them.",
          "Postcodes: we send a postcode you look up to postcodes.io to find the council and ward. We may keep it and the result for up to 30 days, but not who asked.",
          "Messages to us: we use your message and contact details to reply. Our legal basis is our legitimate interest in answering you.",
          "If you pay: Stripe takes your payment and holds your card details. We hold a record of what you bought. Our legal basis is our contract with you and our legal duty to keep accounts, and we keep payment records for at least six years.",
          "Visits: we count page views without cookies, and our host keeps logs of requests. These can include your internet address, and any words or postcode you searched for. Our legal basis is our legitimate interest in running a secure site that works well.",
        ],
      ],
    },
    {
      id: "records",
      title: "If you're named in council records",
      body: [
        "We copy published records about the UK's councils, from the councils and the other publishers named on our site. They include:",
        [
          "Councillors: names, parties, posts, council contact details, links to photos, attendance, declared interests and what the minutes record.",
          "People who have stood for election since 2022: names, parties, votes and whether they were elected. These come from Democracy Club, and Scottish vote counts from a file published by Gerry Mulvenna.",
          "Planning applications: the site's address, the council's description, the decision and sometimes the reasons. These come from councils, UK PlanIt and OpenCouncil. A description can name someone.",
          "Other people named in agendas, minutes and reports, such as council staff and members of the public who spoke.",
        ],
        "Our legal basis is our legitimate interest, and the public's, in following what councils decide. Where a record shows a politician's party, we rely on the fact that they have made it public themselves.",
        "Anyone can download and reuse much of this, including every candidate's name, and we can't change copies they already have. We also pass records to Edau UK, which we run too and which some organisations may pay to use.",
        "If something about you is wrong, or you object to being named, email us. We'll consider what you say and reply.",
      ],
    },
    {
      id: "cookies",
      title: "Cookies",
      body: ["Your browser remembers if you choose dark mode or close a message."],
    },
    {
      id: "companies",
      title: "Who handles information for us",
      body: [
        [
          "Vercel hosts the site, counts page views and keeps the logs. Neon holds the database. Resend sends our emails. Other companies run our scheduled jobs.",
          "AI services write summaries from the public records, and help us write and manage our emails and contacts. They can see people named in the records and, if you write to us, your name, contact details and message.",
          "An email provider holds the messages we send and receive.",
        ],
        "We don't sell your information. We share it with others only where the law requires it, or if OpenCouncils moves to a new owner. If that happens, we'll tell you beforehand.",
        "Some of these companies are based in the United States or the European Union, or may handle information there. Where they do, the transfer is covered by UK rules that recognise the country's protections, by the UK-US data bridge or by contract terms approved for use in the UK. Email us if you'd like to know which applies.",
      ],
    },
    {
      id: "how-long",
      title: "How long we keep it",
      body: [
        [
          alertsKept,
          "Messages to us: for as long as we need them to deal with what you asked.",
          "Council records, election results and planning applications: we keep these as part of the public record, including after a councillor leaves office.",
        ],
      ],
    },
    {
      id: "rights",
      title: "Your rights",
      body: [
        "You can ask us for a copy of your information, or to correct it, delete it, limit how we use it or pass it to another service. You can withdraw consent at any time.",
        "**You have the right to object to anything we do on the basis of legitimate interests, including being named in the records we copy.**",
        "Email [edau@datblygu.cymru](email). We'll normally reply within one month.",
      ],
    },
    {
      id: "complaints",
      title: "Complaints",
      body: [
        "Email [edau@datblygu.cymru](email) with \"Data protection complaint\" in the subject. We'll acknowledge it within 30 days, look into it and tell you the outcome. You can also complain to the Information Commissioner's Office at [ico.org.uk](ico) or on [0303 123 1113](icoPhone).",
      ],
    },
  ];
}

const en = {
  title: "OpenCouncils privacy notice",
  description: "What OpenCouncils holds about people who use the site and people named in council records, how long we keep it, and how to have it put right or deleted.",
  updated: "Last updated: {date}",
  untilAsked: notice(ALERTS_KEPT.untilAsked),
  thirtyDays: notice(ALERTS_KEPT.thirtyDays),
};

export const privacyMessages = defineMessages({ en, cy: en });
