/**
 * The termination contract.
 *
 * Real disagreement between agents is the point — a reviewer that cannot send a proposal back is
 * decoration. But a debate with no end condition is not a product: it burns the budget and the
 * user waits. So every loop in the router is bounded here, in one place, and the consultation
 * always ends with the 코치 writing a report — including when it ends because a limit was hit,
 * in which case the report states the unresolved objection instead of hiding it.
 */
export const LIMITS = {
  /**
   * Hard ceiling on agent turns in one consultation, and therefore on paid calls.
   * A first round needs 4 (분석가 → 전략가 → 검토관 → 코치); a fully contested one needs 9
   * (분석가 ×2 → 전략가/검토관 ×3 → 코치). The rest of the allowance covers the user asking
   * for a different plan after the report, which restarts at 전략가 (+3 each time).
   */
  maxAgentTurns: 14,

  /**
   * Questions put to the user across the whole consultation.
   *
   * Raised from 3 after the user found the consultation too thin: one question is not a
   * conversation, and the answers are what let the strategist narrow a plan to "오후 잔만"
   * instead of "카페를 줄이세요". Still bounded — this is a chat, not a form.
   */
  maxQuestions: 5,

  /**
   * How many turns the analyst gets. Two, so it can observe a pattern, hear why, and only then
   * ask what the user refuses to give up — rather than cramming both into one opening line.
   */
  maxAnalystTurns: 2,

  /**
   * How many times the reviewer may send the strategist back to re-propose.
   *
   * Raised from 1. One rejection proves the objection *can* change the outcome, but it gave the
   * strategist a single shot: when the first revision traded one flaw for another — a plan that
   * respected the protected category but priced a substitute at 0원 — the consultation ended
   * there, with the coach writing up an objection nobody had been allowed to answer. Two rounds
   * let the second rejection be about the revision rather than about the original.
   */
  maxRejections: 2,

  /**
   * How many of those rejections may rest on the reviewer's own judgement rather than on
   * something the code can verify (see `지속가능성` in verdict.ts).
   *
   * One. A model asked repeatedly whether a plan is "realistic" will keep finding reasons, and
   * the user ends up watching two agents argue taste. One such objection is a contribution; a
   * second is a loop.
   */
  maxJudgementRejections: 1,

  /**
   * How many times one role may be asked again within a single turn after its answer failed
   * validation.
   *
   * One. The failures worth retrying are specific and usually self-correcting — a plan whose
   * frequency exceeded the observed rate, a finding quoting a number that is not in the data, a
   * reply cut off mid-JSON — and the retry carries the validator's own complaint, so the model is
   * told exactly what to fix rather than asked to try again blindly. Before this existed a single
   * such failure discarded a whole four-role run and the user got a rule-based plan with an
   * "AI 미사용" badge, which reads as the product being broken rather than as one bad response.
   *
   * Not two: a second repair doubles the cost of the most expensive turns for a model that has
   * already ignored a direct correction, and the rule-based path is a correct answer, just a
   * plainer one.
   */
  maxRepairAttempts: 1,
} as const;
