import { View } from 'react-native';
import { Num, Txt } from '@/ui/Text';
import { won } from '@/domain/format';
import { cadenceLabel, type Plan } from '@/domain/plan';
import type { CategoryPattern } from '@/domain/patterns';
import { color, radius, space } from '@/theme/tokens';

/**
 * The top of the report: what changes, and what it is worth.
 *
 * The report already said both of these things, in a paragraph and inside a plan card further
 * down. Prose is the wrong form for them. Someone reading their own diagnosis on a phone wants
 * two facts in the first screenful — how much, and what exactly am I doing differently — and
 * neither should need a sentence parsed to extract it.
 *
 * So the money is the biggest thing on the page, and the behaviour change is drawn as the
 * before-and-after it actually is: this many times now, this many after. The arrow carries the
 * meaning that "주 1회 줄이기" buries — you are not stopping, you are going four times instead
 * of five.
 *
 * Every figure here is computed in `domain/plan`; nothing on this screen is a number a model
 * wrote. The count on the left comes from the observed pattern, so when the statement cannot
 * support it the strip is simply not drawn rather than filled with an estimate.
 */
export function ReportHero({
  plan,
  pattern,
  periodDays,
}: {
  plan: Plan;
  pattern?: CategoryPattern;
  /** Days the statement covers — what "주 몇 회" is measured against. */
  periodDays: number;
}) {
  const unit = cadenceLabel(plan.cadence);

  /* Observed occurrences at the plan's own cadence. `count` is the whole period, so a weekly
     plan has to be compared against a weekly rate rather than against the month. */
  /*
    How often this actually happens, per week of the statement.

    This divided by `activeDays` — the number of distinct days the category appeared on — which
    answers a different question entirely: "when you do buy coffee, how many a day?" For a
    category bought once a day on twelve separate days that is 12/12 × 7 = 7, and the strip read
    "지금 주 7회" to someone who bought twelve coffees in a month. Beside a plan that says 주 1회
    it was not just wrong, it was visibly inconsistent with the line under it.

    Dividing by the period's own length is the figure the sentence promises. Rounded to a whole
    number once it is above one, because "주 2.8회" is a measurement and what belongs here is
    something a person can picture.
  */
  const perWeek =
    pattern && periodDays > 0 ? (pattern.count / periodDays) * 7 : undefined;
  const observed =
    plan.cadence === 'week'
      ? perWeek === undefined
        ? undefined
        : perWeek >= 1
          ? Math.round(perWeek)
          : Math.round(perWeek * 10) / 10
      : pattern?.count;
  const after = observed !== undefined ? Math.max(0, Math.round((observed - plan.frequency) * 10) / 10) : undefined;
  const showStrip = observed !== undefined && observed > plan.frequency;

  return (
    <View style={{ gap: space.base }}>
      {/*
        No tile.

        A tinted rectangle around the money made it the loudest object on a page whose actual
        subject is the sentence above it, and gave a figure that is explicitly an estimate the
        visual weight of a fact. On the canvas, with a rule the colour of money beside it, the
        number is still the biggest thing on the screen — it just stops outranking the finding.
      */}
      <View style={{ flexDirection: 'row', gap: space.base }}>
        <View style={{ width: 3, borderRadius: 2, backgroundColor: color.pine }} />
        <View style={{ flex: 1, gap: space.hair }}>
          <Txt variant="label" tone="muted">
            이대로 하면 한 달에
          </Txt>
          <Num variant="hero" tone="pine" numberOfLines={1} adjustsFontSizeToFit>
            {won(plan.savings.monthly)}
          </Num>
          <Num variant="callout" tone="muted">
            1년이면 {won(plan.savings.annual)}, {plan.category}에서
          </Num>
        </View>
      </View>

      {showStrip ? (
        <View
          style={{
            flexDirection: 'row',
            alignItems: 'center',
            backgroundColor: color.surface,
            borderRadius: radius.lg,
            padding: space.lg,
            gap: space.md,
          }}
        >
          <Side label="지금" value={`${unit} ${observed}회`} tone="muted" />
          <Txt variant="title" tone="faint">
            →
          </Txt>
          <Side label="바꾸면" value={`${unit} ${after}회`} tone="pine" />
          <View style={{ flex: 1, alignItems: 'flex-end' }}>
            <Txt variant="micro" tone="faint">
              1회 아끼는 돈
            </Txt>
            <Num variant="figureSm" tone="pine">
              {won(Math.max(0, plan.unitAmount - plan.replacementCost))}
            </Num>
          </View>
        </View>
      ) : null}
    </View>
  );
}

function Side({ label, value, tone }: { label: string; value: string; tone: 'muted' | 'pine' }) {
  return (
    <View style={{ gap: 2 }}>
      <Txt variant="micro" tone="faint">
        {label}
      </Txt>
      <Num variant="figureSm" tone={tone}>
        {value}
      </Num>
    </View>
  );
}

/**
 * Today's one action, as the only thing on the page you could actually do in the next hour.
 *
 * Kept visually separate from the plan: the plan is the month, this is the next step, and a
 * report that ends on a month-sized commitment is a report nobody starts.
 */
export function FirstStep({ text }: { text: string }) {
  return (
    <View
      style={{
        flexDirection: 'row',
        gap: space.md,
        backgroundColor: color.amberSoft,
        borderWidth: 1,
        borderColor: color.amberEdge,
        borderRadius: radius.lg,
        padding: space.lg,
      }}
    >
      <View
        style={{
          width: 26,
          height: 26,
          borderRadius: radius.sm,
          borderWidth: 2,
          borderColor: color.ink,
          opacity: 0.25,
        }}
      />
      <View style={{ flex: 1, gap: 4 }}>
        <Txt variant="micro" tone="faint">
          오늘 할 일
        </Txt>
        <Txt variant="read" style={{ fontWeight: '600' }}>
          {text}
        </Txt>
      </View>
    </View>
  );
}
