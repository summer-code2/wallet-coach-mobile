import { useState } from 'react';
import { View } from 'react-native';
import { Button } from '@/ui/Button';
import { ListGroup, Row } from '@/ui/List';
import { Notice, Waiting } from '@/ui/Notice';
import { Sheet } from '@/ui/Sheet';
import { Txt } from '@/ui/Text';
import { ApiError, postReceipt, postWeekPlan } from '@/api/client';
import { CATEGORIES, PLACES, todayISO, type PantryItem, type ShoppingItem } from '@/domain/pantry';
import {
  lineToItem,
  RECEIPT_REVIEW_BELOW,
  type ReceiptLine,
  type WeekPlan,
} from '@/domain/pantry-ai';
import { pickReceiptPhoto, ReceiptPhotoError, type ReceiptSource } from '@/native/receipt';
import { space } from '@/theme/tokens';

/**
 * The AI half of the 냉장고 tab: reading a receipt, and planning the week.
 *
 * Both are proposals. A receipt never writes to the fridge directly — every line passes through
 * a checklist the person confirms, with doubtful lines left unticked — and the weekly plan only
 * suggests; nothing joins the shopping list until it is tapped.
 */

const messageOf = (error: unknown) =>
  error instanceof ApiError || error instanceof ReceiptPhotoError
    ? error.message
    : '처리하지 못했어요. 잠시 후 다시 시도해 주세요.';

const labelOf = (list: { value: string; label: string }[], value: string) =>
  list.find((o) => o.value === value)?.label ?? '';

type Checked = ReceiptLine & { keep: boolean };

