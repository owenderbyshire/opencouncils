/**
 * What the planning guide leaves out. Councils publish applications and decision notices by law, and the guide shows
 * their addresses and the council's own words (Owen, 23 December 2026: "keep addresses everywhere"). A record that
 * touches on somebody's health, family, faith or background, or names a person, is counted but never shown.
 */
const PRIVATE =
  /\b(disab\w*|wheelchair|medical\w*|illness|ill health|health (?:needs?|conditions?|issues?|problems?)|dementia|autis\w*|carers?|special needs|mobility|personal circumstances|bereave\w*|children?’?'?s? (?:needs|interests)|interests of the child\w*|gyps(?:y|ies)|travellers?|romany|showpeople|religio\w*|faith|nationality|asylum|domestic abuse)\b/i;
const NAMED = /\b(?:Mr|Mrs|Ms|Miss|Dr|Mx|Sir|Lady)\b\.? ?(?:and|&|[A-Z])/;

export const mayShow = (text: string): boolean => !PRIVATE.test(text) && !NAMED.test(text);
