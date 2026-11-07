import { useState } from 'react';
import { Pressable, View } from 'react-native';
import Svg, { Line, Rect } from 'react-native-svg';
import { Num, Txt } from '@/ui/Text';
import { won } from '@/domain/format';
import { dailyMean, peakDay, type DayTotal } from '@/domain/daily';
import { color, space } from '@/theme/tokens';

/**
 * The month's shape, one column per day.
 *
 * Form: change over time at a regular interval, where no precise value has to be readable at
 * every point — so columns, not a line. A line would imply spending flows between days and it
 * does not; each day is a separate event. One measure, so one hue.
 *
 * The mobile answer to a hover tooltip: tapping the strip selects the nearest day and names it
 * above the chart. Without that this would be the one place in the app where a number is encoded
 * in geometry alone, which is what the amount-as-text rule forbids everywhere else. Weekend
 * columns are drawn lighter as a second — never sole — cue; the readout says the weekday in words.
 */

const HEIGHT = 92;
const DAY_NAME = ['일', '월', '화', '수', '목', '금', '토'];

export function DayStrip({ days }: { days: DayTotal[] }) {
  const [picked, setPicked] = useState<number | null>(null);
  const [width, setWidth] = useState(0);

  if (days.length < 3) return null;

  const peak = peakDay(days);
  const mean = dailyMean(days);
  const ceiling = Math.max(peak?.total ?? 0, 1);

  /* 2px of paper between columns, which keeps two busy days from reading as one block. */
  const gap = days.length > 45 ? 1 : 2;
  const slot = width > 0 ? width / days.length : 0;
  const barWidth = Math.max(slot - gap, 1);
  const meanY = HEIGHT - (mean / ceiling) * (HEIGHT - 6);

  const selected = picked !== null ? days[picked] : null;
  const readout = selected ?? peak;
  const readoutLabel = selected ? '선택한 날' : '가장 많이 쓴 날';

  const dayOf = (date: string) => DAY_NAME[new Date(date + 'T00:00:00Z').getUTCDay()];
  const short = (date: string) => Number(date.slice(5, 7)) + '월 ' + Number(date.slice(8, 10)) + '일';

  return (
    <View style={{ gap: space.md }}>
      <View style={{ flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', gap: space.sm }}>
        <View style={{ gap: 1, flexShrink: 1 }}>
          <Txt variant="micro" tone="faint">
            {readoutLabel}
          </Txt>
          {readout ? (
            <Num variant="figureSm">
              {short(readout.date)} ({dayOf(readout.date)}) · {won(readout.total)}
            </Num>
          ) : null}
          {readout ? (
            <Num variant="caption" tone="muted">
              {readout.count}건{readout.count === 0 ? ' · 쓴 기록 없음' : ''}
            </Num>
          ) : null}
        </View>
        <View style={{ alignItems: 'flex-end', gap: 1 }}>
          <Txt variant="micro" tone="faint">
            하루 평균
          </Txt>
          <Num variant="figureSm" tone="pine">
            {won(mean)}
          </Num>
        </View>
      </View>

      <Pressable
        accessibilityRole="adjustable"
        accessibilityLabel={'일별 지출 ' + days.length + '일. 두드리면 그날 금액을 읽어줍니다.'}
        onLayout={(event) => setWidth(event.nativeEvent.layout.width)}
        onPress={(event) => {
          if (!slot) return;
          const index = Math.floor(event.nativeEvent.locationX / slot);
          setPicked(index >= 0 && index < days.length ? index : null);
        }}
        style={{ height: HEIGHT }}
      >
        {width > 0 ? (
          <Svg width={width} height={HEIGHT}>
            {/* Mean line, recessive: a reference the columns are read against, not a series. */}
            <Line x1={0} x2={width} y1={meanY} y2={meanY} stroke={color.hairlineStrong} strokeWidth={1} strokeDasharray="3 3" />
            {days.map((day, index) => {
              const height = day.total > 0 ? Math.max((day.total / ceiling) * (HEIGHT - 6), 2) : 1;
              const on = picked === index;
              const fill = day.total === 0 ? color.hairline : on ? color.ink : day.weekend ? color.pineDim : color.pine;
              return (
                <Rect
                  key={day.date}
                  x={index * slot}
                  y={HEIGHT - height}
                  width={barWidth}
                  height={height}
                  rx={Math.min(2, barWidth / 2)}
                  fill={fill}
                />
              );
            })}
            {/* Baseline: the columns are anchored to it, so it is drawn rather than implied. */}
            <Line x1={0} x2={width} y1={HEIGHT - 0.5} y2={HEIGHT - 0.5} stroke={color.hairlineStrong} strokeWidth={1} />
          </Svg>
        ) : null}
      </Pressable>

      <View style={{ flexDirection: 'row', justifyContent: 'space-between', gap: space.sm }}>
        <Num variant="caption" tone="faint">
          {short(days[0].date)}
        </Num>
        <Txt variant="caption" tone="faint" style={{ flexShrink: 1 }} numberOfLines={1}>
          연한 기둥 주말 · 점선 하루 평균
        </Txt>
        <Num variant="caption" tone="faint">
          {short(days[days.length - 1].date)}
        </Num>
      </View>
    </View>
  );
}
