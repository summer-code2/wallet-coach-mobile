import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { router } from 'expo-router';
import Svg, { Path, Rect } from 'react-native-svg';
import { Button } from '@/ui/Button';
import { Divider, Panel } from '@/ui/Panel';
import { Notice } from '@/ui/Notice';
import { Screen } from '@/ui/Screen';
import { Num, Txt } from '@/ui/Text';
import { TopBar } from '@/ui/TopBar';
import { useSession } from '@/state/session';
import { color, radius, space, TOUCH } from '@/theme/tokens';

/**
 * 올리기 — the first screen, and the only thing it asks for is a file.
 *
 * Choosing files starts everything: there is no "분석하기" button to find afterwards, no
 * onboarding, and no account. The only decision deferred to later is consent for the paid model,
 * because the figures on the next screen are computed on the phone and need no permission.
 *
 * Reading progress replaces this screen's body rather than pushing a route. A phone user who taps
 * back out of a progress screen ends up somewhere undefined; here there is nothing to back out
 * of, and the file list that is being worked through stays in place.
 */
export default function UploadRoute() {
  const { openFiles, reading, error, parsed, summary, restart } = useSession();
  const [busy, setBusy] = useState(false);

  const choose = async () => {
    setBusy(true);
    const settled = await openFiles();
    setBusy(false);
    if (settled.kind === 'ready') router.push('/analysis');
    else if (settled.kind === 'mapping') router.push('/mapping');
  };

  if (reading) return <ReadingState />;

  return (
    <>
      <TopBar title="카드 내역 올리기" step={0} />
      <Screen
        action={
          <Button
            label={busy ? '파일을 여는 중…' : '카드 내역 파일 고르기'}
            busy={busy}
            full
            onPress={() => void choose()}
          />
        }
      >
        <View style={{ gap: space.xs, marginTop: space.sm, marginBottom: space.sm }}>
          <Txt variant="display">한 달치 카드 내역이면{'\n'}충분해요.</Txt>
          <Txt variant="read" tone="muted">
            어디에 얼마를 썼는지 계산하고, 코치 네 명이 줄일 곳 한 가지를 같이 찾아드려요.
          </Txt>
        </View>

        <DropHint />

        {error ? <Notice tone="alert" title="파일을 읽지 못했어요" detail={error} /> : null}

        {/* A returning user who still has an analysis in memory should not have to re-upload. */}
        {parsed && summary ? (
          <Panel title="방금 본 분석이 남아 있어요">
            <Num variant="body" tone="muted">
              {summary.period ? summary.period.from + ' ~ ' + summary.period.to : '기간 정보 없음'} ·{' '}
              {summary.transactionCount}건
            </Num>
            <View style={{ flexDirection: 'row', gap: space.sm, marginTop: space.md, flexWrap: 'wrap' }}>
              <Button label="분석 결과로" kind="secondary" onPress={() => router.push('/analysis')} />
              <Button label="처음부터 다시" kind="ghost" onPress={restart} />
            </View>
          </Panel>
        ) : null}

        <Panel padded={false}>
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/sources')}
            style={({ pressed }) => ({
              minHeight: TOUCH + 10,
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.md,
              paddingHorizontal: space.base,
              paddingVertical: space.md,
              backgroundColor: pressed ? color.sunken : 'transparent',
            })}
          >
            <View style={{ flex: 1, gap: 1 }}>
              <Txt variant="bodyStrong">이용내역 파일은 어디서 받나요?</Txt>
              <Txt variant="caption" tone="muted">
                카드사 8곳의 메뉴 위치
              </Txt>
            </View>
            <Txt variant="body" tone="faint">
              ›
            </Txt>
          </Pressable>
          <Divider />
          <Pressable
            accessibilityRole="button"
            onPress={() => router.push('/privacy')}
            style={({ pressed }) => ({
              minHeight: TOUCH + 10,
              flexDirection: 'row',
              alignItems: 'center',
              gap: space.md,
              paddingHorizontal: space.base,
              paddingVertical: space.md,
              backgroundColor: pressed ? color.sunken : 'transparent',
            })}
          >
            <View style={{ flex: 1, gap: 1 }}>
              <Txt variant="bodyStrong">내 거래내역은 어디로 가나요?</Txt>
              <Txt variant="caption" tone="muted">
                저장되는 것과 전송되는 것, 그리고 지우는 방법
              </Txt>
            </View>
            <Txt variant="body" tone="faint">
              ›
            </Txt>
          </Pressable>
        </Panel>
      </Screen>
    </>
  );
}

