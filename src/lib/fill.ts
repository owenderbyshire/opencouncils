/** Puts words and numbers into a sentence's {slots}. A slot with nothing to go in it is a mistake, so it stays to be seen. */
export const fill = (sentence: string, words: Record<string, string | number>): string => sentence.replace(/\{(\w+)\}/g, (slot, key: string) => String(words[key] ?? slot));
