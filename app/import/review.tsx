import { useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, LinkButton } from '@/ui/Button';
import { Disclosure } from '@/ui/Disclosure';
import { Field } from '@/ui/Field';
import { Icon } from '@/ui/Icon';
import { Notice } from '@/ui/Notice';
import { Screen } from '@/ui/Screen';
import { Sheet, SheetOption } from '@/ui/Sheet';
import { Num, Txt } from '@/ui/Text';
import { TopBar } from '@/ui/TopBar';
import { CATEGORIES } from '@/domain/categorize';
import { analyzeTransactions } from '@/domain/transactions';
import { won } from '@/domain/format';
import { captureCaveats, toTransactions } from '@/ocr/reconcile';
import type { ExtractedRow } from '@/ocr/types';
import { useImport } from '@/state/importFlow';
import { useSession } from '@/state/session';
import { leaveFlow } from '@/state/navigation';
import { color, GUTTER, radius, space, TOUCH } from '@/theme/tokens';

/**
 * 인식 결과 확인 — the screen the whole image route stands on.
 *
 * Reading text off a screenshot is never certain, and an amount that is wrong by a digit
 * produces an analysis that is confidently wrong in a way nothing downstream can detect. So
 * nothing is computed until the user has confirmed what was read.
 *
 * Three decisions shape it:
 *
 *  1. **The reconciliation comes first.** Before any row, the screen says whether the figures add
 *     up to what the card app itself showed. "22 rows found" is not reassuring; "this is 23,000원
 *     short of the total on your screen" is actionable.
 *  2. **Only the doubtful rows are open.** Forty rows to check is forty rows nobody checks. The
 *     uncertain ones are listed; the rest are behind one disclosure, reachable but not demanded.
 *  3. **Removed duplicates are shown.** Silently dropping a row the user can see in their own
 *     screenshot is how an app loses trust it cannot win back.
 */
export default function ReviewRoute() {
  const { extraction, result, issuerName, editRow, removeRow, reset } = useImport();
  const { ingestTransactions, setComparison } = useSession();
  /* Carried through the flow as a route param rather than held in `ImportProvider`: it is a
     property of how this import was started, and the back stack is what remembers it. */
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const [editing, setEditing] = useState<ExtractedRow | null>(null);
  const [showAll, setShowAll] = useState(false);

  if (!extraction || !result) {
    return (
      <>
        <TopBar title="인식 결과" onBack={() => router.back()} />
        <Screen>
          <Notice tone="quiet" title="읽은 내역이 없어요" detail="이미지를 다시 골라주세요." />
          <Button label="다시 고르기" kind="secondary" onPress={() => router.back()} />
        </Screen>
      </>
    );
  }

  /**
   * Where confirmed rows go.
   *
   * Normally they *become* the analysis. Entered from 다음 달에 정말 줄었는지 확인 (`mode=compare`)
   * they must not: that panel is comparing this month with the next one, and replacing the
   * analysis would delete the half of the comparison it was started from. Same pick, same
   * consent, same review — different destination.
   */
  const confirm = () => {
    const label = `${issuerName} 캡처 ${extraction.images.length}장`;
    const transactions = toTransactions(result.transactions, label);

    if (mode === 'compare') {
      setComparison({ analysis: analyzeTransactions(transactions), files: extraction.images });
      reset();
      leaveFlow('/report');
      return;
    }

    ingestTransactions(transactions, {
      files: extraction.images,
      caveats: captureCaveats(result),
    });
    reset();
    leaveFlow('/analysis');
  };

  const certain = result.transactions.filter((row) => !result.uncertain.includes(row));

  return (
    <>
      <TopBar
        title="읽은 내역 확인"
        meta={`${issuerName} · 이미지 ${extraction.images.length}장 · 거래 ${result.transactions.length}건`}
        onBack={() => router.back()}
      />

      <Screen
        action={
          <Button
            label={
              mode === 'compare'
                ? `${result.transactions.length}건으로 비교하기`
                : `${result.transactions.length}건으로 분석하기`
            }
            full
            disabled={result.transactions.length === 0}
            onPress={confirm}
          />
        }
      >
        {/* The demo banner. Keyed off `extraction.source`, so wiring a real extractor removes it
            automatically rather than requiring someone to remember to take it down. */}
        {extraction.source === 'mock' ? (
          <Notice
            tone="amber"
            glyph="⚠️"
            title="데모용 예시 데이터입니다"
            detail="사진은 열어보지 않았습니다. 아래 내역은 화면 흐름용 예시이고, 실제 숫자가 아닙니다."
          />
        ) : null}

        {/* 1 — does this add up? */}
        <Reconciliation result={result} />

        {/* 2 — the rows that need a human. */}
        {result.uncertain.length ? (
          <View style={{ gap: space.md }}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
              <Icon name="alert" size={18} tint={color.clay} />
              <Txt variant="heading">확인이 필요한 {result.uncertain.length}건</Txt>
            </View>
            <Txt variant="caption" tone="muted">
              흐릿하거나 글자가 겹쳐 확실하지 않은 거래예요. 맞으면 그대로 두셔도 됩니다.
            </Txt>
            {result.uncertain.map((row) => (
              <TransactionRow key={row.id} row={row} uncertain onEdit={() => setEditing(row)} onRemove={() => removeRow(row.id)} />
            ))}
          </View>
        ) : (
          <Notice tone="pine" glyph="✓" title="모든 거래를 또렷하게 읽었어요" detail="아래에서 직접 확인하실 수 있어요." />
        )}

        {/* 3 — everything else, folded away. */}
        <Disclosure summary="나머지 거래 보기" count={certain.length}>
          <View style={{ gap: space.md }}>
            {(showAll ? certain : certain.slice(0, 12)).map((row) => (
              <TransactionRow key={row.id} row={row} onEdit={() => setEditing(row)} onRemove={() => removeRow(row.id)} />
            ))}
            {!showAll && certain.length > 12 ? (
              <LinkButton label={`${certain.length - 12}건 더 보기`} onPress={() => setShowAll(true)} />
            ) : null}
          </View>
        </Disclosure>

        {/* 4 — what we removed, shown rather than hidden. */}
        {result.duplicates.length ? (
          <Disclosure summary="겹쳐서 하나로 합친 거래" count={result.duplicates.length}>
            <View style={{ gap: space.md }}>
              <Txt variant="caption" tone="muted">
                이미지 여러 장에 같은 거래가 들어 있어 한 번만 세었습니다.
              </Txt>
              {result.duplicates.map((pair, index) => (
                <View key={index} style={{ gap: 2 }}>
                  <Txt variant="body">{pair.kept.merchant}</Txt>
                  <Num variant="caption" tone="faint">
                    {pair.kept.date} {pair.kept.time ?? ''} · {won(pair.kept.amount ?? 0)} · 이미지{' '}
                    {pair.kept.sourceImage + 1}·{pair.dropped.sourceImage + 1}번에 중복
                  </Num>
                </View>
              ))}
            </View>
          </Disclosure>
        ) : null}

        {/* 5 — the card app's own subtotals, named as comparison only. */}
        {result.categoryTotals.length ? (
          <Disclosure summary="카드사가 보여준 합계" count={result.categoryTotals.length}>
            <View style={{ gap: space.sm }}>
              <Txt variant="caption" tone="muted">
                대조에만 썼고 거래로는 세지 않았습니다. 이걸 함께 더하면 금액이 두 배가 됩니다.
              </Txt>
              {result.categoryTotals.map((row) => (
                <View key={row.id} style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
                  <Txt variant="body" tone="muted">
                    {row.label}
                  </Txt>
                  <Num variant="body" tone="muted">
                    {won(row.amount ?? 0)}
                  </Num>
                </View>
              ))}
            </View>
          </Disclosure>
        ) : null}

        <EditSheet row={editing} onClose={() => setEditing(null)} onSave={editRow} />
      </Screen>
    </>
  );
}

