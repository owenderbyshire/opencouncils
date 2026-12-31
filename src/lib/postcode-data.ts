/** What our licence for postcode data asks of us, in one place: https://www.ons.gov.uk/methodology/geography/licences */

/**
 * A postcode in Northern Ireland, whole or half typed. No page or job may look one up, at postcodes.io either: the
 * statistics office's open licence leaves them out, and saying which area one is in needs a licence from Land & Property
 * Services. A reader chooses the council instead.
 */
export const inNorthernIreland = (typed: string) => /^\s*BT\s*\d/i.test(typed);

/** The year of the statistics office's list that postcodes.io uses, which the credits name. Change it when postcodes.io takes one from a later year. */
export const POSTCODE_LIST_YEAR = 2026;
