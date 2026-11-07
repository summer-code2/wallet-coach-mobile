import { useMemo, useState } from 'react';
import { Pressable, ScrollView, View } from 'react-native';
import { router } from 'expo-router';
import { Button } from '@/ui/Button';
import { Panel } from '@/ui/Panel';
import { Notice } from '@/ui/Notice';
import { Screen } from '@/ui/Screen';
import { Sheet, SheetOption } from '@/ui/Sheet';
import { Num, Txt } from '@/ui/Text';
import { TopBar } from '@/ui/TopBar';
import { useSession } from '@/state/session';
import { color, radius, space, TOUCH } from '@/theme/tokens';

/**
 * 열 직접 고르기 — shown only when automatic header detection fails.
 *
 * Guessing silently would be worse than asking: a wrong column turns every amount into nonsense
 * that still looks like a number, and the user would have no way to tell.
 *
 * The web version put four `<select>` elements beside a wide table. Neither half of that works on
 * a phone: a statement's columns do not fit in 390pt, and a native picker wheel hides the options
 * behind a tap. So the table scrolls sideways with the chosen row pinned by colour and a tap
 * target on every row number, and each column choice opens a sheet that lists every column by its
 * actual header text — which is the only way to tell 이용일자 from 결제일자 without guessing.
 */

type Slot = 'date' | 'merchant' | 'amount' | 'category';

const SLOT_LABEL: Record<Slot, string> = {
  date: '날짜',
  merchant: '사용처',
  amount: '금액',
  category: '분류·업종',
};

const SLOT_HINT: Record<Slot, string> = {
  date: '이용일자·거래일시처럼 날짜가 적힌 열',
  merchant: '가맹점명·상호처럼 쓴 곳이 적힌 열',
  amount: '이용금액처럼 쓴 돈이 적힌 열 (청구금액이 아니라 이용금액)',
  category: '업종이 적혀 있으면 고르세요. 없으면 비워두면 가맹점 이름으로 분류합니다.',
};

