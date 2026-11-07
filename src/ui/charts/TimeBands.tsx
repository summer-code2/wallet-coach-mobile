import { View } from 'react-native';
import { Num, Txt } from '@/ui/Text';
import { won } from '@/domain/format';
import type { BandCount } from '@/domain/patterns';
import { color, radius, space } from '@/theme/tokens';

/**
 * When in the day this category happens.
 *
 * Shown only when the statement carried clock times — many Korean exports use 이용일 and have
 * none at all, and the honest answer then is to say nothing rather than to draw an empty chart
 * or invent a distribution. `bands === null` upstream is exactly that case.
 *
 * One measure (occurrences), one hue, every value written out. The bands are kept in clock order
 * rather than sorted by size: 오전 → 점심 → 오후 → 저녁 → 심야 is the sequence a person reads a
 * day in, and re-ordering it by magnitude destroys the only structure the axis has.
 */

const ORDER = ['morning', 'lunch', 'afternoon', 'evening', 'night'] as const;
const LABEL: Record<(typeof ORDER)[number], string> = {
  morning: '오전',
  lunch: '점심',
  afternoon: '오후',
  evening: '저녁',
  night: '심야',
};

export function TimeBands({ bands }: { bands: BandCount[] }) {
  if (!bands.length) return null;

  /*
    All five bands are drawn, every time, including the ones with nothing in them.
    Showing only the bands that occur destroys the axis: a category that happens exclusively at
    dinner would render as one full-width slab, which reads as a rendering fault rather than as
    the finding it is. Five columns with four empty says "저녁에만" at a glance.
  */
  const rows = ORDER.map((band) => ({
    band,
    label: LABEL[band],
    count: bands.find((row) => row.band === band)?.count ?? 0,
    total: bands.find((row) => row.band === band)?.total ?? 0,
  }));
  const busiest = Math.max(...rows.map((row) => row.count), 1);

  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: space.sm }}>
      {rows.map((row) => (
        <View key={row.band} style={{ flex: 1, alignItems: 'center', gap: space.xs }}>
          <Num variant="label" tone={row.count ? 'ink' : 'faint'}>
            {row.count}
          </Num>
          <View
            style={{
              width: '100%',
              height: row.count ? Math.max((row.count / busiest) * 56, 4) : 2,
              borderTopLeftRadius: 4,
              borderTopRightRadius: 4,
              backgroundColor: row.count === 0 ? color.hairline : row.count === busiest ? color.pine : color.pineDim,
            }}
          />
          <View style={{ height: 1, width: '100%', backgroundColor: color.hairlineStrong }} />
          <Txt variant="caption" tone={row.count ? 'muted' : 'faint'}>
            {row.label}
          </Txt>
          <Num variant="caption" tone="faint" numberOfLines={1} adjustsFontSizeToFit>
            {row.count ? won(row.total) : '—'}
          </Num>
        </View>
      ))}
    </View>
  );
}

/**
 * Pay against spending, as one bar split in two.
 *
 * Both numbers are printed, and so is what the denominator is and the period it was scaled from.
 * The web build showed a bare "수입 대비 19%" whose denominator was income over however many days
 * the file happened to span — a figure nobody can check and, when the period detection was wrong,
 * badly misleading. Over-budget flips the fill to clay and says so in words.
 */
export function IncomeSplit({
  spend,
  income,
}: {
  spend: number;
  income: number;
}) {
  const over = spend > income;
  const share = income > 0 ? Math.max(0, Math.min(1, spend / income)) : 0;

  return (
    <View style={{ gap: space.sm }}>
      {/* 2px of paper between the two segments, so the boundary is a boundary and not a blend. */}
      <View
        accessible
        accessibilityRole="progressbar"
        accessibilityLabel="월급 대비 소비"
        accessibilityValue={{ min: 0, max: income, now: Math.min(spend, income) }}
        style={{ flexDirection: 'row', gap: 2, height: 12 }}
      >
        <View
          style={{
            flex: Math.max(share, 0.02),
            backgroundColor: over ? color.clay : color.pine,
            borderTopLeftRadius: radius.pill,
            borderBottomLeftRadius: radius.pill,
            borderTopRightRadius: share >= 1 ? radius.pill : 4,
            borderBottomRightRadius: share >= 1 ? radius.pill : 4,
          }}
        />
        {share < 1 ? (
          <View
            style={{
              flex: 1 - share,
              backgroundColor: color.pineSoft,
              borderTopRightRadius: radius.pill,
              borderBottomRightRadius: radius.pill,
            }}
          />
        ) : null}
      </View>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.md }}>
        <View style={{ gap: 1 }}>
          <Txt variant="micro" tone="faint">
            쓴 돈
          </Txt>
          <Num variant="bodyStrong" tone={over ? 'clay' : 'ink'}>
            {won(spend)}
          </Num>
        </View>
        <View style={{ gap: 1, alignItems: 'flex-end' }}>
          <Txt variant="micro" tone="faint">
            {over ? '모자란 돈' : '남는 돈'}
          </Txt>
          <Num variant="bodyStrong" tone={over ? 'clay' : 'pine'}>
            {won(Math.abs(income - spend))}
          </Num>
        </View>
      </View>
    </View>
  );
}
