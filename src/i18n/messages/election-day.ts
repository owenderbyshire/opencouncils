/**
 * Strings for the election guide at /elections and the line on each council's
 * page. English only, as the rest of OpenCouncils.
 */
import { defineMessages } from "../server";

const en = {
  title: "Council elections, {date}",
  lede: "{n} of the UK's {total} councils are due to hold an election on {day}.",
  days: { one: "day to go", other: "days to go" },
  notYet: "The list of councils voting has not been read yet.",
  mapTitle: "Where the votes are",
  mapLabel: "A map of the UK with one dot for each council. Councils voting are in the colour of the party with the most seats now, and the rest are grey. The figures are in the lists beside it.",
  dotsMajority: "Voting: one party has a majority",
  dotsLargest: "Voting: no majority",
  dotsNot: "No election that day",
  nationsTitle: "By nation",
  nationAll: "All {total} councils",
  nationSome: "{n} of {total} councils",
  reorg: "{n} of these councils are in parts of England being reorganised. Where a change is confirmed, the government expects the councillors elected that day to serve about two years instead of four.",
  reorgLink: "Councils being reorganised",
  holdTitle: "Who has the most seats going in",
  holdLede: "The councils voting, by the party with the most seats on each today.",
  holdBar: "Councils voting, by the party with the most seats",
  holdOther: "Independents and local groups",
  holdNote: "Northern Ireland's councils share power between parties, so they are not counted here. Nor is a council where two groups tie.",
  listTitle: "The councils voting",
  all: "All",
  council: "Council",
  now: "Most seats now",
  wards: "Wards voting",
  counted: "How votes are counted",
  majority: "{party}, majority",
  largest: "{party}, no majority",
  shared: "Power is shared",
  unclear: "No one group ahead",
  wardsPending: "Not listed yet",
  fptp: "First past the post",
  stv: "Single transferable vote",
  howTitle: "How the votes are counted",
  fptpHelp: "You mark a cross for each seat in your ward, and the candidates with the most votes win. {n} of these councils use it.",
  stvHelp: "You rank the candidates in order. Seats are shared out to match those rankings, so a ward's councillors usually come from more than one party. {n} of these councils use it.",
  source: "The list of elections is Democracy Club's, read on {date}. It can change before polling day, and wards are added as they are confirmed. Seat figures are from Open Council Data UK, May {year}.",
  added: {
    one: "{councils} is not on that list yet. It is here because it is due to vote that day in [the Government's timetable of council elections](timetable).",
    other: "{councils} are not on that list yet. They are here because they are due to vote that day in [the Government's timetable of council elections](timetable).",
  },
  councilLine: "Next election: {day}.",
  wardLine: "This ward votes next on {day}.",
  wardCouncilLine: "The council's next election is on {day}.",
  councilLink: "Every council voting that day",
};

export const electionDayMessages = defineMessages({ en, cy: en });
