/**
 * Strings for "Council tax this year" on a council's page: England's and Wales's
 * Band D figures and Northern Ireland's rates. English only, as the rest of OpenCouncils.
 */
import { defineMessages } from "../server";

const en = {
  title: "Council tax this year",
  titleRates: "Rates this year",
  // England, a council that sends the bills.
  areaLabel: "Band D bill in {short}, {year}",
  areaHelp: "The yearly bill for a home in Band D, the middle band, with the police, fire and parish council parts included.",
  ownOf: "{name} sets {own} of this itself.",
  ownOfRest: "The rest goes to the other bodies on the bill: the police, the fire service and, where the area has them, a county council, a mayor and parish councils.",
  ownBar: "{name}'s own part is {own} of the {area} Band D bill.",
  // England, a county council.
  ownLabel: "{name}'s part of a Band D bill, {year}",
  ownHelp: "A county council sends no bills. The district council collects this with its own part and the police, fire and parish parts, so the whole bill differs from district to district.",
  up: "{pct} more than last year",
  down: "{pct} less than last year",
  same: "The same as last year",
  ownUp: "That part is {pct} more than last year.",
  ownDown: "That part is {pct} less than last year.",
  ownSame: "That part is the same as last year.",
  among: "Among England's {n} billing areas",
  amongWales: "Among Wales's {n} councils",
  averageWales: "Wales average",
  areaHelpWales: "The yearly bill for a home in Band D, the middle band, averaged across the area, with the police and community council parts included.",
  ownOfRestWales: "The rest goes to the police and to community councils.",
  areaUp: "The whole bill is {pct} more than last year.",
  areaDown: "The whole bill is {pct} less than last year.",
  areaSame: "The whole bill is the same as last year.",
  sourceWales: "Council tax levels in Wales, {year}",
  sourceByWales: "Welsh Government.",
  summaryAverageWales: " Wales's average is {w}.",
  amongCounties: "Among England's {n} county councils",
  average: "England average",
  other: "Another council",
  summary: "{name}: {v}. The {n} figures run from {min} to {max}.",
  summaryAverage: " England's average is {w}.",
  source: "Council tax levels set by local authorities in England, {year}",
  sourceBy: "UK Government.",
  // Northern Ireland.
  ratesLabel: "{name}'s district rate, {year}",
  ratesUnit: "for each £1 of a home's value",
  ratesHelp: "Northern Ireland has rates in place of council tax. A home's yearly bill is its capital value multiplied by two rates added together: the district rate the council sets and the regional rate the Executive sets, which is the same everywhere.",
  ratesBar: "District rate {district} and regional rate {regional} for each £1 of a home's value.",
  district: "District rate, set by the council",
  regional: "Regional rate, set by the Executive",
  amongRates: "Among Northern Ireland's {n} councils",
  ratesSource: "Rate poundages, {year}",
  ratesSourceBy: "Department of Finance.",
};

export const councilTaxMessages = defineMessages({ en, cy: en });
