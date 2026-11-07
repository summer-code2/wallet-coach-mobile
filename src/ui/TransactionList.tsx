import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { LinkButton } from '@/ui/Button';
import { Disclosure } from '@/ui/Disclosure';
import { Divider } from '@/ui/Panel';
import { Num, Txt } from '@/ui/Text';
import { won } from '@/domain/format';
import { EXCLUSION_LABEL, type Adjustment } from '@/domain/profile';
import type { SkippedRow, Transaction } from '@/domain/transactions';
import { color, space } from '@/theme/tokens';

/**
 * The raw rows, deliberately folded away.
 *
 * They are still here — a user who wants to check a number must be able to, and a row the parser
 * skipped has to be accountable to them. But this is what the first version of this product put
 * first, and reading eighty lines of 가맹점명 is not what anyone opened it for.
 *
 * Rendered as rows rather than a table: a four-column table at 390pt either truncates the
 * merchant name (the only column that identifies the row) or scrolls sideways, and neither is
 * worth it when date, category and amount fit on one line under the name.
 */

const PAGE = 30;

export function TransactionList({
  transactions,
  skipped,
  excluded,
}: {
  transactions: Transaction[];
  skipped: SkippedRow[];
  excluded: Adjustment[];
}) {
  const [shown, setShown] = useState(PAGE);

  return (
    <View style={{ gap: space.md }}>
      <Disclosure summary="거래내역 자세히 보기" count={transactions.length}>
        <View style={{ gap: space.sm }}>
          {transactions.slice(0, shown).map((item, index) => (
            <View key={item.sourceFile + '#' + item.sourceRow + '#' + index}>
              {index > 0 ? <Divider /> : null}
              <View style={{ paddingTop: index > 0 ? space.sm : 0, gap: 2 }}>
                <View
                  style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: space.sm }}
                >
                  <Txt variant="body" style={{ flexShrink: 1 }} numberOfLines={1}>
                    {item.merchant}
                  </Txt>
                  <Num variant="bodyStrong" tone={item.kind === 'refund' ? 'pine' : 'ink'}>
                    {item.kind === 'refund' ? '취소 ' + won(Math.abs(item.amount)) : won(item.amount)}
                  </Num>
                </View>
                <Num variant="caption" tone="faint">
                  {item.date}
                  {item.time ? ' ' + item.time : ''} · {item.category}
                </Num>
              </View>
            </View>
          ))}

          {shown < transactions.length ? (
            <View style={{ marginTop: space.sm }}>
              <LinkButton
                label={Math.min(PAGE, transactions.length - shown) + '건 더 보기'}
                onPress={() => setShown((value) => value + PAGE)}
              />
            </View>
          ) : null}
        </View>
      </Disclosure>

      {skipped.length ? (
        <Disclosure summary="분석에서 빠진 줄과 이유" count={skipped.length}>
          <View style={{ gap: space.sm }}>
            {skipped.slice(0, 60).map((row) => (
              <View key={row.sourceRow} style={{ flexDirection: 'row', gap: space.sm }}>
                <Num variant="caption" tone="faint" style={{ width: 52 }}>
                  {row.sourceRow}번째
                </Num>
                <Txt variant="caption" tone="muted" style={{ flex: 1 }}>
                  {row.reason}
                </Txt>
              </View>
            ))}
            {skipped.length > 60 ? (
              <Txt variant="caption" tone="faint">
                … 외 {skipped.length - 60}건
              </Txt>
            ) : null}
          </View>
        </Disclosure>
      ) : null}

      {excluded.length ? (
        <Disclosure summary="내 소비에서 뺀 결제" count={excluded.length}>
          <View style={{ gap: space.md }}>
            {excluded.map(({ transaction, reason, removed, retained, rule }, index) => (
              <View key={transaction.sourceFile + '#' + transaction.sourceRow + '#' + index} style={{ gap: 2 }}>
                <View
                  style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: space.sm }}
                >
                  <Txt variant="body" style={{ flexShrink: 1 }} numberOfLines={1}>
                    {transaction.merchant}
                  </Txt>
                  <Num variant="bodyStrong" tone="clay">
                    −{won(removed)}
                  </Num>
                </View>
                <Num variant="caption" tone="faint">
                  {transaction.date} · {EXCLUSION_LABEL[reason]}
                </Num>
                {/* A settled bill keeps the user's own share, so say what stayed as well as what went. */}
                {retained > 0 ? (
                  <Num variant="caption" tone="muted">
                    결제 {won(Math.abs(transaction.amount))} 중 내 몫 {won(retained)}은 소비로 남겼어요
                  </Num>
                ) : null}
                {rule ? (
                  <Txt variant="caption" tone="faint">
                    규칙: {rule.text}
                  </Txt>
                ) : null}
              </View>
            ))}
          </View>
        </Disclosure>
      ) : null}
    </View>
  );
}

/** A labelled switch row, used for the consents and the outlier toggle. */
export function SwitchRow({
  title,
  detail,
  value,
  onChange,
  tone = 'surface',
}: {
  title: string;
  detail?: string;
  value: boolean;
  onChange: (next: boolean) => void;
  tone?: 'surface' | 'quiet';
}) {
  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'flex-start',
        gap: space.md,
        backgroundColor: tone === 'quiet' ? color.sunken : 'transparent',
        borderRadius: 10,
        padding: tone === 'quiet' ? space.md : 0,
      }}
    >
      <View style={{ flex: 1, gap: 2 }}>
        <Txt variant="bodyStrong">{title}</Txt>
        {detail ? (
          <Txt variant="caption" tone="muted">
            {detail}
          </Txt>
        ) : null}
      </View>
      <Checkbox value={value} onChange={onChange} label={title} />
    </View>
  );
}

/**
 * A checkbox sized for a thumb.
 *
 * RN's `Switch` would be the platform idiom, but these are consents and inclusions — "보내는 데
 * 동의합니다", "이 거래도 포함하기" — and a check reads as agreeing to a statement where a toggle
 * reads as turning a feature on. The glyph is inside the box so the state never rests on colour.
 */
export function Checkbox({
  value,
  onChange,
  label,
}: {
  value: boolean;
  onChange: (next: boolean) => void;
  label: string;
}) {
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked: value }}
      accessibilityLabel={label}
      onPress={() => onChange(!value)}
      /* The box is 30pt for visual weight; hitSlop brings the real target past the 44pt floor. */
      hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
      style={({ pressed }) => ({
        width: 30,
        height: 30,
        borderRadius: 9,
        borderWidth: value ? 0 : 1.5,
        borderColor: color.hairlineStrong,
        backgroundColor: value ? color.ink : color.surface,
        alignItems: 'center',
        justifyContent: 'center',
        opacity: pressed ? 0.7 : 1,
      })}
    >
      <Txt variant="bodyStrong" tone="onDark">
        {value ? '✓' : ''}
      </Txt>
    </Pressable>
  );
}
