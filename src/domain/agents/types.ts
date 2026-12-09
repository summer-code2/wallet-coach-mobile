import type { Plan } from '../plan';
import type { CategoryPattern } from '../patterns';
import type { HouseholdSize } from '../household';
/**
 * What one paid model call actually cost, as reported by the provider.
 *
 * Defined here rather than next to the HTTP client because both sides need it: the server
 * fills it in, the app carries it back on the next turn, and the domain code that validates a
 * blackboard has to know the shape. The app never imports the server's provider module --
 * that one reads the filesystem and holds the API key.
 */
export type AiMeta = { model: string; inputTokens: number; outputTokens: number; requestId?: string };

/**
 * Four roles, one job each. A role that could be merged into another was merged: V2 had a
 * separate 수정자 whose only job was to restate the strategist, and its output was routinely a
 * paraphrase. Here the 코치 both finalises the plan and writes the report the user walks away
 * with, so every role produces something the user can see.
 */
export type Role = '분석가' | '전략가' | '검토관' | '코치';

export const ROLES: Role[] = ['분석가', '전략가', '검토관', '코치'];

export type Speaker = Role | 'user';

export const ROLE_BLURB: Record<Role, string> = {
  분석가: '집계에서 패턴을 읽고, 데이터로 알 수 없는 것을 가려냅니다',
  전략가: '바꿀 행동 하나를 수치로 제안합니다',
  검토관: '제안이 집계와 사용자의 말에 맞는지 대조합니다',
  코치: '최종 플랜과 진단 리포트를 씁니다',
};

/**
 * What earlier consultations established, carried forward.
 *
 * Deliberately small and all of it derived from things the user did: a category they refused to
 * cut, an approach they turned down, a plan they were given, and whether the next month's
 * statement showed it working. No free text they typed is kept — `refused.how` is the plan's own
 * action sentence, which the app wrote.
 */
export type ConsultHistory = {
  /** Categories protected in past sessions. Merged into `keep` before any agent sees it. */
  keep: string[];
  /** Plans the user declined, so the same one is not offered again. */
  refused: { category: string; action: string }[];
  /** Past plans and what actually happened, newest last. */
  outcomes: {
    category: string;
    action: string;
    /** The plan's monthly target, as computed by `calculateSavings`. */
    targetMonthly: number;
    /** What the next statement actually showed, when it was uploaded. */
    actualReduction?: number;
    verdict?: 'achieved' | 'improved' | 'missed';
  }[];
};

/**
 * What the agents are allowed to know. Every field is computed from the parsed file in code —
 * nothing here was produced by a model, and raw rows and merchant names are not included.
 */
export type Facts = {
  /** Days the uploaded statements cover; all per-week and per-month scaling uses this. */
  periodDays: number;
  /** How many files were merged, so an agent can flag cross-card ambiguity. */
  fileCount: number;
  categories: { category: string; total: number; count: number }[];
  /** Spending that recurred, by category. Merchant names are stripped upstream. */
  repeated: { category: string; count: number; total: number }[];
  /**
   * How the spending is shaped in time: days used, days used twice, weekday/weekend split, and
   * the time-of-day breakdown where the statement carried clock times. This is what lets an
   * agent observe "하루에 두 번 가신 날이 12일" instead of restating the total back at the user.
   */
  patterns: CategoryPattern[];
  /**
   * Spending by calendar month, oldest first.
   *
   * The analyst could previously only describe a single period, so "배달이 지난달보다 두 배"
   * was not an observation it could make however many months were uploaded. Months are coarser
   * than dates, so this says nothing about any individual purchase.
   */
  monthly?: { month: string; total: number; count: number }[];
  /** Occurrences and spend by day of week, Sunday first. Null-safe: absent on old clients. */
  weekdays?: { day: number; label: string; count: number; total: number }[];
  /**
   * Per-category spread of what one occurrence costs.
   *
   * The mean alone is what let a single 67,400원 grocery run drag a category's "1회평균" up to a
   * figure the user never actually pays twice. The median is what they typically pay; p90 is the
   * ceiling a plan should not quietly assume.
   */
  unitSpread?: { category: string; median: number; p90: number }[];
  /** What the app already knows is unreliable about this data, so the coach can say so. */
  caveats?: string[];
  /**
   * Exclusions the user has already set up, as conditions rather than as their own sentences.
   *
   * Without this the strategist happily proposes cutting 주유 for someone who has already told
   * the app that every petrol payment is a work expense. The user's free text is deliberately
   * not sent — only the structured effect of the rule.
   */
  appliedRules?: { action: '업무·출장비' | '정산받음'; condition: string }[];
  /** Categories the user said they will not give up. The strategist may never target these. */
  keep: string[];
  /**
   * What previous consultations settled, when the user chose to carry it over.
   *
   * Opt-in and separate from the AI consent: agreeing to send this month's category totals is
   * not agreeing to send a history of what you promised and failed to do. Absent unless the user
   * ticks the second switch on 소비 분석.
   */
  history?: ConsultHistory;
  /**
   * The category the user chose to work on, derived from their own answer.
   *
   * Without this the chips were decoration: a live session offered
   * ["편의점","카페","쇼핑","외식"], the user tapped 카페, the server recorded nothing,
   * and the strategist went on proposing 편의점. When set, the plan must be about this category.
   */
  target?: string;
  /** Take-home pay per month, only if the user chose to share it. */
  monthlyIncome?: number;
  /** People living together, only if the user chose one. Opens the official-statistics lookup. */
  householdSize?: HouseholdSize;
  /** False means no request leaves this machine and the rule-based path is used. */
  consent: boolean;
};

