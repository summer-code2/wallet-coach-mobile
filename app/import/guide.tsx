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

/**
 * How to capture the approval texts.
 *
 * Four steps, none of which involve signing in to anything — which is the entire reason this
 * route exists beside the nine card companies.
 */
/**
 * Three steps, and one of them is "open the app".
 *
 * This is the shortest route to real figures that exists without a licence: the front page is
 * already showing the month's total when the app finishes unlocking.
 */
const SUMMARY_STEPS = [
  '카드사 앱을 엽니다. 지문이나 비밀번호까지만 하시면 됩니다.',
  '첫 화면에 "이번 달 사용금액"이 보이면 그대로 캡처합니다. 메뉴는 들어가지 않아도 됩니다.',
  '아래 "사진에서 고르기"로 그 캡처를 고릅니다.',
];

const MESSAGE_STEPS = [
  '폰의 메시지 앱을 엽니다.',
  '검색에 "승인"을 입력합니다. 카드 승인 문자만 모여 나옵니다.',
  '최근 한 달이 보이도록 화면을 캡처합니다. 길게 찍어도 되고, 여러 장으로 나눠 찍어도 됩니다.',
  '아래 "사진에서 고르기"로 그 캡처들을 고릅니다.',
];
import { pickStatementImages, ImagePickError } from '@/native/images';
import { useSession } from '@/state/session';
import { useImport } from '@/state/importFlow';
import { leaveFlow } from '@/state/navigation';
import { color, GUTTER, radius, space } from '@/theme/tokens';

/**
 * Step 2 — how to get the statement out of that card company's app.
 *
 * Two routes, and the photo is first: open 이용내역, capture, choose.
 *
 * The file led for as long as it was the only route that actually read anything — the photo
 * path was a stub. Now that photos are read for real, leading with the file meant asking
 * someone to find a desktop and a card-company login before the app would do anything, and the
 * photo is the one you can do from the sofa. The file route is kept and folded away rather than
 * removed: it reads a statement of any length, costs nothing per image, and transmits nothing,
 * which still makes it the better answer for a four-hundred-row month.
 *
 * Long captures are explicitly welcomed here, because the device slices them (see ocr/slice.ts).
 * Telling people to take several short screenshots instead would be asking them to do by hand
 * what the app already does, badly.
 */