/**
 * The totals check, at the top where it belongs.
 *
 * The gap is stated in won rather than as a percentage because the user is about to compare it
 * with a number on another screen in their hand.
 */
function Reconciliation({ result }: { result: ReturnType<typeof import('@/ocr/reconcile').reconcile> }) {
  const tone = result.partial ? 'alert' : 'pine';

  return (
    <View
      style={{
        backgroundColor: result.partial ? color.claySoft : color.pineSoft,
        borderColor: result.partial ? color.clayEdge : color.pineEdge,
        borderWidth: 1,
        borderRadius: radius.lg,
        padding: space.lg,
        gap: space.md,
      }}
    >
      <View style={{ gap: space.xs }}>
        <Txt variant="micro" tone={result.partial ? 'clay' : 'pine'}>
          읽은 거래 합계
        </Txt>
        <Num variant="figure">{won(result.transactionSum)}</Num>
      </View>

      {result.statedTotal !== null ? (
        <View style={{ gap: space.xs }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Txt variant="callout" tone="muted">
              화면에 보이던 합계
            </Txt>
            <Num variant="callout" tone="muted">
              {won(result.statedTotal)}
            </Num>
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between' }}>
            <Txt variant="callout" tone="muted">
              차이
            </Txt>
            <Num variant="bodyStrong" tone={result.partial ? 'clay' : 'pine'}>
              {result.gap === 0 ? '없음' : `${result.gap! > 0 ? '−' : '+'}${won(Math.abs(result.gap ?? 0))}`}
            </Num>
          </View>
        </View>
      ) : (
        <Txt variant="caption" tone="muted">
          화면에 월 합계가 보이지 않아 대조하지 못했습니다. 합계가 보이는 화면도 함께 캡처하시면 빠진 거래를
          찾아드릴 수 있어요.
        </Txt>
      )}

      {result.partial ? (
        <Txt variant="caption" tone="clay">
          일부 거래가 안 읽힌 것 같아요. 이대로 진행하셔도 되지만, 분석과 코칭에서 「일부만 반영됨」으로
          표시됩니다.
        </Txt>
      ) : null}

      {result.months.length > 1 ? (
        <Txt variant="caption" tone="muted">
          {result.months.join(', ')} 거래가 섞여 있습니다.
        </Txt>
      ) : null}
    </View>
  );
}

function TransactionRow({
  row,
  uncertain,
  onEdit,
  onRemove,
}: {
  row: ExtractedRow;
  uncertain?: boolean;
  onEdit: () => void;
  onRemove: () => void;
}) {
  return (
    <View
      /* The border is semantic here, not decorative: it is on when the row is one of the ones
         the user is being asked to check. A certain row is a plain white card like every other
         white card in the app, which is what makes the clay edge mean something. */
      style={{
        backgroundColor: color.surface,
        borderRadius: radius.md,
        borderWidth: uncertain ? 1 : 0,
        borderColor: uncertain ? color.clayEdge : 'transparent',
        padding: space.base,
        gap: space.sm,
      }}
    >
      <View style={{ flexDirection: 'row', alignItems: 'baseline', justifyContent: 'space-between', gap: space.sm }}>
        <Txt variant="bodyStrong" style={{ flex: 1 }} numberOfLines={1}>
          {row.merchant}
        </Txt>
        <Num variant="bodyStrong">{won(row.amount ?? 0)}</Num>
      </View>

      <Num variant="caption" tone="faint">
        {row.date} {row.time ?? ''}
        {row.issuerCategory ? ` · ${row.issuerCategory}` : ' · 분류 없음'} · 이미지 {row.sourceImage + 1}번
      </Num>

      <View style={{ flexDirection: 'row', gap: space.base, alignItems: 'center' }}>
        <Pressable accessibilityRole="button" onPress={onEdit} hitSlop={8} style={{ minHeight: 30, justifyContent: 'center' }}>
          <Txt variant="label" tone="brand">
            수정
          </Txt>
        </Pressable>
        <Pressable accessibilityRole="button" onPress={onRemove} hitSlop={8} style={{ minHeight: 30, justifyContent: 'center' }}>
          <Txt variant="label" tone="clay">
            삭제
          </Txt>
        </Pressable>
        {uncertain ? (
          <Txt variant="caption" tone="clay" style={{ marginLeft: 'auto' }}>
            확실하지 않음
          </Txt>
        ) : null}
      </View>
    </View>
  );
}

/** Correcting one row. Amount first — it is what is most often misread and matters most. */
function EditSheet({
  row,
  onClose,
  onSave,
}: {
  row: ExtractedRow | null;
  onClose: () => void;
  onSave: (id: string, patch: Partial<ExtractedRow>) => void;
}) {
  const [amount, setAmount] = useState('');
  const [merchant, setMerchant] = useState('');
  const [picking, setPicking] = useState(false);

  // Re-seed the fields whenever a different row is opened.
  const key = row?.id ?? '';
  const [seeded, setSeeded] = useState('');
  if (row && seeded !== key) {
    setSeeded(key);
    setAmount(String(row.amount ?? ''));
    setMerchant(row.merchant ?? '');
    setPicking(false);
  }

  const save = () => {
    if (!row) return;
    const digits = amount.replace(/[^\d]/g, '');
    onSave(row.id, {
      ...(digits ? { amount: Number(digits) } : {}),
      ...(merchant.trim() ? { merchant: merchant.trim() } : {}),
    });
    onClose();
  };

  return (
    <Sheet open={row !== null} onClose={onClose} title="거래 수정" subtitle={row ? `${row.date} · 이미지 ${row.sourceImage + 1}번` : undefined}>
      {picking ? (
        <>
          <SheetOption
            label="분류 없음"
            selected={!row?.issuerCategory}
            onPress={() => {
              if (row) onSave(row.id, { issuerCategory: undefined });
              setPicking(false);
            }}
          />
          {CATEGORIES.map((category) => (
            <SheetOption
              key={category}
              label={category}
              selected={row?.issuerCategory === category}
              onPress={() => {
                if (row) onSave(row.id, { issuerCategory: category });
                setPicking(false);
              }}
            />
          ))}
        </>
      ) : (
        <View style={{ gap: space.lg }}>
          <Field label="금액" value={amount} onChangeText={setAmount} suffix="원" keyboardType="number-pad" maxLength={10} />
          <Field label="사용처" value={merchant} onChangeText={setMerchant} maxLength={60} />

          <Pressable
            accessibilityRole="button"
            onPress={() => setPicking(true)}
            style={{
              minHeight: TOUCH,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              paddingHorizontal: space.base,
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: color.hairlineStrong,
              backgroundColor: color.surface,
            }}
          >
            <Txt variant="label" tone="muted">
              카드사 분류
            </Txt>
            <Txt variant="body">{row?.issuerCategory ?? '분류 없음'} ›</Txt>
          </Pressable>

          <Button label="저장" full onPress={save} />
        </View>
      )}
    </Sheet>
  );
}