/**
 * One thing the reviewer actually checked, with the figures it checked against.
 *
 * The reviewer used to say only "확인했어요" — true but unreadable: there was no way to tell what
 * had been examined. Each check is computed from the same data the verdict uses, so the
 * explanation cannot drift from the decision.
 */
export type ReviewCheck = {
  label: string;
  passed: boolean;
  /** The numbers behind the verdict, in words. */
  detail: string;
};

/** The reviewer's verdict. `approved` is computed in code, never taken from the model. */
export type Review = {
  approved: boolean;
  /** Why it was rejected, in words the user can read. Absent on approval. */
  ground?: string;
  /** What was examined, and against what. Shown to the user. */
  checks: ReviewCheck[];
  /**
   * A doubt the reviewer raised that no rule could have found — whether the plan fits the life
   * the user described, not whether its arithmetic holds.
   *
   * Kept separate from `ground` because the two have different standing. A ground is verified
   * against the record; a concern is the model's judgement, and it is labelled as such wherever
   * it appears. It is recorded even when the verdict is 승인, so an approval that came with a
   * reservation does not read as an unqualified one.
   */
  concern?: string;
};

export type Question = {
  text: string;
  /** Tappable answers, so the user rarely has to type. */
  options?: string[];
};

/** What the analyst noticed, named so the next role can be pointed at it. */
export type Finding = {
  /** The category the observation is about; must be one the statement actually contains. */
  category: string;
  /** The observation in one sentence, carrying the figure it rests on. */
  observation: string;
};

/** One field a re-proposal changed, in the user's words rather than the schema's. */
export type FieldChange = { label: string; from: string; to: string };

/** A re-proposal: the objection it answers, and what actually moved because of it. */
export type Revision = {
  /** The reviewer's ground, repeated so the change can be read against it. */
  ground: string;
  /** Empty when the strategist changed nothing — which is itself worth showing. */
  changes: FieldChange[];
};

/** The final report, assembled once the consultation ends. */
export type Report = {
  headline: string;
  diagnosis: string;
  /** The first thing to do, concrete enough to act on today. */
  firstStep: string;
};

/**
 * One line of the consultation. The whole array is the shared blackboard: every agent reads all
 * of it and writes exactly one entry, and the UI renders it as the conversation.
 *
 * There are no entry ids on purpose. Who-responded-to-whom is *derived* from role order in
 * `collaborationTrail`, so there is no second copy of that relationship to validate, sanitize,
 * or let drift out of sync with the array itself.
 */
export type Entry = {
  speaker: Speaker;
  message: string;
  /** Present when this entry hands the conversation back to the user. */
  question?: Question;
  /**
   * 분석가 only: the observation this turn rests on, as data rather than prose.
   *
   * The analyst's insight used to exist only inside its own sentence, so the strategist had to
   * re-read the transcript and guess which part mattered. Naming it makes the handoff a thing
   * that can be passed, shown to the user, and checked — the strategist is told to answer *this*
   * observation, and the UI can say which proposal came from which finding.
   */
  finding?: Finding;
  /** 검토관 only. */
  review?: Review;
  /**
   * 전략가 only, and only on a re-proposal: which objection this answers and what it changed.
   *
   * Computed in code by comparing the new plan with the rejected one, so it cannot claim a
   * revision that did not happen — the failure mode being a strategist that reworded its
   * sentence and left every number where it was.
   */
  revision?: Revision;
  /** 전략가 and 코치 attach a priced plan. Money is always computed, never returned by a model. */
  plan?: Plan;
  /**
   * The lookups this agent ran before answering, in order.
   *
   * Present only on the model path, and shown to the user. It is the evidence that the role
   * chose its own evidence: "분석가가 카페 소비 패턴을 조회" is a thing that happened, recorded
   * by the code that ran it, not a claim the model made about itself.
   */
  lookups?: { name: string; label: string }[];
  /** Set when this entry came from the rule-based path instead of the model. Always shown. */
  fallbackReason?: string;
  /**
   * Something the system had to correct about this agent's own output, shown to the user rather
   * than hidden. Used when a role's prose is kept but its numbers were rejected by the bounds
   * check, so the run is not discarded and the inconsistency is not papered over either.
   */
  note?: string;
  meta?: AiMeta;
};

export type ConsultState = {
  facts: Facts;
  entries: Entry[];
};

/** What the server tells the client to do next. */
export type TurnResult = {
  entry: Entry;
  /**
   * 'user'  — collect an answer before asking for another turn
   * 'agent' — call again straight away; `nextRole` says who is up
   * 'done'  — the consultation is finished
   */
  waitingFor: 'user' | 'agent' | 'done';
  nextRole: Role | null;
  /** Present on the turn that finishes the consultation. */
  report?: Report;
  /** Why the consultation stopped, when it stopped at a limit rather than by agreement. */
  stopReason?: string;
  runId: string;
};