/**
 * What the app accepts, as a quiet statement rather than a dashed drop target.
 *
 * A dashed rectangle is the web idiom for "drop a file here" and means nothing on a phone, where
 * files arrive through the system picker. What is worth saying is which formats work, that several
 * months can go in at once, and — first — that the file does not leave the phone.
 */
function DropHint() {
  return (
    <Panel tone="pine">
      <View style={{ flexDirection: 'row', gap: space.md }}>
        <Svg width={22} height={22} viewBox="0 0 24 24" fill="none" style={{ marginTop: 1 }}>
          <Rect x={4} y={10} width={16} height={10} rx={2} stroke={color.pine} strokeWidth={1.7} />
          <Path d="M8 10V7a4 4 0 1 1 8 0v3" stroke={color.pine} strokeWidth={1.7} strokeLinecap="round" />
        </Svg>
        <View style={{ flex: 1, gap: space.xs }}>
          <Txt variant="bodyStrong">거래내역은 이 폰에서만 열립니다</Txt>
          <Txt variant="caption" tone="muted">
            파일은 서버로 올라가지 않아요. 외부 AI에는 동의한 경우에만 카테고리 합계와 대화 내용만 보냅니다 —
            가맹점 이름, 카드번호, 개별 거래는 보내지 않습니다.
          </Txt>
          <Num variant="caption" tone="faint">
            CSV · XLSX · XLS · 15MB 이하 · 여러 달 한 번에 가능
          </Num>
        </View>
      </View>
    </Panel>
  );
}

/**
 * Reading the files.
 *
 * The bar is driven by the parser's per-file callback and nothing else — no timer, no fake
 * easing. A one-file upload therefore goes straight to done, which is honest: it really was that
 * fast, and a progress animation that outlives the work it describes is a lie about the software.
 */
function ReadingState() {
  const { reading } = useSession();
  const steps = reading ?? [];
  const done = steps.filter((step) => step.state === 'ok').length;
  const share = steps.length ? done / steps.length : 0;

  return (
    <>
      <TopBar title="파일을 읽고 있어요" step={0} />
      <Screen scroll={false}>
        <View style={{ gap: space.lg, marginTop: space.lg }}>
          <View style={{ gap: space.sm }}>
            <Num variant="figure">
              {done} / {steps.length}
            </Num>
            <View
              accessible
              accessibilityRole="progressbar"
              accessibilityValue={{ min: 0, max: steps.length, now: done }}
              style={{ height: 6, borderRadius: radius.pill, backgroundColor: color.sunken, overflow: 'hidden' }}
            >
              <View
                style={{
                  width: (share * 100).toFixed(1) + '%',
                  height: '100%',
                  borderRadius: radius.pill,
                  backgroundColor: color.pine,
                }}
              />
            </View>
          </View>

          <Panel padded={false}>
            {steps.map((step, index) => (
              <View key={step.fileName + index}>
                {index > 0 ? <Divider inset={space.base} /> : null}
                <View
                  style={{
                    flexDirection: 'row',
                    alignItems: 'center',
                    gap: space.md,
                    paddingHorizontal: space.base,
                    paddingVertical: space.md,
                  }}
                >
                  <Txt variant="body" tone="muted" style={{ flex: 1 }} numberOfLines={1}>
                    {step.fileName}
                  </Txt>
                  <Txt
                    variant="label"
                    tone={step.state === 'ok' ? 'pine' : step.state === 'reading' ? 'ink' : 'faint'}
                  >
                    {step.state === 'ok' ? '읽었어요' : step.state === 'reading' ? '읽는 중…' : '대기'}
                  </Txt>
                </View>
              </View>
            ))}
          </Panel>

          <Txt variant="caption" tone="faint">
            진행률은 파일이 실제로 처리될 때만 움직입니다. 꾸며낸 애니메이션은 넣지 않았어요.
          </Txt>
        </View>
      </Screen>
    </>
  );
}