export default function MappingRoute() {
  const { mapping, chooseMapping, skipMapping } = useSession();

  const preview = useMemo(() => mapping?.table.rows.slice(0, 12) ?? [], [mapping]);
  const columnCount = useMemo(() => preview.reduce((widest, row) => Math.max(widest, row.length), 0), [preview]);

  const [headerRow, setHeaderRow] = useState(0);
  const [picked, setPicked] = useState<Record<Slot, number | null>>({
    date: 0,
    merchant: columnCount > 1 ? 1 : 0,
    amount: columnCount > 2 ? 2 : 0,
    category: null,
  });
  const [editing, setEditing] = useState<Slot | null>(null);

  if (!mapping) {
    return (
      <>
        <TopBar title="열 직접 고르기" step={0} onBack={() => router.back()} />
        <Screen>
          <Notice tone="quiet" title="고를 파일이 없어요" detail="올리기 화면에서 파일을 다시 선택해 주세요." />
          <Button label="올리기로 돌아가기" kind="secondary" onPress={() => router.replace('/')} />
        </Screen>
      </>
    );
  }

  const columns = Array.from({ length: columnCount }, (_, index) => index);
  const headerCells = preview[headerRow] ?? [];
  const nameOf = (index: number) => headerCells[index]?.trim() || index + 1 + '번째 열';

  const chosen = [picked.date, picked.merchant, picked.amount, ...(picked.category === null ? [] : [picked.category])];
  const clash = new Set(chosen).size !== chosen.length;

  const apply = () => {
    const settled = chooseMapping({
      headerRow,
      date: picked.date ?? 0,
      merchant: picked.merchant ?? 0,
      amount: picked.amount ?? 0,
      category: picked.category,
      installment: null,
    });
    if (settled.kind === 'ready') router.replace('/analysis');
  };

  const skip = () => {
    const settled = skipMapping();
    if (settled.kind === 'ready') router.replace('/analysis');
    else if (settled.kind === 'error') router.replace('/');
  };

  return (
    <>
      <TopBar title="열 직접 고르기" step={0} meta={mapping.fileName} onBack={() => router.replace('/')} />
      <Screen
        action={
          <View style={{ gap: space.sm }}>
            <Button label="이 설정으로 읽기" full disabled={clash} onPress={apply} />
            <Button label="이 파일은 건너뛰기" kind="ghost" full onPress={skip} />
          </View>
        }
      >
        <Txt variant="read" tone="muted">
          <Txt variant="bodyStrong">{mapping.fileName}</Txt>에서 날짜·사용처·금액 열을 자동으로 찾지 못했어요.{' '}
          {mapping.message}
        </Txt>

        {/* 1 — which row holds the headings. Card exports bury it under title and period banners. */}
        <Panel title="머리글이 있는 줄" footnote="처음 12줄만 보여드려요. 좌우로 밀어 나머지 열을 확인하세요.">
          <ScrollView horizontal showsHorizontalScrollIndicator contentContainerStyle={{ paddingRight: space.base }}>
            <View>
              {preview.map((row, rowIndex) => {
                const on = rowIndex === headerRow;
                return (
                  <Pressable
                    key={rowIndex}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: on }}
                    accessibilityLabel={rowIndex + 1 + '번째 줄을 머리글로 지정'}
                    onPress={() => setHeaderRow(rowIndex)}
                    style={{
                      flexDirection: 'row',
                      alignItems: 'stretch',
                      backgroundColor: on ? color.pineSoft : rowIndex % 2 ? color.sunken : color.surface,
                      borderRadius: on ? radius.sm : 0,
                      borderWidth: on ? 1 : 0,
                      borderColor: color.pineEdge,
                    }}
                  >
                    <View
                      style={{
                        width: 34,
                        minHeight: 34,
                        alignItems: 'center',
                        justifyContent: 'center',
                        borderRightWidth: 1,
                        borderRightColor: color.hairline,
                      }}
                    >
                      <Num variant="micro" tone={on ? 'pine' : 'faint'}>
                        {on ? '▸' : ''}
                        {rowIndex + 1}
                      </Num>
                    </View>
                    {columns.map((columnIndex) => (
                      <View
                        key={columnIndex}
                        style={{
                          width: 104,
                          paddingHorizontal: space.sm,
                          paddingVertical: space.sm,
                          borderRightWidth: 1,
                          borderRightColor: color.hairline,
                          justifyContent: 'center',
                        }}
                      >
                        <Txt variant="caption" tone={on ? 'ink' : 'muted'} numberOfLines={1}>
                          {row[columnIndex] ?? ''}
                        </Txt>
                      </View>
                    ))}
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        </Panel>

        {/* 2 — which column is which. */}
        <Panel title="열 지정" padded={false}>
          {(['date', 'merchant', 'amount', 'category'] as Slot[]).map((slot, index) => (
            <Pressable
              key={slot}
              accessibilityRole="button"
              accessibilityLabel={SLOT_LABEL[slot] + ' 열 고르기'}
              onPress={() => setEditing(slot)}
              style={({ pressed }) => ({
                minHeight: TOUCH + 8,
                flexDirection: 'row',
                alignItems: 'center',
                gap: space.md,
                paddingHorizontal: space.base,
                paddingVertical: space.md,
                borderTopWidth: index === 0 ? 0 : 1,
                borderTopColor: color.hairline,
                backgroundColor: pressed ? color.sunken : 'transparent',
              })}
            >
              <View style={{ flex: 1, gap: 1 }}>
                <Txt variant="bodyStrong">
                  {SLOT_LABEL[slot]}
                  {slot === 'category' ? <Txt variant="caption" tone="faint">{'  선택'}</Txt> : null}
                </Txt>
                <Txt variant="caption" tone="muted" numberOfLines={1}>
                  {picked[slot] === null ? '사용하지 않음' : nameOf(picked[slot] as number)}
                </Txt>
              </View>
              <Txt variant="caption" tone="faint">
                바꾸기 ›
              </Txt>
            </Pressable>
          ))}
        </Panel>

        {clash ? (
          <Notice tone="alert" title="같은 열을 두 번 골랐어요" detail="날짜·사용처·금액에는 서로 다른 열을 골라 주세요." />
        ) : null}

        <Sheet
          open={editing !== null}
          onClose={() => setEditing(null)}
          title={editing ? SLOT_LABEL[editing] + ' 열' : ''}
          subtitle={editing ? SLOT_HINT[editing] : undefined}
        >
          {editing === 'category' ? (
            <SheetOption
              label="사용하지 않음"
              detail="가맹점 이름으로 분류합니다"
              selected={picked.category === null}
              onPress={() => {
                setPicked((current) => ({ ...current, category: null }));
                setEditing(null);
              }}
            />
          ) : null}
          {columns.map((index) => (
            <SheetOption
              key={index}
              label={nameOf(index)}
              detail={previewValue(preview, headerRow, index)}
              selected={editing ? picked[editing] === index : false}
              onPress={() => {
                if (!editing) return;
                setPicked((current) => ({ ...current, [editing]: index }));
                setEditing(null);
              }}
            />
          ))}
        </Sheet>
      </Screen>
    </>
  );
}

/**
 * The first real value under a column, shown beside its name.
 *
 * Header text alone is not enough to choose with — several card exports label two columns
 * 이용일자 and 결제일자, and the only way to tell which one carries the purchase date is to see
 * what is actually in it.
 */
function previewValue(rows: string[][], headerRow: number, column: number): string {
  for (const row of rows.slice(headerRow + 1)) {
    const value = (row[column] ?? '').trim();
    if (value) return '예: ' + value;
  }
  return '값 없음';
}