export default function GuideRoute() {
  const { issuer: issuerId, mode, source } = useLocalSearchParams<{
    issuer?: string;
    mode?: string;
    source?: string;
  }>();
  /*
    Capturing the phone's own message list instead of a card company's screen.

    Same pictures, same slicing, same review — only the prompt on the server differs, and what
    this screen tells the person to point their camera at. It is a separate entry because the
    instructions are the entire difference between someone doing this and not: "카드사 앱 열고
    로그인해서 이용내역 찾기" is four steps behind a password, and "메시지 앱에서 승인 검색"
    is one with nothing behind it.
  */
  const fromMessages = source === 'messages';
  /* The card app's own front page: one fingerprint, no menu, no period to set. */
  const fromSummary = source === 'summary';
  /* Both shortcuts skip the card company's menus, so both skip the parts of this screen that
     describe them — the download route, the homepage link, the per-issuer capture steps. */
  const shortcut = fromMessages || fromSummary;
  /* Started from 다음 달에 정말 줄었는지 확인. The photo route is the reason this flow was opened;
     the spreadsheet route is offered by that panel itself, inline, and routing it through here
     would quietly replace the very analysis being compared against. */
  const comparing = mode === 'compare';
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
      beginImages(
        images,
        fromMessages ? '카드 승인 문자' : fromSummary ? '카드앱 홈 화면' : (issuer?.name ?? '카드'),
        fromMessages ? 'messages' : fromSummary ? 'summary' : 'statement',
      );
      router.push({ pathname: '/import/consent', params: comparing ? { mode: 'compare' } : {} });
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

  const downloadPath = shortcut ? null : (issuer?.file ?? issuer?.image ?? null);

  return (
    <>
      <TopBar
        title={
          fromMessages ? '카드 문자로 가져오기' : fromSummary ? '첫 화면 한 장으로' : (issuer?.name ?? '내역 가져오기')
        }
        onBack={() => router.back()}
      />

      <ScrollView
        contentContainerStyle={{ padding: GUTTER, paddingBottom: space.section, gap: space.xl }}
        showsVerticalScrollIndicator={false}
      >
        {/* Route 1 — the photo. First, because it is the one you can do from the sofa. */}
        <View style={{ gap: space.md }}>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: space.sm }}>
            <Icon name="camera" size={20} tint={color.brand} />
            <Txt variant="heading">사진으로 가져오기</Txt>
          </View>

          <View
            style={{
              backgroundColor: color.brandSoft,
              borderRadius: radius.md,
              borderWidth: 1,
              borderColor: color.brandEdge,
              padding: space.base,
              gap: space.xs,
            }}
          >
            <Txt variant="micro" tone="brand">
              {fromMessages ? '메시지 앱에서' : fromSummary ? '카드앱을 열면 바로 보이는' : `${issuer?.name ?? '카드사'} 앱에서`}
            </Txt>
            {/* The *screen* to capture, not the download menu. `downloadPath` is the path to a
                file — telling someone to photograph 이용내역 → 다운로드 sends them to a save
                dialog and asks them to take a picture of it. */}
            <Txt variant="bodyStrong">
              {fromMessages
                ? `'승인'으로 검색한 화면을 캡처하세요`
                : fromSummary
                  ? '첫 화면을 그대로 캡처하세요'
                  : `${issuer?.image?.path ?? '이용내역'} 화면을 캡처하세요`}
            </Txt>
            <Txt variant="caption" tone="muted">
              {fromMessages
                ? '카드가 여러 장이어도 한 번에 읽어요. 길게 찍으셔도 됩니다.'
                : fromSummary
                  ? '이번 달 사용금액과 카테고리만 보이면 됩니다. 메뉴는 안 들어가셔도 돼요.'
                  : '길게 찍으셔도 됩니다. 잘라서 읽어요.'}
            </Txt>
          </View>

          <Button
            label={busy ? '사진 앱 여는 중…' : '사진에서 고르기'}
            full
            busy={busy}
            onPress={() => void chooseImages()}
          />
          <Txt variant="caption" tone="faint">
            사진 속 글자는 서버에서 읽습니다. 보내기 전에 한 번 더 여쭤봐요.
          </Txt>

          <Disclosure
            summary="캡처 방법 보기"
            count={(fromMessages ? MESSAGE_STEPS : fromSummary ? SUMMARY_STEPS : SCREENSHOT_STEPS).length}
          >
            <ListGroup>
              {(fromMessages ? MESSAGE_STEPS : fromSummary ? SUMMARY_STEPS : SCREENSHOT_STEPS).map((step, index) => (
                <Row key={step} title={`${index + 1}. ${step}`} titleLines={3} />
              ))}
            </ListGroup>
          </Disclosure>
        </View>

        {/* Route 2 — the file, for a month too long to photograph.
            Hidden when comparing: this route replaces the analysis, which is the one thing a
            comparison must not do, and the panel that sent the user here offers the same route
            inline and safely. */}
        {comparing || shortcut ? null : (
          <Disclosure summary="엑셀·CSV 파일로 가져오기">
            <View style={{ gap: space.md }}>
              <Txt variant="caption" tone="muted">
                {issuer?.name ?? '카드사'} 앱 → {downloadPath?.path ?? '이용내역 → 다운로드'}로 받은 파일을 고르면
                전송 없이 이 폰에서 바로 읽습니다. 내역이 아주 길 때 좋아요.
              </Txt>
              <Button label="파일에서 고르기" kind="secondary" full disabled={busy} onPress={() => void chooseFile()} />
              <Txt variant="caption" tone="faint">
                CSV · XLSX · XLS · 15MB 이하
              </Txt>
            </View>
          </Disclosure>
        )}

        {issuer?.url && !shortcut ? (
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
          detail="파일은 이 폰 안에서 분석합니다. 사진은 글자를 읽으려면 서버로 보내야 하고, 보내기 전에 무엇이 가는지 보여드리고 여쭤봅니다."
        />
      </ScrollView>
    </>
  );
}