export function ReceiptSheet({
  open,
  onClose,
  onAdd,
}: {
  open: boolean;
  onClose: () => void;
  onAdd: (items: Omit<PantryItem, 'id' | 'addedAt'>[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [lines, setLines] = useState<Checked[] | null>(null);

  const close = () => {
    if (busy) return;
    setLines(null);
    setError(null);
    onClose();
  };

  const read = async (source: ReceiptSource) => {
    setError(null);
    setBusy(true);
    try {
      const base64 = await pickReceiptPhoto(source);
      if (!base64) return;
      const { lines: found } = await postReceipt(base64);
      if (found.length === 0) {
        setError('식재료를 찾지 못했어요. 영수증 전체가 보이게 다시 찍어 주세요.');
        return;
      }
      setLines(found.map((line) => ({ ...line, keep: line.confidence >= RECEIPT_REVIEW_BELOW })));
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(false);
    }
  };

  const kept = lines?.filter((l) => l.keep) ?? [];

  const commit = () => {
    const today = todayISO();
    onAdd(kept.map((line) => lineToItem(line, today)));
    setLines(null);
    onClose();
  };

  return (
    <Sheet
      open={open}
      onClose={close}
      title={lines ? '이 재료를 냉장고에 넣을까요?' : '영수증으로 추가'}
      subtitle={lines ? '맞는 것만 남기고 넣어 주세요. 흐리게 읽힌 줄은 꺼져 있어요.' : undefined}
    >
      {busy ? (
        <Waiting message="영수증을 읽는 중이에요" />
      ) : lines ? (
        <View style={{ gap: space.md }}>
          <ListGroup>
            {lines.map((line, index) => (
              <Row
                key={`${line.name}-${index}`}
                title={line.name}
                detail={`${line.quantity}${line.unit} · ${labelOf(PLACES, line.place)} · ${labelOf(CATEGORIES, line.category)}${
                  line.shelfDays ? ` · 약 ${line.shelfDays}일` : ''
                }`}
                value={line.keep ? '넣기' : '제외'}
                valueTone={line.keep ? 'pine' : 'muted'}
                onPress={() => setLines(lines.map((l, i) => (i === index ? { ...l, keep: !l.keep } : l)))}
              />
            ))}
          </ListGroup>
          <Txt variant="caption" tone="muted">
            기한은 보통 보관 기간으로 계산한 추정이에요. 넣은 뒤 품목을 눌러 바꿀 수 있어요.
          </Txt>
          <Button label={`${kept.length}개 냉장고에 넣기`} disabled={kept.length === 0} onPress={commit} full />
          <Button label="다시 찍기" kind="secondary" onPress={() => setLines(null)} full />
        </View>
      ) : (
        <View style={{ gap: space.md }}>
          {error ? <Notice tone="alert" title="읽지 못했어요" detail={error} /> : null}
          <Txt variant="body" tone="muted">
            영수증이나 장 본 사진을 올리면 품목, 수량, 예상 기한을 채워 드려요.
          </Txt>
          <Button label="사진 찍기" onPress={() => void read('camera')} full />
          <Button label="앨범에서 고르기" kind="secondary" onPress={() => void read('library')} full />
          <Txt variant="caption" tone="muted">
            사진은 읽는 동안만 AI 서버로 전송되고 저장되지 않아요. 카드번호나 이름이 보이면 가리고 올려 주세요.
          </Txt>
        </View>
      )}
    </Sheet>
  );
}

export function WeekPlanSection({
  items,
  shopping,
  onQueue,
}: {
  items: PantryItem[];
  shopping: ShoppingItem[];
  onQueue: (names: string[]) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [plan, setPlan] = useState<WeekPlan | null>(null);

  const ask = async () => {
    setError(null);
    setBusy(true);
    try {
      const { plan: next } = await postWeekPlan(items, shopping, todayISO());
      setPlan(next);
    } catch (cause) {
      setError(messageOf(cause));
    } finally {
      setBusy(false);
    }
  };

  const waiting = new Set(shopping.filter((s) => !s.done).map((s) => s.name.trim().toLowerCase()));
  const toQueue = plan?.buy.filter((b) => !waiting.has(b.name.trim().toLowerCase())) ?? [];

  return (
    <View style={{ gap: space.md }}>
      <Button
        label={plan ? '다시 추천받기' : '이번 주 장보기 추천받기'}
        kind={plan ? 'secondary' : 'primary'}
        busy={busy}
        disabled={busy || items.length === 0}
        onPress={() => void ask()}
        full
      />
      {items.length === 0 ? (
        <Txt variant="caption" tone="muted">
          냉장고에 재료가 있어야 거기에 맞춰 추천해 드려요. 영수증으로 먼저 추가해 보세요.
        </Txt>
      ) : null}
      {error ? <Notice tone="alert" title="추천을 만들지 못했어요" detail={error} /> : null}

      {plan ? (
        <>
          {plan.summary ? <Notice tone="pine" title="이번 주" detail={plan.summary} /> : null}

          {plan.useSoon.length > 0 ? (
            <ListGroup label="먼저 먹어요" footnote="기한이 가까운 순서로 정했어요.">
              {plan.useSoon.map((u) => (
                <Row key={u.name} icon="fridge" title={u.name} detail={u.idea} titleLines={2} />
              ))}
            </ListGroup>
          ) : null}

          {plan.buy.length > 0 ? (
            <ListGroup label="이번 주에 사요" footnote="이미 있는 재료는 빼고 추천했어요.">
              {plan.buy.map((b) => (
                <Row
                  key={b.name}
                  title={b.name}
                  detail={b.reason}
                  value={b.quantity || undefined}
                  titleLines={2}
                />
              ))}
            </ListGroup>
          ) : (
            <Txt variant="caption" tone="muted">
              이번 주에는 새로 살 게 없어요. 있는 재료로 충분해요.
            </Txt>
          )}

          {toQueue.length > 0 ? (
            <Button
              label={`${toQueue.length}개 장보기 목록에 담기`}
              onPress={() => onQueue(toQueue.map((b) => b.name))}
              full
            />
          ) : null}
        </>
      ) : null}
    </View>
  );
}
