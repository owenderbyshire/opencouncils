/**
 * Northern Ireland's councillors are elected for district electoral areas, each made of five to seven wards. A postcode is
 * looked up by its ward, so this says which area each ward is in.
 *
 * From the schedule of the District Electoral Areas (Northern Ireland) Order 2014, read on 27 December 2026:
 * https://www.legislation.gov.uk/uksi/2014/270/schedule/made
 * It has only the councils whose councillors we hold. Look again when the wards are next redrawn: one that keeps its name
 * can move to another area.
 */
export const ELECTORAL_AREAS: Record<string, Record<string, string[]>> = {
  belfast: {
    Balmoral: ["Belvoir", "Finaghy", "Malone", "Musgrave", "Upper Malone"],
    "Black Mountain": ["Andersonstown", "Ballymurphy", "Beechmount", "Collin Glen", "Falls Park", "Shaw's Road", "Turf Lodge"],
    Botanic: ["Blackstaff", "Central", "Ormeau", "Stranmillis", "Windsor"],
    Castle: ["Bellevue", "Cavehill", "Chichester Park", "Duncairn", "Fortwilliam", "Innisfayle"],
    Collin: ["Dunmurry", "Ladybrook", "Lagmore", "Poleglass", "Stewartstown", "Twinbrook"],
    Court: ["Ballygomartin", "Clonard", "Falls", "Forth River", "Shankill", "Woodvale"],
    Lisnasharragh: ["Cregagh", "Hillfoot", "Merok", "Orangefield", "Ravenhill", "Rosetta"],
    Oldpark: ["Ardoyne", "Ballysillan", "Cliftonville", "Legoniel", "New Lodge", "Water Works"],
    Ormiston: ["Belmont", "Garnerville", "Gilnahirk", "Knock", "Sandown", "Shandon", "Stormont"],
    Titanic: ["Ballymacarrett", "Beersbridge", "Bloomfield", "Connswater", "Sydenham", "Woodstock"],
  },
};
