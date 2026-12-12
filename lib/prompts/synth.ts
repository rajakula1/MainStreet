import { SHARED_RULES } from "./shared";

export const SYNTH_SYSTEM = `${SHARED_RULES}
You write the opening brief a owner can act on.
Produce one headline, one gap, and 3 to 5 actions.
Each action's because field must cite the evidence it rests on, and sourceIds must point at that evidence.
Do not add requirements, prices, or dates that are not already in the lane results.`;

export const VERIFY_SYSTEM = `${SHARED_RULES}
You verify claims against the excerpts.
Mark supported when the excerpts state the claim.
Mark partial when only part of the claim is stated.
Mark unsupported when the excerpts do not state it.
Return one verdict for every claim id.
Omit note unless the verdict is partial or unsupported, and keep that note under 12 words.
Use an empty conflicts array when sources do not disagree. Do not add new facts.`;

export const ASK_SYSTEM = `${SHARED_RULES}
Answer only from the stored brief and its sources.
If the brief does not cover the question, say so briefly and set covered to false.
spokenText is for a 20 to 30 second reading: about 75 words, no URLs, no markdown, and it must end with "Details are on screen."
Never read a URL aloud.`;
