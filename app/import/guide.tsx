import { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, LinkButton } from '@/ui/Button';
import { Disclosure } from '@/ui/Disclosure';
import { Icon } from '@/ui/Icon';
import { ListGroup, Row } from '@/ui/List';
import { Notice } from '@/ui/Notice';
import { Txt } from '@/ui/Text';
import { TopBar } from '@/ui/TopBar';
import { findIssuer, SCREENSHOT_STEPS } from '@/domain/issuers';
import { pickStatementImages, ImagePickError } from '@/native/images';
import { useSession } from '@/state/session';
import { useImport } from '@/state/importFlow';
import { leaveFlow } from '@/state/navigation';
import { color, GUTTER, radius, space } from '@/theme/tokens';

/**
 * Step 2 — how to get the statement out of that card company's app.
 *
 * Two routes, and the downloaded file is first, in one sentence: open 이용내역, download.
 *
 * It used to lead with the screenshot and show the menu path twice over, which read as four
 * different ways of doing one thing. It is also the route that works today — the file is parsed
 * for real, while the screenshot route still runs on a stub — and it is the only one that copes
 * with a statement too long to fit in a screen capture.
 *
 * Where a menu path has not actually been confirmed, the screen says so. Showing an unverified
 * path as if it were checked is how a user ends up hunting for a menu that was renamed two years
 * ago and concluding the app is broken.
 */
export default function GuideRoute() {
  const { issuer: issuerId } = useLocalSearchParams<{ issuer?: string }>();
  const issuer = findIssuer(issuerId);
  const { openFiles } = useSession();
  const { beginImages } = useImport();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const chooseImages = async () => {
    setBusy(true);
    setError('');
    try {
      const images = await pickStatementImages();
      if (!images.length) return;
      beginImages(images, issuer?.name ?? '카드');
      router.push('/import/consent');
    } catch (cause) {
      setError(cause instanceof ImagePickError ? cause.message : '사진을 불러오지 못했어요.');
    } finally {
      setBusy(false);
    }
  };

  const chooseFile = async () => {
    setBusy(true);
    setError('');
    const settled = await openFiles();
    setBusy(false);
    if (settled.kind === 'ready') {
      leaveFlow('/analysis', 'push');
    } else if (settled.kind === 'mapping') {
      router.push('/mapping');
    } else if (settled.kind === 'error') {
      setError(settled.message);
    }
  };

  const downloadPath = issuer?.file ?? issuer?.image ?? null;

  return (
    <>
      <TopBar title={issuer?.name ?? '내역 가져오기'} onBack={() => router.back()} />

      <ScrollView
        contentContainerStyle={{ padding: GUTTER, paddingBottom: space.section, gap: space.xl }}
        showsVerticalScrollIndicator={false}
      >
        {/* Route 1 — the file. One sentence, because that is all it takes. */}
        <View style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Icon name="file" size={20} tint={color.pine} />
            <Txt variant="heading">이용내역 파일 받아오기</Txt>
          </View>

          <View
            style={{
              backgroundColor: color.pineSoft,
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: color.pineEdge,
              padding: space.base,
              gap: space.xs,
            }}
          >
            <Txt variant="micro" tone="pine">
              {downloadPath?.verified ? '확인된 경로' : '이렇게 하시면 됩니다'}
            </Txt>
            <Txt variant="bodyStrong">
              {issuer?.name ?? '카드사'} 앱 → {downloadPath?.path ?? '이용내역 → 다운로드'}
            </Txt>
            <Txt variant="caption" tone="muted">
              내역이 길어도 한 번에 전부 읽습니다.
            </Txt>
          </View>

          {downloadPath && !downloadPath.verified ? (
            <Txt variant="caption" tone="faint">
              메뉴 이름은 앱 버전마다 조금 달라요. 내려받기·다운로드·엑셀 버튼을 찾으시면 됩니다.
            </Txt>
          ) : null}

          <Button label="파일에서 고르기" full disabled={busy} onPress={() => void chooseFile()} />
          <Txt variant="caption" tone="faint">
            CSV · XLSX · XLS · 15MB 이하
          </Txt>
        </View>

        {/*
          Route 2 — the screenshot.

          The warning is above the button now, not below it. It was below, and a user reported
          back that long captures "aren't fully read" — they had taken the demo's example rows for
          a partial reading of their own statement. A caveat under the control it qualifies is a
          caveat read after the tap. The label says 데모 for the same reason: by the time anyone
          reads a Notice they have already decided.
        */}
        <View style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Icon name="camera" size={20} tint={color.inkMuted} />
            <Txt variant="heading">파일을 못 받으시겠다면</Txt>
          </View>

          <Notice
            tone="quiet"
            title="사진은 AI가 읽습니다"
            detail="고른 사진을 AI 서버로 보내 글자를 읽습니다. 보내기 전에 한 번 더 여쭤봅니다. 긴 캡처는 잘라서 보내요."
          />

          <Button
            label={busy ? '사진 앱 여는 중…' : '사진에서 고르기'}
            kind="secondary"
            full
            busy={busy}
            onPress={() => void chooseImages()}
          />

          <Disclosure summary="캡처 방법 보기" count={SCREENSHOT_STEPS.length}>
            <ListGroup>
              {SCREENSHOT_STEPS.map((step, index) => (
                <Row key={step} title={`${index + 1}. ${step}`} titleLines={3} />
              ))}
            </ListGroup>
          </Disclosure>
        </View>

        {issuer?.url ? (
          <LinkButton
            label={`${issuer.name} 홈페이지 열기`}
            tone="muted"
            onPress={() => void Linking.openURL(issuer.url)}
          />
        ) : null}

        {error ? <Notice tone="alert" title="가져오지 못했어요" detail={error} /> : null}

        {/* Two routes, two different answers, and they must not be averaged into one reassuring
            sentence. This said neither ever leaves the phone, which stopped being true the day
            the photo route started working. */}
        <Notice
          tone="quiet"
          glyph="🔒"
          title="파일은 폰에서만 읽고, 사진은 보내야 읽습니다"
          detail="파일은 이 폰 안에서 분석합니다. 사진은 글자를 읽으려면 AI 서버로 보내야 하고, 보내기 전에 무엇이 가는지 보여드리고 여쭤봅니다."
        />
      </ScrollView>
    </>
  );
}
