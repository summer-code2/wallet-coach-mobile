import { Linking, Pressable, View } from 'react-native';
import { router } from 'expo-router';
import { Divider, Panel } from '@/ui/Panel';
import { Screen } from '@/ui/Screen';
import { Txt } from '@/ui/Text';
import { TopBar } from '@/ui/TopBar';
import { CARD_LINKS } from '@/domain/card-links';
import { color, space, TOUCH } from '@/theme/tokens';

/**
 * Where to get the file, for users who do not know the menu path.
 *
 * Presented as a sheet rather than a step: it is reference material someone needs once, and
 * putting it in the flow would make every return visit walk past it. Each row opens the card
 * site in the system browser — not an in-app webview, because the user is about to log in to
 * their card company and that must happen somewhere they can see the address bar.
 */
export default function SourcesRoute() {
  return (
    <>
      <TopBar title="이용내역 파일 받는 곳" onBack={() => router.back()} />
      <Screen>
        <Txt variant="read" tone="muted">
          카드사 홈페이지나 앱에서 「이용내역」 또는 「이용대금명세서」를 엑셀로 내려받으세요. 한 달씩만
          받아지는 카드사는 여러 달 파일을 모아 한 번에 올리면 됩니다.
        </Txt>

        <Panel padded={false}>
          {CARD_LINKS.map((link, index) => (
            <View key={link.name}>
              {index > 0 ? <Divider inset={space.base} /> : null}
              <Pressable
                accessibilityRole="link"
                accessibilityLabel={link.name + ' 홈페이지 열기'}
                onPress={() => void Linking.openURL(link.url)}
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
                  <Txt variant="bodyStrong">{link.name}</Txt>
                  <Txt variant="caption" tone="muted">
                    {link.hint}
                  </Txt>
                </View>
                <Txt variant="caption" tone="faint">
                  열기 ↗
                </Txt>
              </Pressable>
            </View>
          ))}
        </Panel>

        <Txt variant="caption" tone="faint">
          링크는 기기의 기본 브라우저에서 열립니다. 카드사 로그인은 이 앱 안에서 하지 않습니다 — 주소창이
          보이는 곳에서만 입력하세요.
        </Txt>
      </Screen>
    </>
  );
}
