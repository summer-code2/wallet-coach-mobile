import { View } from 'react-native';
import { Num, Txt } from '@/ui/Text';
import { LinkButton } from '@/ui/Button';
import { won } from '@/domain/format';
import { UNCLASSIFIED, type CategoryShare } from '@/domain/summary';
import { color, radius, space } from '@/theme/tokens';

/**
 * Where the money went, as a ranked bar list.
 *
 * Form: the job is comparing magnitude across categories, so it is a sorted horizontal bar
 * chart — a phone's narrow column is the right shape for one, which is also why it is not a pie.
 * One measure means **one hue**: giving each category its own colour would encode nothing the
 * label does not already say, and a categorical palette for a single measure is the classic
 * mistake. No legend (one series), no value axis — every number is written beside its own bar.
 *
 * That is also why there is no tap-to-reveal layer here: a reveal exists to show data the marks
 * do not. The amount, the share, the count and the per-occurrence average are all already text.
 *
 * 미분류 is pinned last, hatched rather than filled, and never counted against the limit. It is
 * not a place the user spent money — it is a gap in what we know, and the one row they can act
 * on directly.
 */
export function RankedBars({
  categories,
  limit = 6,
  onFixUnclassified,
}: {
  categories: CategoryShare[];
  limit?: number;
  onFixUnclassified?: () => void;
}) {
  const ranked = categories.filter((item) => item.category !== UNCLASSIFIED);
  const unclassified = categories.find((item) => item.category === UNCLASSIFIED) ?? null;

  const shown = ranked.slice(0, limit);
  const rest = ranked.slice(limit);
  /* A seventh bar is never a new row of its own: the tail folds into one. */
  const tail = rest.length
    ? {
        category: `나머지 ${rest.length}개`,
        total: rest.reduce((sum, item) => sum + item.total, 0),
        count: rest.reduce((sum, item) => sum + item.count, 0),
        share: rest.reduce((sum, item) => sum + item.share, 0),
        unitAmount: 0,
        shareOfIncome: null,
      }
    : null;

  const rows = tail ? [...shown, tail] : shown;
  const widest = Math.max(...[...rows, ...(unclassified ? [unclassified] : [])].map((item) => item.total), 1);

  if (!rows.length && !unclassified) {
    return (
      <Txt variant="body" tone="muted">
        분류된 지출이 없습니다.
      </Txt>
    );
  }

  return (
    <View style={{ gap: space.base }}>
      {rows.map((item) => (
        <View key={item.category} style={{ gap: space.xs }}>
          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.sm }}>
            <Txt variant="bodyStrong" style={{ flexShrink: 1 }} numberOfLines={1}>
              {item.category}
            </Txt>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.sm }}>
              <Num variant="bodyStrong">{won(item.total)}</Num>
              <Num variant="caption" tone="faint">
                {Math.round(item.share * 100)}%
              </Num>
            </View>
          </View>

          {/* Thin mark, 4px rounded data-end, anchored to the baseline at the left. */}
          <Bar fraction={item.total / widest} />

          <Num variant="caption" tone="faint">
            {item.count}건{item.unitAmount > 0 ? ` · 1회 평균 ${won(item.unitAmount)}` : ''}
          </Num>
        </View>
      ))}

      {unclassified ? (
        <View
          style={{
            gap: space.xs,
            paddingTop: space.base,
            borderTopWidth: 1,
            borderTopColor: color.hairline,
          }}
        >
          <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.sm }}>
            <Txt variant="bodyStrong" tone="muted" style={{ flexShrink: 1 }}>
              아직 분류 못 한 지출
            </Txt>
            <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: space.sm }}>
              <Num variant="bodyStrong" tone="muted">
                {won(unclassified.total)}
              </Num>
              <Num variant="caption" tone="faint">
                {Math.round(unclassified.share * 100)}%
              </Num>
            </View>
          </View>

          <Bar fraction={unclassified.total / widest} hatched />

          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm, flexWrap: 'wrap' }}>
            <Num variant="caption" tone="faint">
              {unclassified.count}건
            </Num>
            {onFixUnclassified ? <LinkButton label="어디에 쓴 건지 알려주기" onPress={onFixUnclassified} /> : null}
          </View>
        </View>
      ) : null}
    </View>
  );
}

/**
 * The mark itself.
 *
 * `hatched` is the texture case: the 미분류 bar must be distinguishable from a real category in
 * print, in forced-colours mode, and to a reader who cannot separate the two greens — so it is a
 * row of 45° strokes rather than a lighter fill.
 */
function Bar({ fraction, hatched = false }: { fraction: number; hatched?: boolean }) {
  const width = `${Math.max(fraction * 100, 1.5)}%` as const;

  return (
    <View style={{ height: 8, borderRadius: radius.pill, backgroundColor: color.sunken, overflow: 'hidden' }}>
      <View
        style={{
          width,
          height: '100%',
          borderTopRightRadius: 4,
          borderBottomRightRadius: 4,
          borderTopLeftRadius: radius.pill,
          borderBottomLeftRadius: radius.pill,
          backgroundColor: hatched ? 'transparent' : color.pine,
          borderWidth: hatched ? 1 : 0,
          borderColor: color.hairlineStrong,
          overflow: 'hidden',
          flexDirection: 'row',
        }}
      >
        {hatched
          ? Array.from({ length: 40 }).map((_, index) => (
              <View
                key={index}
                style={{
                  width: 2,
                  height: 20,
                  marginRight: 4,
                  marginTop: -6,
                  backgroundColor: color.hairlineStrong,
                  transform: [{ rotate: '35deg' }],
                }}
              />
            ))
          : null}
      </View>
    </View>
  );
}
