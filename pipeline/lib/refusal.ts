/**
 * Is a council site refusing us, or only slow or broken? Owen's rule (22 December 2026): a site that clearly says no
 * (its firewall refuses us, it sets a bot check, or its robots.txt closes the paths we read) is not read any other
 * way. One that is slow, faulty or unclear is not refusing: it is read directly, gently, under our own name.
 */
export type SiteAnswer =
  /** It answered and we may read it. */
  | "open"
  /** Its robots.txt closes the council records we read. */
  | "robots"
  /** A bot check stands in front of it. */
  | "bot-check"
  /** It answered that we are forbidden. */
  | "forbidden"
  /** The council told us so itself, when Owen asked for access. */
  | "in-writing"
  /** It answered, but with an error or a certificate that can't be trusted. */
  | "faulty"
  /** Nothing came back, which may be a fault, a slow server or a network that drops us: not known to be a refusal. */
  | "no-answer";

/** The answers that count as a clear no. */
export const CLEAR_NO: ReadonlySet<SiteAnswer> = new Set(["robots", "bot-check", "forbidden", "in-writing"]);

export interface Reply {
  status: number | null;
  body: string;
  /** The network error's code, when nothing came back. */
  code?: string;
}

const BOT_CHECK = /just a moment|cf-chl|captcha|incapsula|verify you are human|human verification|you are being redirected|checking your browser|azure waf|_Incapsula_/i;
const CERTIFICATE = /CERT|SSL|TLS|SELF_SIGNED|UNABLE_TO_|ALTNAME/i;

/** What one reply from a site's records says about whether we may read it. */
export function readAnswer(robotsAllow: boolean, reply: Reply): SiteAnswer {
  if (!robotsAllow) return "robots";
  if (reply.status === null) return reply.code && CERTIFICATE.test(reply.code) ? "faulty" : "no-answer";
  if (reply.status >= 200 && reply.status < 300 && !BOT_CHECK.test(reply.body.slice(0, 4000))) return "open";
  if (BOT_CHECK.test(reply.body.slice(0, 4000))) return "bot-check";
  if (reply.status === 401 || reply.status === 403 || reply.status === 451) return "forbidden";
  return "faulty";
}
