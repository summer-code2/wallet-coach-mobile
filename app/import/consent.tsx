import { useEffect, useState } from 'react';
import { ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, LinkButton } from '@/ui/Button';
import { Notice } from '@/ui/Notice';
import { Num, Txt } from '@/ui/Text';
import { TopBar } from '@/ui/TopBar';
import { fetchVisionQuote, type VisionQuote } from '@/api/client';
import { isLongCapture } from '@/native/images';
import { MAX_SLICES, planSlices } from '@/ocr/slice';
import { useImport } from '@/state/importFlow';
import { color, GUTTER, radius, space } from '@/theme/tokens';

/**
 * The one screen that asks before a picture of the user's money leaves the phone.
 *
 * Everything else in this app is built so that nothing personal is transmitted: the consultation
 * sends category totals, never merchants or amounts. Reading a screenshot cannot work that way —
 * the picture *is* the data — so this is the exception, and an exception gets an explicit yes
 * rather than a checkbox someone agreed to once in a settings screen.
 *
 * Three things decided the shape of it:
 *
 *  - **It says what is sent in the first line, in the plainest words available.** Not "이미지
 *    데이터가 처리를 위해 전송됩니다" — 사진이 그대로 전송됩니다. A consent notice people skim
 *    is not consent.
 *  - **It prices the request before they agree to it**, from the server's own figures rather
 *    than a number hard-coded here that could drift from the price table.
 *  - **Declining is a real option that still does something.** 데모로 보기 keeps the old
 *    behaviour, so saying no is not the same as abandoning the import.
 */
