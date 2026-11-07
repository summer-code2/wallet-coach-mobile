import { useState } from 'react';
import { Linking, ScrollView, View } from 'react-native';
import { router, useLocalSearchParams } from 'expo-router';
import { Button, LinkButton } from '@/ui/Button';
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
 * Two routes, and the screenshot one is first. It is first because it works everywhere, needs no
 * desktop, and does not depend on a menu path anyone has to have verified. The spreadsheet route
 * is still here in full — it is the better data when the user already has the file — but it is
 * no longer the only way in.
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
      router.push('/import/reading');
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

  const verifiedPath = issuer?.image?.verified ? issuer.image : null;
  const unverifiedPath = issuer?.file && !issuer.file.verified ? issuer.file : null;

  return (
    <>
      <TopBar title={issuer?.name ?? '내역 가져오기'} onBack={() => router.back()} />

      <ScrollView
        contentContainerStyle={{ padding: GUTTER, paddingBottom: space.section, gap: space.xl }}
        showsVerticalScrollIndicator={false}
      >
        {/* Route 1 — always works. */}
        <View style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Icon name="camera" size={20} tint={color.pine} />
            <Txt variant="heading">캡처해서 가져오기</Txt>
          </View>

          {verifiedPath ? (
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
                확인된 경로
              </Txt>
              <Txt variant="bodyStrong">{verifiedPath.path}</Txt>
              <Txt variant="caption" tone="muted">
                이미지로 저장하거나, 화면을 그대로 캡처하셔도 됩니다.
              </Txt>
            </View>
          ) : null}

          <ListGroup label={verifiedPath ? '또는 이렇게' : '이렇게 하시면 됩니다'}>
            {SCREENSHOT_STEPS.map((step, index) => (
              <Row key={step} title={`${index + 1}. ${step}`} titleLines={3} />
            ))}
          </ListGroup>

          <Button
            label={busy ? '사진 앱 여는 중…' : '사진에서 고르기'}
            full
            busy={busy}
            onPress={() => void chooseImages()}
          />
          <Txt variant="caption" tone="faint">
            여러 장을 한 번에 고를 수 있어요. 내역이 길면 스크롤하며 찍은 캡처를 모두 선택하세요 — 겹치는 거래는
            자동으로 하나로 합칩니다.
          </Txt>
        </View>

        {/* Route 2 — better data when the user already has the file. */}
        <View style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Icon name="file" size={20} tint={color.inkMuted} />
            <Txt variant="heading">엑셀·CSV 파일이 있다면</Txt>
          </View>

          {unverifiedPath ? (
            <Notice
              tone="amber"
              title="이 경로는 아직 확인하지 못했어요"
              detail={`${issuer?.name}의 메뉴가 「${unverifiedPath.path}」일 것으로 보이지만, 저희가 직접 확인한 정보는 아닙니다. 메뉴 이름이 다를 수 있어요.`}
            />
          ) : null}

          {issuer?.file?.verified ? (
            <Txt variant="callout" tone="muted">
              {issuer.file.path}
            </Txt>
          ) : null}

          <Button label="파일에서 고르기" kind="secondary" full disabled={busy} onPress={() => void chooseFile()} />
          <Txt variant="caption" tone="faint">
            CSV · XLSX · XLS · 15MB 이하. 열을 자동으로 못 찾으면 직접 고르실 수 있어요.
          </Txt>
        </View>

        {issuer?.url ? (
          <LinkButton
            label={`${issuer.name} 홈페이지 열기`}
            tone="muted"
            onPress={() => void Linking.openURL(issuer.url)}
          />
        ) : null}

        {error ? <Notice tone="alert" title="가져오지 못했어요" detail={error} /> : null}

        <Notice
          tone="quiet"
          glyph="🔒"
          title="고른 사진은 이 폰을 떠나지 않습니다"
          detail="이번 빌드에서는 이미지를 서버로 보내지 않습니다. 외부 인식을 쓰게 될 때는 보내기 전에 따로 여쭤봅니다."
        />
      </ScrollView>
    </>
  );
}
