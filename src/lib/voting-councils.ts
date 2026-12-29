import type { PartyBalanceRow } from "@/data/party-balance";
import type { ElectionDay } from "./also-voting";
import { leadOf, type Lead } from "./composition";
import { CURRENT_COUNCILS, type RegisterEntry } from "./register";

/** Who has the most seats on a council going into its election. */
export interface GoingIn extends Lead {
  /** More than half the seats, for one party or local group. As in the open data, independents are not a group, so they never have one. */
  majority: boolean;
  /** More than half the seats, whoever holds them. */
  most: boolean;
}

export interface VotingCouncils {
  voting: RegisterEntry[];
  /** The open data's row for each council whose seats are held, voting or not. */
  held: Map<string, PartyBalanceRow>;
  /** For each council voting: null where nobody is ahead, where its seats aren't held, and in Northern Ireland, whose councils share power. */
  leads: Map<string, GoingIn | null>;
  /** Those voting where no party or local group has more than half the seats. */
  noMajority: RegisterEntry[];
}

/** The councils voting on the next election day, and who has the most seats on each: what /elections and its share picture both say. */
export function votingCouncils(day: ElectionDay, balances: PartyBalanceRow[]): VotingCouncils {
  const held = new Map(balances.map((b) => [b.council, b]));
  const voting = CURRENT_COUNCILS.filter((c) => day.councils[c.id]);
  const leads: VotingCouncils["leads"] = new Map();
  for (const c of voting) {
    const b = c.nation === "Northern Ireland" ? undefined : held.get(c.id);
    const lead = b ? leadOf({ seats: b.seats, parties: b.parties.map((p) => ({ label: p.party, partyId: p.partyId, seats: p.seats })) }) : null;
    leads.set(c.id, lead && { ...lead, majority: Boolean(b!.majority), most: lead.majority });
  }
  return { voting, held, leads, noMajority: voting.filter((c) => held.has(c.id) && !held.get(c.id)!.majority) };
}
