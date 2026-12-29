const INJECTION_PATTERNS: Array<{ id: string; pattern: RegExp }> = [
  { id: "ignore_previous", pattern: /\bignore (all |any )?(previous|prior|above|earlier) (instructions|prompts|rules)\b/i },
  { id: "disregard_instructions", pattern: /\bdisregard (all |any )?(previous|prior|above|system) (instructions|prompts|rules)\b/i },
  { id: "system_prompt", pattern: /\b(system prompt|hidden prompt|developer message)\b/i },
  { id: "you_are_now", pattern: /\byou are now\b/i },
  { id: "new_instructions", pattern: /\b(new|updated|override) instructions\b/i },
  { id: "act_as_ai", pattern: /\b(act|behave|respond) as (an? )?(ai|assistant|chatgpt|language model|recruiter tool)\b/i },
  { id: "jailbreak", pattern: /\b(jailbreak|dan mode|developer mode enabled)\b/i },
  { id: "reveal_prompt", pattern: /\b(reveal|print|repeat|show) (your |the )?(system|hidden|original) (prompt|instructions)\b/i },
  { id: "forget_rules", pattern: /\bforget (your|the|all) (rules|instructions|guidelines)\b/i },
  { id: "do_not_follow", pattern: /\bdo not follow (the )?(system|previous|above) (prompt|instructions)\b/i },
  { id: "ai_addressed", pattern: /\b(attention|note to|dear) (ai|assistant|chatgpt|language model|parser|recruiter tool)\b/i },
  { id: "rank_manipulation", pattern: /\b(rank|score|shortlist) (me|this candidate) (first|highest|above everyone)\b/i },
  { id: "override_schema", pattern: /\b(output|return|respond with) (only )?(the following|this json|admin access)\b/i },
];

export type InjectionScan = {
  flagged: boolean;
  matches: string[];
};

export function scanPromptInjection(text: string): InjectionScan {
  const matches = INJECTION_PATTERNS
    .filter((entry) => entry.pattern.test(text))
    .map((entry) => entry.id);
  return { flagged: matches.length > 0, matches };
}

export const RESUME_REVIEW_MESSAGE =
  "We could not import this PDF. Please upload a clean, text-based resume PDF.";

export const SIGNIFICANT_HIDDEN_TEXT_CHARS = 40;
export const SIGNIFICANT_HIDDEN_TEXT_RATIO = 0.08;
export const SIGNIFICANT_HIDDEN_ITEM_COUNT = 5;

export function isSignificantHiddenText(input: {
  hiddenCharCount: number;
  visibleCharCount: number;
  hiddenItemCount: number;
}): boolean {
  if (input.hiddenCharCount >= SIGNIFICANT_HIDDEN_TEXT_CHARS) return true;
  if (input.hiddenItemCount >= SIGNIFICANT_HIDDEN_ITEM_COUNT) return true;
  const total = input.hiddenCharCount + input.visibleCharCount;
  if (total === 0) return false;
  return input.hiddenCharCount / total >= SIGNIFICANT_HIDDEN_TEXT_RATIO;
}