export default function ConsentRoute() {
  const { images, issuerName, reset } = useImport();
  /* Passed straight through. Consent is identical either way — the same pictures go to the same
     place — so this screen only has to not drop it on the floor. */
  const { mode } = useLocalSearchParams<{ mode?: string }>();
  const [quote, setQuote] = useState<VisionQuote | null>(null);
  const [quoteFailed, setQuoteFailed] = useState(false);

  const plan = planSlices(images);

  useEffect(() => {
    let live = true;
    void fetchVisionQuote()
      .then((value) => live && setQuote(value))
      .catch(() => live && setQuoteFailed(true));
    return () => {
      live = false;
    };
  }, []);

  /* The worst case for this import, which is the only honest number to show before the fact:
     the actual bill depends on how much text is on each piece. */
  const estimateUsd = quote ? quote.perSliceUsd * plan.count : null;
  const overBudget = quote?.remainingUsd !== null && quote !== null && estimateUsd !== null
    ? estimateUsd > (quote.remainingUsd ?? 0)
    : false;

  const go = (send: boolean) =>
    router.replace({
      pathname: '/import/reading',
      params: { send: send ? '1' : '0', ...(mode ? { mode } : {}) },
    });

  return (
    <>
      <TopBar
        title="사진을 보낼까요?"
        onBack={() => {
          reset();
          router.back();
        }}
      />

      <ScrollView
        contentContainerStyle={{ padding: GUTTER, paddingBottom: space.section, gap: space.lg }}
        showsVerticalScrollIndicator={false}
      >
        <Txt variant="read">
          사진 속 글자를 읽으려면 <Txt variant="bodyStrong">고르신 사진을 그대로 서버로 보내야 합니다.</Txt> 사진
          안에 있는 가맹점·금액·날짜가 함께 전송됩니다.
        </Txt>

        {/*
          What is going, in the units the sender thinks in: photos and pieces.

          There was a third line here — 예상 비용 최대 $0.012, 남은 예산 $0.98 안에서만 씁니다.
          It was put there so the request would be priced before it was agreed to, which is a
          sound instinct pointed at the wrong person: the user is not paying it, cannot act on
          it, and reading someone else's cents on a consent screen is the single clearest tell
          that this is a developer's build. The ceiling is still enforced — it is simply checked
          rather than recited, and when it is the thing standing in the way the notice below
          says so in words.
        */}
        <View style={{ backgroundColor: color.surface, borderRadius: radius.lg, padding: space.lg, gap: space.md }}>
          <Line label="보낼 사진" value={`${images.length}장`} />
          <Line
            label="나눠 보낼 조각"
            value={`${plan.count}조각`}
            note={
              images.some(isLongCapture)
                ? '긴 캡처는 글자가 뭉개지지 않게 잘라서 보냅니다'
                : undefined
            }
          />
        </View>

        {plan.truncated ? (
          <Notice
            tone="amber"
            title={`${MAX_SLICES}조각까지만 읽어요`}
            detail="사진이 너무 길어서 뒷부분은 빠집니다. 전부 보시려면 이용내역 파일로 가져오세요."
          />
        ) : null}

        {overBudget ? (
          <Notice
            tone="alert"
            title="이번엔 이만큼을 한 번에 읽을 수 없어요"
            detail="사진 수를 줄여서 나눠 올리시거나, 엑셀·CSV 파일로 가져오세요. 파일은 전송 없이 이 폰에서 바로 읽습니다."
          />
        ) : null}

        {/* Both halves of "we cannot do this right now" land here. A failed quote used to set a
            flag that only ever reached the screen as the word 확인 불가 inside the cost line —
            and with that line gone it would have left the send button quietly disabled with no
            explanation, which is the worst of the three outcomes. */}
        {quoteFailed || (quote && !quote.ready) ? (
          <Notice
            tone="alert"
            title="지금은 사진을 읽을 수 없어요"
            detail={
              quoteFailed
                ? '연결이 되지 않습니다. 잠시 뒤 다시 시도하시거나, 엑셀·CSV 파일로 가져오세요.'
                : '잠시 뒤 다시 시도하시거나, 엑셀·CSV 파일로 가져오세요.'
            }
          />
        ) : null}

        <View style={{ backgroundColor: color.surface, borderRadius: radius.lg, padding: space.lg, gap: space.sm }}>
          <Txt variant="label" tone="pine">
            보낸 뒤에
          </Txt>
          <Bullet text="사진은 어디에도 저장하지 않습니다. 읽고 나면 사라집니다." />
          <Bullet text="읽은 내역은 이 폰에만 남습니다." />
          <Bullet text="카드번호처럼 보이는 숫자는 지우고 가져옵니다." />
          <Bullet text="기록에는 '얼마를 썼는지'만 남고 사진과 내역은 남지 않습니다." />
        </View>

        <View style={{ gap: space.sm }}>
          <Button
            label={`사진 ${images.length}장 보내서 읽기`}
            full
            disabled={!quote?.ready || overBudget || !plan.count}
            onPress={() => go(true)}
          />
          <Button label="보내지 않고 데모만 보기" kind="secondary" full onPress={() => go(false)} />
          <View style={{ alignSelf: 'center', marginTop: space.xs }}>
            <LinkButton
              label="그만두기"
              tone="muted"
              onPress={() => {
                reset();
                router.back();
              }}
            />
          </View>
        </View>

        <Txt variant="caption" tone="faint">
          {issuerName ? `${issuerName} · ` : ''}이 선택은 이번 한 번에만 적용됩니다. 다음에 또 물어봅니다.
        </Txt>
      </ScrollView>
    </>
  );
}

function Line({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <View style={{ gap: 2 }}>
      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'baseline', gap: space.md }}>
        <Txt variant="body" tone="muted" style={{ flexShrink: 1 }}>
          {label}
        </Txt>
        <Num variant="bodyStrong">{value}</Num>
      </View>
      {note ? (
        <Txt variant="caption" tone="faint">
          {note}
        </Txt>
      ) : null}
    </View>
  );
}

function Bullet({ text }: { text: string }) {
  return (
    <View style={{ flexDirection: 'row', gap: space.sm }}>
      <Txt variant="caption" tone="pine">
        ✓
      </Txt>
      <Txt variant="caption" tone="muted" style={{ flex: 1 }}>
        {text}
      </Txt>
    </View>
  );
}
