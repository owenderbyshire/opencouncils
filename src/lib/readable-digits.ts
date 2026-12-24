/**
 * Some documents are set in a font whose figures leave the file as other characters: "2023" in Edinburgh's business plan
 * reads "ͰͮͰͱ". The ten run in order from U+036E (0) to U+0377 (9), old Greek letters and marks that no council
 * document uses, so each is put back to the figure it stands for.
 */
export const readableDigits = (text: string): string => text.replace(/[\u036e-\u0377]/g, (c) => String(c.charCodeAt(0) - 0x36e));

/** The same for everything written inside a stored record. */
export const readableContent = <T>(content: T): T => (content == null ? content : (JSON.parse(readableDigits(JSON.stringify(content))) as T));
